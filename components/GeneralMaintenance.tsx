"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import DateInput from "@/components/DateInput";
import { CalendarDays, Plus, Trash2, Save, History } from "lucide-react";

type Profile = { user_id: string; role: "admin" | "supervisor" | "manager"; site_id: string | null; full_name?: string };
type Site = { id: string; name: string; is_active: boolean };
type WorkLine = { work: string; mechanic: string; unit: string; quantity: string; reference: string; remarks: string };
const blankLine = (): WorkLine => ({ work: "", mechanic: "", unit: "Pcs", quantity: "", reference: "", remarks: "" });
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-"); };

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
  const [convertMessage, setConvertMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const isAdmin = profile.role === "admin";
  const activeSites = useMemo(() => sites.filter(s => s.is_active), [sites]);
  const selectedSite = sites.find(s => s.id === siteId);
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
  useEffect(() => { void loadBreakdownHistory(); }, [profile.role, profile.site_id]);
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
      // Use the UAE-local visit date and times from WhatsApp. A matching Vehicle Visit is reused;
      // if the supervisor missed IN, create the missing visit from the pasted IN/OUT times.
      const parsed = whatsAppText.trim() ? parseWhatsAppMaintenance(whatsAppText, sites, assignedSiteName) : null;
      const visitDate = date;
      const toUtcIso = (day: string, time: string) => {
        const [year, month, dayOfMonth] = day.split("-").map(Number);
        const [hour, minute] = time.split(":").map(Number);
        // UAE is UTC+4; convert wall-clock time to an absolute timestamp without browser timezone dependence.
        return new Date(Date.UTC(year, month - 1, dayOfMonth, hour - 4, minute)).toISOString();
      };
      const inAt = parsed?.inTime ? toUtcIso(visitDate, parsed.inTime) : null;
      const outAt = parsed?.outTime ? toUtcIso(visitDate, parsed.outTime) : null;
      if (inAt && outAt && new Date(outAt).getTime() < new Date(inAt).getTime()) {
        throw new Error("Vehicle OUT time is earlier than IN time. Please check the WhatsApp From–to time.");
      }
      const dayStart = toUtcIso(visitDate, "00:00");
      const nextDay = new Date(new Date(dayStart).getTime() + 24 * 60 * 60 * 1000).toISOString();
      const { data: dayVisits, error: visitLookupError } = await supabase
        .from("vehicle_visits")
        .select("id,ptc_id,vehicle_type,site_id,in_at,out_at,status,complaint")
        .eq("site_id", siteId)
        .eq("ptc_id", ptcId.trim())
        .gte("in_at", dayStart)
        .lt("in_at", nextDay)
        .order("in_at", { ascending: true });
      if (visitLookupError) throw visitLookupError;
      let matchedVisit = !inAt && (dayVisits || []).length === 1 ? dayVisits![0] : null;
      if (inAt && (dayVisits || []).length) {
        matchedVisit = [...dayVisits!].sort((a, b) =>
          Math.abs(new Date(a.in_at).getTime() - new Date(inAt).getTime()) -
          Math.abs(new Date(b.in_at).getTime() - new Date(inAt).getTime())
        )[0];
        const difference = Math.abs(new Date(matchedVisit.in_at).getTime() - new Date(inAt).getTime());
        if (difference > 30 * 60 * 1000) matchedVisit = null;
      }
      if (!matchedVisit && !inAt) {
        const { data: activeVisit, error: activeError } = await supabase
          .from("vehicle_visits")
          .select("id,ptc_id,vehicle_type,site_id,in_at,out_at,status,complaint")
          .eq("site_id", siteId).eq("ptc_id", ptcId.trim()).eq("status", "IN")
          .order("in_at", { ascending: false }).limit(1).maybeSingle();
        if (activeError) throw activeError;
        matchedVisit = activeVisit;
      }
      if (!matchedVisit) {
        if (!inAt || !outAt) {
          throw new Error("No matching Vehicle Visit was found for this date. Paste the full WhatsApp message with 'From HH:MMam to HH:MMam' so the missing visit can be created.");
        }
        const workSummary = lines.map(line => line.work.trim()).filter(Boolean).join(" | ");
        const { data: createdVisit, error: createVisitError } = await supabase
          .from("vehicle_visits")
          .insert({
            site_id: siteId,
            ptc_id: ptcId.trim(),
            vehicle_type: vehicleType.trim(),
            complaint: workSummary || "Daily maintenance recorded from WhatsApp",
            work_description: workSummary,
            purpose_of_visit: workType === "Breakdown" ? "Breakdown" : "Maintenance",
            status: "OUT",
            in_at: inAt,
            out_at: outAt,
            in_remark: "Vehicle IN recorded from Admin Daily Maintenance WhatsApp message (supervisor entry missed).",
            out_remark: "Vehicle OUT recorded from Admin Daily Maintenance WhatsApp message.",
            work_details: lines.map(line => ({ work_done: line.work.trim(), name: line.mechanic.trim() })),
            vehicle_status: "Complete",
            vehicle_status_updated_at: new Date().toISOString(),
            final_work_description: workSummary,
            work_completed_by: lines.map(line => line.mechanic.trim()).filter(Boolean).join(", "),
          })
          .select("id,ptc_id,vehicle_type,site_id,in_at,out_at,status,complaint")
          .single();
        if (createVisitError) throw createVisitError;
        matchedVisit = createdVisit;
      } else if (outAt && matchedVisit.status === "IN" && !matchedVisit.out_at) {
        const { error: closeVisitError } = await supabase.from("vehicle_visits")
          .update({ out_at: outAt, status: "OUT", vehicle_status: "Complete", vehicle_status_updated_at: new Date().toISOString(), out_remark: "Vehicle OUT time completed from Daily Maintenance WhatsApp message." })
          .eq("id", matchedVisit.id).is("out_at", null);
        if (closeVisitError) throw closeVisitError;
      }

      const payload = lines.map((line, index) => ({
        vehicle_visit_id: matchedVisit!.id,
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
        source_sheet: "Daily Maintenance",
        source_file: "PTC Garage App",
        created_by: profile.user_id,
        work_details: [{ work_done: line.work.trim(), name: line.mechanic.trim(), unit: line.unit.trim(), quantity: line.quantity.trim(), reference_number: line.reference.trim(), remarks: line.remarks.trim() }],
      }));
      // A Vehicle IN/OUT visit already has one auto-created Daily Maintenance sync row.
      // Reuse that placeholder for the first work line instead of creating a duplicate visit row.
      const { data: syncRow, error: syncLookupError } = await supabase
        .from("maintenance_history")
        .select("id")
        .eq("vehicle_visit_id", matchedVisit!.id)
        .eq("source_file", "PTC Garage App - Vehicle Visit Sync")
        .maybeSingle();
      if (syncLookupError) throw syncLookupError;
      let rowsToInsert = payload;
      if (syncRow && payload.length) {
        const { error: syncUpdateError } = await supabase.from("maintenance_history")
          .update({ ...payload[0], source_sheet: "Daily Maintenance", source_file: "PTC Garage App" })
          .eq("id", syncRow.id);
        if (syncUpdateError) throw syncUpdateError;
        rowsToInsert = payload.slice(1);
      }
      if (rowsToInsert.length) {
        const { error: insertError } = await supabase.from("maintenance_history").insert(rowsToInsert);
        if (insertError) throw insertError;
      }
      setNotice(payload.length + " Daily Maintenance work entr" + (payload.length === 1 ? "y" : "ies") + " saved successfully. Records are now visible in Maintenance History.");
      setDate(today()); setWorkType("Maintenance"); setCompletedDate(""); setPtcId(""); setVehicleType(""); setOverallWork(""); setRemark(""); setLines([blankLine()]); setWhatsAppText(""); setConvertMessage("");
      await loadBreakdownHistory();
    } catch (e: any) {
      setError(e?.message || "Could not save Daily Maintenance records.");
    } finally { setSaving(false); }
  }
  return <section className="sitePage">
    <div className="siteIntro"><div><span className="eyebrow dark">WORKSHOP & MAINTENANCE</span><h1>Daily Maintenance</h1><p>Save each maintenance or breakdown repair work entry here. This module keeps the complete PTC-wise breakdown and completion history.</p></div><div className="siteActions"><button className="secondaryBtn" type="button" onClick={() => onNavigate("maintenance-history")}><History size={16}/> Maintenance History</button></div></div>
    {notice && <div className="siteSuccess">{notice}</div>}
    {error && <div className="siteError">{error}</div>}
    <div className="siteFormCard">
      <div className="siteFormTitle"><div className="siteIcon"><Save size={20}/></div><div><h3>Paste WhatsApp Update</h3><p>Paste one vehicle's maintenance message. The app converts it into editable work entries; the original message is not saved.</p></div></div>
      <div className="siteForm">
        <label className="siteAddress">WhatsApp message<textarea value={whatsAppText} onChange={e=>setWhatsAppText(e.target.value)} rows={7} placeholder={"323\nSteering box oil seal fixing new (1 nos)\nLower swing step hanger fixing (2 nos)\nRight side foot step repair\nAl Aweer\nWork done by Parkash & Sadik & Suthan"}/></label>
        <div className="siteFormActions"><button type="button" className="primaryBtn siteSave" onClick={convertWhatsAppMessage} disabled={!whatsAppText.trim()}>Convert to Work Entries <Save size={16}/></button></div>
        {convertMessage && <div className="siteSuccess">{convertMessage}</div>}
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
      <div className="siteListHeader"><div><h3>Breakdown History</h3><p>Breakdown date and actual work completion date, recorded only from this Daily Maintenance module.</p></div><button type="button" className="secondaryBtn" onClick={()=>void loadBreakdownHistory()} disabled={historyLoading}>{historyLoading?"Refreshing...":"Refresh history"}</button></div>
      {historyLoading ? <div className="siteEmpty">Loading breakdown history...</div> : breakdownRows.length === 0 ? <div className="siteEmpty">No breakdown repair entries saved from Daily Maintenance yet.</div> : <div className="tableWrap"><table className="dataTable"><thead><tr><th>PTC ID</th><th>Site</th><th>Breakdown Date</th><th>Work Description</th><th>Mechanic</th><th>Work Completed Date</th><th>Action</th></tr></thead><tbody>{breakdownRows.map(row=><tr key={row.id}><td><b>{row.ptc_id || "—"}</b></td><td>{sites.find(site=>site.id===row.site_id)?.name || row.source_site || "—"}</td><td>{row.breakdown_date || row.maintenance_date || "—"}</td><td>{row.work_description || row.work_spare_parts || "—"}</td><td>{row.mechanic_name || "—"}</td><td><DateInput value={row.work_completed_date || ""} onChange={value=>setBreakdownRows(rows=>rows.map(item=>item.id===row.id?{...item,work_completed_date:value}:item))}/></td><td><button type="button" className="primaryBtn siteSave" disabled={historySaving===row.id} onClick={()=>void saveCompletedDate(row.id,row.work_completed_date || "")}>{historySaving===row.id?"Saving...":"Save date"}</button></td></tr>)}</tbody></table></div>}
    </div>
    <div className="siteFootnote">Vehicle work history is collected only from saved entries in this Daily Maintenance module. No other module is used as a source.</div>
  </section>;
}
