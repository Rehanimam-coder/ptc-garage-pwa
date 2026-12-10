"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import DateInput from "@/components/DateInput";
import { CalendarDays, Plus, Trash2, Save, RefreshCw } from "lucide-react";

type Profile = { user_id: string; role: "admin" | "supervisor" | "manager"; site_id: string | null; full_name?: string };
type Site = { id: string; name: string; is_active: boolean };
type WorkLine = { work: string; mechanic: string; unit: string; quantity: string; reference: string; remarks: string };
const blankLine = (): WorkLine => ({ work: "", mechanic: "", unit: "Pcs", quantity: "", reference: "", remarks: "" });
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-"); };
function dubaiDateTimeIso(day: string, time: string) { const [y,m,d]=day.split("-").map(Number); const [hh,mm]=time.split(":").map(Number); return new Date(Date.UTC(y,m-1,d,hh-4,mm)).toISOString(); }

function parseWhatsAppMaintenance(message: string, sites: Site[], assignedSiteName: string) {
  const lines = message.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!lines.length) throw new Error("Paste a WhatsApp maintenance message first.");
  let ptcId = "";
  let site: Site | undefined;
  let mechanics: string[] = [];
  let inTime = "";
  let outTime = "";
  const workLines: WorkLine[] = [];
  const idPattern = /^(?:PTC\s*ID\s*[:#-]?\s*)?([A-Z]{1,5})[\s-]*(\d{1,})(?:\b.*)?$/i;
  const numericIdPattern = /^(\d{2,})(?:[.\s].*)?$/;
  for (const line of lines) {
    const idMatch = line.match(idPattern);
    const numericMatch = line.match(numericIdPattern);
    if (!ptcId && idMatch) { ptcId = (idMatch[1] + "-" + idMatch[2]).toUpperCase(); continue; }
    if (!ptcId && numericMatch) { ptcId = numericMatch[1]; continue; }
    const siteMatch = sites.find(s => s.is_active && s.name.toLowerCase() === line.toLowerCase());
    if (!site && siteMatch) { site = siteMatch; continue; }
    if (assignedSiteName && assignedSiteName.toLowerCase() === line.toLowerCase()) continue;
    if (/^(?:al\s*aweer|al\s*awir|latifa|hatta)$/i.test(line)) continue;
    if (/^(?:site|location)\s*[:：]/i.test(line)) {
      const value = line.replace(/^(?:site|location)\s*[:：]\s*/i, "").trim();
      site = sites.find(s => s.is_active && s.name.toLowerCase() === value.toLowerCase());
      continue;
    }
    const timeRange = line.match(/^from\s+(\d{1,2}):(\d{2})\s*(am|pm)?\s+to\s+(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
    if (timeRange) {
      const normalizeTime = (hourText: string, minuteText: string, meridiem?: string) => {
        let hour = Number(hourText);
        const minute = Number(minuteText);
        if (minute > 59 || hour > 12 || hour < 1) throw new Error("Invalid time in WhatsApp message: " + line);
        if (meridiem) {
          const suffix = meridiem.toLowerCase();
          hour = hour % 12 + (suffix === "pm" ? 12 : 0);
        }
        return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
      };
      inTime = normalizeTime(timeRange[1], timeRange[2], timeRange[3]);
      outTime = normalizeTime(timeRange[4], timeRange[5], timeRange[6]);
      continue;
    }
    const workerMatch = line.match(/^work\s*done\s*by\s*[:：-]?\s*(.+)$/i);
    if (workerMatch) { mechanics = workerMatch[1].split(/\s*(?:&|,|\band\b)\s*/i).map(x => x.trim()).filter(Boolean); continue; }
    if (/^mechanics?\s*[:：]/i.test(line)) {
      mechanics = line.replace(/^mechanics?\s*[:：]\s*/i, "").split(/\s*(?:&|,|\band\b)\s*/i).map(x => x.trim()).filter(Boolean);
      continue;
    }
    const cleaned = line.replace(/^[-•*]\s*/, "").trim();
    if (!cleaned) continue;
    const quantityMatch = cleaned.match(/[（(]?\s*(\d+(?:\.\d+)?)\s*(nos?|pcs?|pieces?|lit(?:er|re)s?|ltrs?|ltr|kg|sets?|boxes?|rolls?|drums?|bundles?|meters?|mtrs?)\s*[）)]?\s*(?:added)?$/i);
    let work = cleaned, quantity = "", unit = "Pcs";
    if (quantityMatch) {
      quantity = quantityMatch[1];
      const rawUnit = quantityMatch[2].toLowerCase();
      unit = /^(?:no|nos)$/.test(rawUnit) ? "Nos" : /^(?:pc|pcs|piece|pieces)$/.test(rawUnit) ? "Pcs" : /^(?:lit|liter|liters|litre|litres|ltrs|ltr)$/.test(rawUnit) ? "Litre" : /^sets?$/.test(rawUnit) ? "Set" : /^boxes?$/.test(rawUnit) ? "Box" : /^rolls?$/.test(rawUnit) ? "Roll" : /^drums?$/.test(rawUnit) ? "Drum" : /^bundles?$/.test(rawUnit) ? "Bundle" : /^(?:meters?|mtrs?)$/.test(rawUnit) ? "Mtr" : "Kg";
      work = cleaned.slice(0, quantityMatch.index).trim().replace(/[,( -]+$/, "");
    }
    if (work) workLines.push({ work, mechanic: "", unit, quantity, reference: "", remarks: "" });
  }
  if (!ptcId) throw new Error("Could not identify the PTC ID. Put the vehicle ID on the first line.");
  if (!workLines.length) throw new Error("Could not identify any work descriptions. Add each work item on a separate line.");
  const workerText = mechanics.join(", ");
  return { ptcId, siteId: site?.id || "", inTime, outTime, lines: workLines.map(line => ({ ...line, mechanic: workerText })) };
}


export default function GeneralMaintenance({ profile, sites, onNavigate }: { profile: Profile; sites: Site[]; onNavigate: (section: string) => void }) {
  const [assignedSiteName, setAssignedSiteName] = useState("");
  const [date, setDate] = useState(today());
  const [workType, setWorkType] = useState<"Maintenance" | "Breakdown">("Maintenance");
  const [completedDate, setCompletedDate] = useState("");
  const [breakdownRows, setBreakdownRows] = useState<any[]>([]);
  const [allHistoryRows, setAllHistoryRows] = useState<any[]>([]);
  const [visitRows, setVisitRows] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySaving, setHistorySaving] = useState<string | null>(null);
  const [siteId, setSiteId] = useState(profile.site_id || "");
  const [ptcId, setPtcId] = useState("");
  const [vehicleType, setVehicleType] = useState("");
  const [vehicleLookup, setVehicleLookup] = useState("");
  const [overallWork, setOverallWork] = useState("");
  const [remark, setRemark] = useState("");
  const [lines, setLines] = useState<WorkLine[]>([blankLine()]);
  const [whatsAppText, setWhatsAppText] = useState("");
  const [whatsAppTimes, setWhatsAppTimes] = useState<{inTime:string;outTime:string}>({inTime:"",outTime:""});
  const [convertMessage, setConvertMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const isAdmin = profile.role === "admin";
  const activeSites = useMemo(() => sites.filter(s => s.is_active), [sites]);
  const selectedSite = sites.find(s => s.id === siteId);
  async function loadUnifiedHistory() {
    if (!supabase) return;
    setHistoryLoading(true);
    try {
      let historyQuery = supabase.from("maintenance_history").select("*").order("maintenance_date", { ascending: false }).limit(2000);
      let visitQuery = supabase.from("vehicle_visits").select("id,ptc_id,vehicle_type,site_id,in_at,out_at,status,complaint,work_description,purpose_of_visit,work_details,vehicle_status,in_remark,out_remark").order("in_at", { ascending: false }).limit(2000);
      if (!isAdmin && profile.site_id) {
        historyQuery = historyQuery.eq("site_id", profile.site_id);
        visitQuery = visitQuery.eq("site_id", profile.site_id);
      }
      const [{ data: historyData, error: historyError }, { data: visitsData, error: visitsError }] = await Promise.all([historyQuery, visitQuery]);
      if (historyError) throw historyError;
      if (visitsError) throw visitsError;
      setAllHistoryRows(historyData || []);
      setVisitRows(visitsData || []);
    } catch (e: any) {
      setError(e?.message || "Could not load Daily Maintenance history.");
    } finally {
      setHistoryLoading(false);
    }
  }
  async function loadBreakdownHistory() {
    if (!supabase) return;
    setHistoryLoading(true);
    try {
      let query = supabase.from("maintenance_history").select("id,ptc_id,vehicle_type,site_id,source_site,maintenance_date,breakdown_date,work_completed_date,work_description,work_spare_parts,mechanic_name,remark").eq("source_sheet", "Daily Maintenance").eq("work_type", "Breakdown").order("breakdown_date", { ascending: false });
      if (!isAdmin && profile.site_id) query = query.eq("site_id", profile.site_id);
      const { data, error } = await query;
      if (error) throw error;
      setBreakdownRows(data || []);
    } catch (e: any) { setError(e?.message || "Could not load breakdown history."); }
    finally { setHistoryLoading(false); }
  }
  async function saveCompletedDate(id: string, value: string) {
    if (!supabase) return;
    setHistorySaving(id); setError(""); setNotice("");
    try {
      const { error } = await supabase.from("maintenance_history").update({ work_completed_date: value || null }).eq("id", id).eq("source_sheet", "Daily Maintenance");
      if (error) throw error;
      setBreakdownRows(rows => rows.map(row => row.id === id ? { ...row, work_completed_date: value || null } : row));
      setNotice("Breakdown completion date updated.");
    } catch (e: any) { setError(e?.message || "Could not update completion date."); }
    finally { setHistorySaving(null); }
  }
  useEffect(() => { void loadBreakdownHistory(); void loadUnifiedHistory(); }, [profile.role, profile.site_id]);
  useEffect(() => { if (!isAdmin && profile.site_id && supabase) { void supabase.from("sites").select("name").eq("id", profile.site_id).maybeSingle().then(({data}) => setAssignedSiteName(data?.name || "")); } }, [isAdmin, profile.site_id]);
  useEffect(() => {
    const entered = ptcId.trim();
    if (!entered) { setVehicleLookup(""); setVehicleType(""); return; }
    if (!supabase) { setVehicleLookup("Vehicle master verification is unavailable."); return; }
    // Users may enter only the numeric PTC ID (e.g. 122) or the full fleet code.
    // Match the numeric suffix against the Vehicle Master, then display its official code.
    const numericId = entered.match(/(\d+)\s*$/)?.[1] || "";
    if (!numericId) { setVehicleType(""); setVehicleLookup("Enter a valid numeric PTC ID."); return; }
    let active = true;
    setVehicleType("");
    setVehicleLookup("Verifying PTC ID…");
    const timer = window.setTimeout(async () => {
      const { data, error } = await supabase!.from("ptc_assets")
        .select("ptc_id,vehicle_category,fleet_category,asset_name")
        .ilike("ptc_id", "%-" + numericId)
        .limit(1)
        .maybeSingle();
      if (!active) return;
      if (error) { setVehicleLookup("Could not verify PTC ID. Please check and try again."); return; }
      if (!data) { setVehicleLookup("PTC ID " + numericId + " not found in Vehicle Master. Please verify the ID."); return; }
      const officialPtcId = String(data.ptc_id || entered).trim().toUpperCase();
      const type = String(data.vehicle_category || data.asset_name || data.fleet_category || "").trim();
      // Keep the official fleet prefix (TR-/TP-/GR-) in the form and saved history.
      if (officialPtcId && officialPtcId !== entered) setPtcId(officialPtcId);
      if (type) { setVehicleType(type); setVehicleLookup("Verified · " + officialPtcId); }
      else { setVehicleLookup("PTC ID verified, but Vehicle Type is missing in Vehicle Master."); }
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [ptcId]);
  const updateLine = (index: number, patch: Partial<WorkLine>) => setLines(current => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  function convertWhatsAppMessage() {
    setError(""); setNotice(""); setConvertMessage("");
    try {
      const parsed = parseWhatsAppMaintenance(whatsAppText, sites, assignedSiteName);
      if (!isAdmin && profile.site_id && parsed.siteId && parsed.siteId !== profile.site_id) throw new Error("The pasted message site does not match your assigned site.");
      setPtcId(parsed.ptcId);
      if (parsed.siteId) setSiteId(parsed.siteId);
      else if (!isAdmin && profile.site_id) setSiteId(profile.site_id);
      setLines(parsed.lines);
      setWhatsAppTimes({inTime:parsed.inTime,outTime:parsed.outTime});
      setVehicleType(""); setOverallWork(""); setRemark("");
      setConvertMessage("Message converted. Review every work line, quantity, site and worker before saving.");
      setVehicleLookup("Verifying PTC ID…");
    } catch (e: any) { setError(e?.message || "Could not convert the WhatsApp message."); }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !["admin", "supervisor"].includes(profile.role)) return;
    setSaving(true); setNotice(""); setError("");
    try {
      if (!siteId) throw new Error("Select a site.");
      if (!ptcId.trim()) throw new Error("Enter the PTC ID.");
      if (!vehicleType.trim()) throw new Error("Enter the vehicle or equipment type.");
      if (!lines.length || lines.some(x => !x.work.trim() || !x.mechanic.trim())) throw new Error("Each work entry needs Work Description and Mechanic Name.");
      // Link to an existing visit when there is exactly one for this PTC/site/day.
      // If the supervisor missed IN/OUT but the WhatsApp message contains both times,
      // create the missing visit automatically. Work entries can still be saved without
      // a matching visit or timing; they are never blocked by a visit lookup.
      let linkedVisitId: string | null = null;
      const dayStart = new Date(date + "T00:00:00+04:00").toISOString();
      const dayEnd = new Date(new Date(dayStart).getTime() + 86400000).toISOString();
      const { data: sameDayVisits, error: visitLookupError } = await supabase.from("vehicle_visits")
        .select("id,in_at").eq("site_id", siteId).ilike("ptc_id", ptcId.trim())
        .gte("in_at", dayStart).lt("in_at", dayEnd).order("in_at", { ascending: true }).limit(10);
      if (visitLookupError) throw visitLookupError;
      if (whatsAppTimes.inTime && whatsAppTimes.outTime) {
        let inIso = dubaiDateTimeIso(date, whatsAppTimes.inTime);
        let outIso = dubaiDateTimeIso(date, whatsAppTimes.outTime);
        if (new Date(outIso).getTime() <= new Date(inIso).getTime()) outIso = new Date(new Date(outIso).getTime() + 86400000).toISOString();
        const exactVisit = (sameDayVisits || []).find(v => Math.abs(new Date(v.in_at).getTime() - new Date(inIso).getTime()) < 60000);
        if (exactVisit) linkedVisitId = exactVisit.id;
        else {
          const { data: { user } } = await supabase.auth.getUser();
          const visitPayload = {
            site_id: siteId, ptc_id: ptcId.trim(), vehicle_type: vehicleType.trim(),
            complaint: overallWork.trim() || lines.map(x => x.work.trim()).join("; "),
            work_description: overallWork.trim() || null,
            purpose_of_visit: workType === "Breakdown" ? "Vehicle Breakdown" : "Maintenance",
            status: "OUT", in_at: inIso, out_at: outIso,
            received_by: user?.id || profile.user_id, released_by: user?.id || profile.user_id,
            in_remark: remark.trim() || null,
            out_remark: "Created from Daily Maintenance WhatsApp update",
            work_details: lines.map(line => ({name:line.mechanic.trim(),work_done:line.work.trim(),unit:line.unit.trim(),quantity:line.quantity.trim(),reference_number:line.reference.trim(),remarks:line.remarks.trim()}))
          };
          const { data: createdVisit, error: createVisitError } = await supabase.from("vehicle_visits").insert(visitPayload).select("id").single();
          if (createVisitError) throw new Error("Work entry was not saved because the missing Vehicle IN/OUT record could not be created: " + createVisitError.message);
          linkedVisitId = createdVisit.id;
        }
      } else if ((sameDayVisits || []).length === 1) {
        linkedVisitId = sameDayVisits![0].id;
      }
      const payload = lines.map((line, index) => ({
        maintenance_date: date,
        work_type: workType,
        breakdown_date: workType === "Breakdown" ? date : null,
        work_completed_date: workType === "Breakdown" ? (completedDate || null) : null,
        ptc_id: ptcId.trim(),
        vehicle_number: vehicleType.trim(),
        vehicle_type: vehicleType.trim(),
        site_id: siteId,
        source_site: selectedSite?.name || assignedSiteName || "",
        work_spare_parts: line.work.trim(),
        work_description: line.work.trim(),
        unit: line.unit.trim() || null,
        quantity: line.quantity.trim() ? Number(line.quantity) : null,
        mechanic_name: line.mechanic.trim(),
        ref_number: null,
        work_reference: line.reference.trim() || null,
        remark: [overallWork.trim() ? "Overall work: " + overallWork.trim() : "", line.remarks.trim()].filter(Boolean).join(" | ") || remark.trim() || null,
        vehicle_visit_id: linkedVisitId,
        source_sheet: "Daily Maintenance",
        source_file: "PTC Garage App",
        created_by: profile.user_id,
        work_details: [{ work_done: line.work.trim(), name: line.mechanic.trim(), unit: line.unit.trim(), quantity: line.quantity.trim(), reference_number: line.reference.trim(), remarks: line.remarks.trim() }],
      }));
      const { error: insertError } = await supabase.from("maintenance_history").insert(payload);
      if (insertError) throw insertError;
      setNotice(payload.length + " Daily Maintenance work entr" + (payload.length === 1 ? "y" : "ies") + " saved successfully. Records are now visible in Maintenance History.");
      setDate(today()); setWorkType("Maintenance"); setCompletedDate(""); setPtcId(""); setVehicleType(""); setOverallWork(""); setRemark(""); setLines([blankLine()]); setWhatsAppText(""); setWhatsAppTimes({inTime:"",outTime:""}); setConvertMessage("");
      await loadBreakdownHistory();
      await loadUnifiedHistory();
    } catch (e: any) {
      setError(e?.message || "Could not save Daily Maintenance records.");
    } finally { setSaving(false); }
  }
  return <section className="sitePage">
    <div className="siteIntro"><div><span className="eyebrow dark">WORKSHOP & MAINTENANCE</span><h1>Daily Maintenance</h1><p>Enter WhatsApp maintenance updates here. Only the latest 10 records appear below; open Daily Maintenance History for the complete day-wise record.</p></div></div>
    {notice && <div className="siteSuccess">{notice}</div>}
    {error && <div className="siteError">{error}</div>}
    <div className="siteFormCard">
      <div className="siteFormTitle"><div className="siteIcon"><Save size={20}/></div><div><h3>Paste WhatsApp Update</h3><p>Paste one vehicle's maintenance message. The app converts it into editable work entries; the original message is not saved.</p></div></div>
      <div className="siteForm">
        <label className="siteAddress">WhatsApp message<textarea value={whatsAppText} onChange={e=>setWhatsAppText(e.target.value)} rows={7} placeholder={"323\nSteering box oil seal fixing new (1 nos)\nLower swing step hanger fixing (2 nos)\nRight side foot step repair\nAl Aweer\nWork done by Parkash & Sadik & Suthan"}/></label>
        <div className="siteFormActions"><button type="button" className="primaryBtn siteSave" onClick={convertWhatsAppMessage} disabled={!whatsAppText.trim()}>Convert to Work Entries <Save size={16}/></button></div>
        {convertMessage && <div className="siteSuccess">{convertMessage}{whatsAppTimes.inTime && whatsAppTimes.outTime ? " Vehicle timing detected: " + whatsAppTimes.inTime + " to " + whatsAppTimes.outTime + "." : ""}</div>}
      </div>
    </div>
    <div className="siteFormCard">
      <div className="siteFormTitle"><div className="siteIcon"><CalendarDays size={20}/></div><div><h3>New Work Entry</h3><p>Every work line is saved individually in Daily Maintenance history.</p></div></div>
      <form className="siteForm" onSubmit={save}>
        <div className="siteFields">
          <label>{workType === "Breakdown" ? "Breakdown Date" : "Maintenance Date"}<DateInput value={date} onChange={setDate} required/></label>
          <label>Work Type<select value={workType} onChange={e=>{setWorkType(e.target.value as "Maintenance" | "Breakdown");setCompletedDate("");}}><option value="Maintenance">Daily Maintenance</option><option value="Breakdown">Breakdown Repair</option></select></label>
          {workType === "Breakdown" && <label>Work Completed Date (optional)<DateInput value={completedDate} onChange={setCompletedDate}/></label>}
          {isAdmin ? <label>Site<select value={siteId} onChange={e=>setSiteId(e.target.value)} required><option value="">Select site</option>{activeSites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label> : <label>Assigned Site<input value={selectedSite?.name || assignedSiteName || "Assigned site"} readOnly/></label>}
          <label>PTC ID<input value={ptcId} onChange={e=>setPtcId(e.target.value)} placeholder="Enter PTC ID" required/>{vehicleLookup && <small style={{display:"block",marginTop:5,color:vehicleLookup.startsWith("Verified")?"#15803d":vehicleLookup.includes("not found")||vehicleLookup.startsWith("Could not")?"#b91c1c":"#64748b"}}>{vehicleLookup}</small>}</label>
          <label>Vehicle / Equipment Type<input value={vehicleType} onChange={e=>setVehicleType(e.target.value)} placeholder="e.g. Truck, Trailer, Excavator" required/></label>
          <label className="siteAddress">Overall Work Description<input value={overallWork} onChange={e=>setOverallWork(e.target.value)} placeholder="Optional summary of this maintenance visit"/></label>
          <label className="siteAddress">General Remarks<input value={remark} onChange={e=>setRemark(e.target.value)} placeholder="Optional remarks"/></label>
        </div>
        <div className="workTeamHeading"><div><b>Work entries</b><p className="workEntryHint">Each row is saved as a separate record under this PTC ID.</p></div><button type="button" className="secondaryBtn" onClick={()=>setLines(current=>[...current,blankLine()])}><Plus size={15}/> Add work entry</button></div>
        {lines.map((line,index)=><div className="workTeamRow" key={index}>
          <label>Work / Spare Parts Description<input value={line.work} onChange={e=>updateLine(index,{work:e.target.value})} placeholder="Describe maintenance work" required/></label>
          <label>Mechanic Name(s)<input value={line.mechanic} onChange={e=>updateLine(index,{mechanic:e.target.value})} placeholder="Mechanic name" required/></label>
          <div className="workEntryExtras">
            <label>Unit<input value={line.unit} onChange={e=>updateLine(index,{unit:e.target.value})} placeholder="Pcs / Set / Litre"/></label>
            <label>Quantity<input type="number" min="0" step="any" value={line.quantity} onChange={e=>updateLine(index,{quantity:e.target.value})} placeholder="Optional"/></label>
            <label>Reference Number<input value={line.reference} onChange={e=>updateLine(index,{reference:e.target.value})} placeholder="Optional"/></label>
            <label>Work Remarks<input value={line.remarks} onChange={e=>updateLine(index,{remarks:e.target.value})} placeholder="Optional"/></label>
          </div>
          {lines.length>1 && <button type="button" className="iconAction deactivate" onClick={()=>setLines(current=>current.filter((_,i)=>i!==index))}><Trash2 size={14}/> Remove entry</button>}
        </div>)}
        <div className="siteFormActions"><button className="primaryBtn siteSave" disabled={saving}>{saving ? "Saving entries..." : "Save Daily Maintenance"} <Save size={16}/></button></div>
      </form>
    </div>
    <div className="siteFormCard" style={{marginTop:20}}>
      <div className="siteListHeader"><div><h3>Recent History</h3><p>Latest 10 records only. Older records remain available in Daily Maintenance History, grouped day by day.</p></div><div className="siteActions"><button type="button" className="secondaryBtn" onClick={()=>void loadUnifiedHistory()} disabled={historyLoading}><RefreshCw size={15}/>{historyLoading?"Refreshing...":"Refresh"}</button><button type="button" className="primaryBtn siteSave" onClick={()=>onNavigate("maintenance-history")}>View Full History</button></div></div>
      {historyLoading ? <div className="siteEmpty">Loading recent records...</div> : allHistoryRows.length === 0 ? <div className="siteEmpty">No maintenance or vehicle visit records found.</div> : <div className="tableWrap"><table className="dataTable"><thead><tr><th>Date</th><th>PTC ID</th><th>Vehicle</th><th>Site</th><th>Vehicle IN</th><th>Vehicle OUT</th><th>Complaint / Purpose</th><th>Work Description</th><th>Mechanic / Staff</th><th>Record Source</th></tr></thead><tbody>{allHistoryRows.slice(0,10).map(row=>{
        const visit = visitRows.find(v=>v.id===row.vehicle_visit_id);
        const inTime = visit?.in_at ? new Date(visit.in_at).toLocaleString("en-GB",{timeZone:"Asia/Dubai",day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit",hour12:true}) : "—";
        const outTime = visit?.out_at ? new Date(visit.out_at).toLocaleString("en-GB",{timeZone:"Asia/Dubai",day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit",hour12:true}) : "—";
        const mechanics = Array.isArray(row.work_details)&&row.work_details.length ? row.work_details.map((w:any)=>[w.name,w.designation].filter(Boolean).join(" · ")).filter(Boolean).join(", ") : row.mechanic_name || "—";
        return <tr key={row.id}><td>{row.maintenance_date || row.breakdown_date || "—"}</td><td><b>{row.ptc_id || "—"}</b></td><td>{row.vehicle_type || row.vehicle_number || visit?.vehicle_type || "—"}</td><td>{row.source_site || sites.find(s=>s.id===row.site_id)?.name || "—"}</td><td>{inTime}</td><td>{outTime}</td><td>{visit?.complaint || visit?.purpose_of_visit || "—"}</td><td>{row.work_description || row.work_spare_parts || "—"}</td><td>{mechanics}</td><td>{row.vehicle_visit_id ? "Supervisor IN/OUT" : row.source_sheet || "Daily Maintenance"}</td></tr>;
      })}</tbody></table></div>}
    </div>
    
  </section>;
}
