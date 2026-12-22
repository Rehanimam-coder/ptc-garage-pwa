"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { formatDateTime } from "@/lib/date-format";

type Profile = { user_id: string; username: string | null; full_name: string; role: string; site_id: string | null };
type Site = { id: string; name: string; is_active: boolean };
type Worker = { name: string; designation: string; work_done: string; unit: string; quantity: string; reference_number: string; remarks: string };
type Visit = {
  id: string; site_id: string; ptc_id: string | null; vehicle_type: string; complaint: string;
  work_description: string | null; purpose_of_visit: string | null; status: "IN" | "OUT";
  in_at: string; out_at: string | null; in_remark: string | null; out_remark: string | null;
  work_details: Worker[]; problem_category?: string | null; vehicle_status?: string; vehicle_status_updated_at?: string;
  open_reason?: string | null; repair_started_at?: string | null; repair_completed_at?: string | null;
  parts_used?: string | null; final_work_description?: string | null; work_completed_by?: string | null;
  driver_handover_confirmed?: boolean; driver_name?: string | null;
};
type StatusLog = { id: string; vehicle_visit_id: string; vehicle_status: string; reason: string | null; changed_at: string; changed_by: string | null };

const purposes = ["Breakdown", "Maintenance", "Preventive Maintenance", "General Maintenance", "Inspection", "Tyre Change / Repair", "Battery Issue", "Accident Repair", "Electrical Work", "Washing / Cleaning", "Other"];
const vehicleStatusOptions = ["Check in Progress", "Work in Progress", "Waiting for Parts", "Parts Received", "Sent service center", "Send outside garage", "Need to send service center", "Under Investigation", "Completed"];
const localInput = (value?: string | null) => {
  const date = value ? new Date(value) : new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const isoValue = (value: string) => value ? new Date(value).toISOString() : null;
const formatElapsedDuration = (startAt: string, endAt: string | null) => {
  const start = new Date(startAt).getTime();
  const end = endAt ? new Date(endAt).getTime() : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return "—";
  const totalMinutes = Math.floor((end - start) / 60000);
  if (totalMinutes < 1) return "Less than 1 minute";
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return [
    days ? days + " day" + (days === 1 ? "" : "s") : "",
    hours ? hours + " hour" + (hours === 1 ? "" : "s") : "",
    minutes ? minutes + " minute" + (minutes === 1 ? "" : "s") : ""
  ].filter(Boolean).join(" ");
};

export default function VehicleRepairWorkflow({ section, profile, sites, permissions }: { section: string; profile: Profile; sites: Site[]; permissions?: {can_view:boolean;can_add:boolean;can_edit:boolean;can_delete:boolean} }) {
  const [vehicles, setVehicles] = useState<Visit[]>([]);
  const [history, setHistory] = useState<StatusLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [previewMode, setPreviewMode] = useState(true);
  const [siteFilter, setSiteFilter] = useState(profile.site_id || "");
  const [ptcId, setPtcId] = useState("");
  const [vehicleType, setVehicleNumber] = useState("");
  const [problem, setProblem] = useState("");
  const [purpose, setPurpose] = useState("Breakdown");
  const [problemCategory, setProblemCategory] = useState("Breakdown");
  const [vehicleStatus, setVehicleStatus] = useState("Check in Progress");
  const [otherPurpose, setOtherPurpose] = useState("");
  const [inRemarks, setInRemarks] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const emptyWorker: Worker = { name: "", designation: "Mechanic", work_done: "", unit: "", quantity: "", reference_number: "", remarks: "" };
  const [workers, setWorkers] = useState<Worker[]>([{ ...emptyWorker }]);
  const [partsUsed, setPartsUsed] = useState("");
  const [completedBy, setCompletedBy] = useState("");
  const [outRemarks, setOutRemarks] = useState("");
  const [historySearch,setHistorySearch] = useState("");
  const [historyStatus,setHistoryStatus] = useState("all");
  const [historyView,setHistoryView] = useState<"cards"|"table">("cards");
  const [historySort,setHistorySort] = useState<"in_at"|"ptc_id"|"site"|"vehicle_type"|"status">("in_at");
  const [historySortDirection,setHistorySortDirection] = useState<"asc"|"desc">("desc");

  const isAdmin = profile.role === "admin";
  const canAdd = isAdmin || (profile.role === "supervisor" && permissions?.can_add !== false);
  const canEdit = isAdmin || (profile.role === "supervisor" && permissions?.can_edit !== false);
  const canDelete = isAdmin || permissions?.can_delete !== false;
  const selectedVehicle = vehicles.find(v => v.id === selectedId) || null;
  const siteName = (id: string) => sites.find(s => s.id === id)?.name || "—";
  const visibleVehicles = useMemo(() => {
    const rows = siteFilter ? vehicles.filter(v => v.site_id === siteFilter) : vehicles;
    // Operational pages show only their IN / OUT forms.
    // IN History contains only vehicles still inside the garage; released vehicles move to OUT History.
    if (section === "vehicle-in" || section === "vehicle-out") return [];
    if (section === "vehicle-in-history") return rows.filter(v => v.status === "IN");
    return rows.filter(v => v.status === "OUT");
  }, [vehicles, siteFilter, section]);

  async function load() {
    if (!supabase) return;
    setLoading(true);
    setMessage("");
    const { data, error } = await supabase.from("vehicle_visits").select("*").order("in_at", { ascending: false }).limit(5000);
    if (error) {
      setMessage("Could not load vehicle records: " + error.message);
      setLoading(false);
      return;
    }
    const rows = (data || []) as Visit[];
    setVehicles(rows);
    const ids = rows.map(v => v.id);
    if (ids.length) {
      const { data: logs, error: logError } = await supabase.from("vehicle_status_history").select("*").in("vehicle_visit_id", ids).order("changed_at", { ascending: false }).limit(10000);
      if (logError) setMessage("Vehicle records loaded, but status history could not be loaded: " + logError.message);
      else setHistory((logs || []) as StatusLog[]);
    } else setHistory([]);
    setLoading(false);
  }

  useEffect(() => { setPreviewMode(!["ptc-garage.rehanimam095.workers.dev", "ptc-garage.vercel.app"].includes(window.location.hostname)); }, []);
  useEffect(() => { if (!isAdmin) setSiteFilter(profile.site_id || ""); }, [profile.user_id, profile.role, profile.site_id]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [profile.user_id, section]);

  async function registerVehicleIn(e: FormEvent) {
    e.preventDefault();
    if (!canAdd) { setMessage("You do not have Add permission for Vehicle IN."); return; }
    if (previewMode) { setMessage("Preview is read-only. Connect a separate test database before saving records."); return; }
    if (!supabase) return;
    const actualSite = isAdmin ? siteFilter : profile.site_id;
    if (!actualSite) { setMessage("Please select a site before registering the vehicle."); return; }
    if (!ptcId.trim() || !vehicleType.trim() || !problem.trim()) {
      setMessage("PTC ID, Vehicle Type and Problem Description are required.");
      return;
    }
    if (purpose === "Other" && !otherPurpose.trim()) { setMessage("Please describe the Other purpose."); return; }
    setSaving(true); setMessage("");
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("vehicle_visits").insert({
      site_id: actualSite,
      ptc_id: ptcId.trim(),
      vehicle_type: vehicleType.trim(),
      complaint: problem.trim(),
      purpose_of_visit: purpose === "Other" ? "Other: " + otherPurpose.trim() : purpose,
      problem_category: purpose.toLowerCase().includes("breakdown") ? problemCategory : null,
      in_remark: inRemarks.trim() || null,
      vehicle_status: vehicleStatus,
      received_by: user?.id
    });
    if (error) setMessage("Could not register Vehicle IN: " + error.message);
    else {
      setMessage(`Vehicle IN registered successfully. Status: ${vehicleStatus}.`);
      setPtcId(""); setVehicleNumber(""); setProblem(""); setPurpose("Breakdown"); setProblemCategory("Breakdown"); setOtherPurpose(""); setVehicleStatus("Check in Progress"); setInRemarks("");
      await load();
    }
    setSaving(false);
  }

  async function updateVehicleStatus(vehicle: Visit, status: string) {
    if (!(isAdmin || profile.role === "supervisor") || !canEdit || !supabase || vehicle.status !== "IN") return;
    if (previewMode) { setMessage("Preview is read-only. Open the live PTC Garage address to update vehicle status."); return; }
    setSaving(true); setMessage("");
    const isBreakdown = String(vehicle.purpose_of_visit || "").toLowerCase().includes("breakdown");
    let error: { message: string } | null = null;
    if (isBreakdown) {
      const { data: linkedJob, error: lookupError } = await supabase
        .from("breakdown_jobs").select("id").or(`source_vehicle_visit_id.eq.${vehicle.id},vehicle_visit_id.eq.${vehicle.id}`).maybeSingle();
      if (lookupError) error = lookupError;
      else if (linkedJob?.id) {
        const result = await supabase.from("breakdown_jobs").update({ status }).eq("id", linkedJob.id);
        error = result.error;
        if (!error) {
          const visitResult = await supabase.from("vehicle_visits").update({
            vehicle_status: status, vehicle_status_updated_at: new Date().toISOString()
          }).eq("id", vehicle.id).eq("status", "IN");
          error = visitResult.error;
        }
      } else {
        const result = await supabase.from("vehicle_visits").update({
          vehicle_status: status, vehicle_status_updated_at: new Date().toISOString()
        }).eq("id", vehicle.id).eq("status", "IN");
        error = result.error;
      }
    } else {
      const result = await supabase.from("vehicle_visits").update({
        vehicle_status: status, vehicle_status_updated_at: new Date().toISOString()
      }).eq("id", vehicle.id).eq("status", "IN");
      error = result.error;
    }
    if (error) setMessage("Could not update vehicle status: " + error.message);
    else { setMessage("Vehicle status updated successfully."); await load(); }
    setSaving(false);
  }

  async function deleteVisit(vehicle: Visit) {
    if (!isAdmin || !canDelete || previewMode || !supabase) return;
    const identity = [vehicle.ptc_id || "No PTC ID", vehicle.vehicle_type, siteName(vehicle.site_id)].join(" · ");
    const confirmed = window.confirm(
      "PERMANENTLY DELETE this vehicle visit?\n\n" + identity +
      "\nIN: " + formatDateTime(vehicle.in_at) +
      "\n\nThis will also delete this visit's OUT details, status history, linked parts orders and receipts, breakdown job, and generated maintenance-history entries. Other visits for the same PTC ID will remain. This cannot be undone."
    );
    if (!confirmed) return;
    setSaving(true); setMessage("");
    const { error } = await supabase.rpc("admin_delete_vehicle_visit", { p_visit_id: vehicle.id });
    if (error) setMessage("Could not delete vehicle visit: " + error.message);
    else {
      setMessage("Vehicle visit and its linked records were permanently deleted.");
      if (selectedId === vehicle.id) setSelectedId("");
      await load();
    }
    setSaving(false);
  }

  function selectForRelease(vehicle: Visit) {
    setSelectedId(vehicle.id);
    setPartsUsed(vehicle.parts_used || "");
    setCompletedBy(vehicle.work_completed_by || profile.full_name || "");
    setOutRemarks(vehicle.out_remark || "");
    setWorkers(vehicle.work_details?.length ? vehicle.work_details.map(w => ({ ...emptyWorker, ...w })) : [{ ...emptyWorker }]);
  }

  async function releaseVehicle(e: FormEvent) {
    e.preventDefault();
    if (!canEdit) { setMessage("You do not have Edit permission for Vehicle OUT."); return; }
    if (previewMode) { setMessage("Preview is read-only. Connect a separate test database before saving records."); return; }
    if (!supabase || !selectedVehicle) return;
    if (!completedBy.trim()) { setMessage("Work Completed By is required."); return; }
    if (workers.some(w => !w.name.trim() || !w.designation.trim() || !w.work_done.trim())) {
      setMessage("Complete every mechanic's name, designation and work description, or remove the empty row.");
      return;
    }
    setSaving(true); setMessage("");
    const { data: { user } } = await supabase.auth.getUser();
    const now = new Date().toISOString();
    const { error } = await supabase.from("vehicle_visits").update({
      status: "OUT",
      out_at: now,
      released_by: user?.id,
      out_remark: outRemarks.trim() || null,
      work_details: workers.map(w => ({ name: w.name.trim(), designation: w.designation.trim(), work_done: w.work_done.trim(), unit: w.unit.trim(), quantity: w.quantity.trim(), reference_number: w.reference_number.trim(), remarks: w.remarks.trim() })),
      repair_completed_at: selectedVehicle.repair_completed_at || now,
      parts_used: partsUsed.trim() || null,
      final_work_description: workers.map(w => w.work_done.trim()).filter(Boolean).join("; "),
      work_completed_by: completedBy.trim(),
      vehicle_status: "Complete",
      vehicle_status_updated_at: now,
      open_reason: null
    }).eq("id", selectedVehicle.id).eq("status", "IN");
    if (error) setMessage("Could not register Vehicle OUT: " + error.message);
    else {
      setMessage("Vehicle OUT confirmed. Repair details and release remarks saved.");
      setSelectedId(""); setWorkers([{ ...emptyWorker }]);
      setPartsUsed(""); setCompletedBy("");
      setOutRemarks("");
      await load();
    }
    setSaving(false);
  }

  const title = section === "vehicle-in" ? "Vehicle IN" : section === "vehicle-out" ? "Vehicle OUT" : section === "vehicle-in-history" ? "Vehicle IN History" : "Vehicle OUT History";
  const description = section === "vehicle-in" ? "Register vehicles entering the garage and start their repair tracking." : section === "vehicle-out" ? "Record completed repair work and release the vehicle after final checks." : "Review vehicle movements, repair details and status history.";
  const statusFor = (vehicle: Visit) => vehicle.vehicle_status || (vehicle.status === "OUT" ? "Complete" : "Check in Progress");
  const logsFor = (id: string) => history.filter(h => h.vehicle_visit_id === id);
  const releasableVehicles = vehicles.filter(v => v.status === "IN" && (!siteFilter || v.site_id === siteFilter) && (!String(v.purpose_of_visit || "").toLowerCase().includes("breakdown") || ["Completed", "Complete", "Done"].includes(v.vehicle_status || "")));
  const historyRows = useMemo(()=>visibleVehicles.filter(v=>{
    const status=statusFor(v);
    const text=[v.ptc_id,v.vehicle_type,v.purpose_of_visit,v.complaint,siteName(v.site_id),status,v.in_remark,v.out_remark].join(" ").toLowerCase();
    return (!historySearch||text.includes(historySearch.toLowerCase()))&&(historyStatus==="all"||status.toLowerCase()===historyStatus.toLowerCase());
  }).sort((a,b)=>{const av=historySort==="site"?siteName(a.site_id):historySort==="status"?statusFor(a):String((a as any)[historySort]||"");const bv=historySort==="site"?siteName(b.site_id):historySort==="status"?statusFor(b):String((b as any)[historySort]||"");const cmp=historySort==="in_at"?Date.parse(av)-Date.parse(bv):av.localeCompare(bv,undefined,{numeric:true,sensitivity:"base"});return historySortDirection==="asc"?cmp:-cmp;}),[visibleVehicles,historySearch,historyStatus,historySort,historySortDirection,sites]);

  return <section className="sitePage">
    <div className="siteIntro">
      <div><span className="eyebrow dark">GARAGE OPERATIONS</span><h1>{title}</h1><p>{description}</p></div>
      <div className="siteActions">
        {isAdmin && <select aria-label="Filter by site" value={siteFilter} onChange={e => setSiteFilter(e.target.value)}><option value="">All sites</option>{sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        <button className="refreshBtn" onClick={load}>Refresh</button>
      </div>
    </div>
    {previewMode && <div className="siteFootnote" style={{marginBottom:16}}>PREVIEW MODE — read-only. Saving is disabled so test actions cannot change live company records.</div>}
    {message && <div className={message.toLowerCase().includes("successfully") || message.includes("confirmed.") ? "siteSuccess" : "siteError"}>{message}</div>}

    {section === "vehicle-in" && canAdd && <div className="siteFormCard">
      <div className="siteFormTitle"><div className="siteIcon">01</div><div><h3>Register Vehicle IN</h3><p>Record the PTC ID, vehicle type, site and reported problem when the vehicle enters.</p></div></div>
      <form className="siteForm" onSubmit={registerVehicleIn}>
        <div className="siteFields">
          {isAdmin && <label>Site<select required value={siteFilter} onChange={e => setSiteFilter(e.target.value)}><option value="">Select site</option>{sites.filter(s => s.is_active).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
          <label>PTC ID<input value={ptcId} onChange={e => setPtcId(e.target.value)} placeholder="Enter PTC ID" required /></label>
          <label>Vehicle Type<input value={vehicleType} onChange={e => setVehicleNumber(e.target.value)} placeholder="e.g. Truck, Excavator, Pickup, Bus" required /></label>
          <label>Problem Description<input value={problem} onChange={e => setProblem(e.target.value)} placeholder="Describe the problem" required /></label>
          <label>Purpose of Visit<select value={purpose} onChange={e => { setPurpose(e.target.value); setOtherPurpose(""); }}><option value="">Select purpose</option>{purposes.map(p => <option key={p}>{p}</option>)}</select></label>
          {purpose.toLowerCase().includes("breakdown") && <label>Problem Category<select value={problemCategory} onChange={e => setProblemCategory(e.target.value)}><option>Breakdown</option><option>Minor Fault</option></select></label>}
          {purpose.toLowerCase().includes("breakdown") && <label>Repair Progress<select value={vehicleStatus} onChange={e => setVehicleStatus(e.target.value)}><option>Check in Progress</option><option>Waiting for Parts</option><option>Work in Progress</option></select></label>}
          {purpose === "Other" && <label>Other purpose<input value={otherPurpose} onChange={e => setOtherPurpose(e.target.value)} required /></label>}
          <label className="siteAddress">IN Remarks<input value={inRemarks} onChange={e => setInRemarks(e.target.value)} placeholder="Additional notes (optional)" /></label>
        </div>
        <div className="siteFormActions"><button className="primaryBtn siteSave" disabled={saving || previewMode}>{saving ? "Saving..." : "Register Vehicle IN"}</button></div>
      </form>
    </div>}

    {section === "vehicle-out" && canEdit && <div className="siteFormCard">
      <div className="siteFormTitle"><div className="siteIcon">02</div><div><h3>Vehicle OUT & Work Details</h3><p>Select the vehicle, record its final work details and mechanic names, then confirm release.</p></div></div>
      <div className="siteFields">
        <label className="siteAddress">Select vehicle ready for Vehicle OUT<select value={selectedId} onChange={e => { const v = vehicles.find(x => x.id === e.target.value); if (v) selectForRelease(v); else setSelectedId(""); }}><option value="">Select vehicle</option>{releasableVehicles.map(v => <option key={v.id} value={v.id}>{v.ptc_id || "No PTC ID"} · {v.vehicle_type} · {siteName(v.site_id)}</option>)}</select></label>
      </div>
      {selectedVehicle && canEdit && <form className="siteForm" onSubmit={releaseVehicle}>
        <div className="selectedVehiclePanel"><div className="selectedVehicleHeader"><b>Vehicle / visit details</b><span className="statusActive">{statusFor(selectedVehicle)}</span></div>
          <div className="selectedVehicleGrid">
            <div><small>PTC ID</small><strong>{selectedVehicle.ptc_id || "—"}</strong></div><div><small>Vehicle Type</small><strong>{selectedVehicle.vehicle_type}</strong></div><div><small>Site</small><strong>{siteName(selectedVehicle.site_id)}</strong></div>
            <div><small>Garage IN</small><strong>{formatDateTime(selectedVehicle.in_at)}</strong></div><div className="selectedVehicleWide"><small>Problem</small><strong>{selectedVehicle.complaint}</strong></div>
            <div className="selectedVehicleWide"><small>Current open reason</small><strong>{selectedVehicle.open_reason || selectedVehicle.complaint}</strong></div>
          </div>
        </div>
        <div className="siteFields">
          <label className="siteAddress">Parts Used<input value={partsUsed} onChange={e => setPartsUsed(e.target.value)} placeholder="List parts fitted / used" /></label>
          <label>Work Completed By<input value={completedBy} onChange={e => setCompletedBy(e.target.value)} placeholder="Technician / responsible person" required /></label>
        </div>
        <div className="siteFormCard" style={{ marginTop: 18 }}>
          <div className="workTeamHeading"><div><b>Work entries & mechanic details</b><p className="workEntryHint">Add one row for each work item. You can enter multiple mechanic names separated by commas.</p></div><button type="button" className="secondaryBtn" onClick={() => setWorkers(p => [...p, { ...emptyWorker }])}>+ Add work entry</button></div>
          {workers.map((worker, index) => <div className="workTeamRow" key={index}>
            <label>Mechanic Name(s)<input value={worker.name} onChange={e => setWorkers(p => p.map((w, i) => i === index ? { ...w, name: e.target.value } : w))} placeholder="e.g. Shyed, Ranjan" required /></label>
            <label>Designation<input value={worker.designation} onChange={e => setWorkers(p => p.map((w, i) => i === index ? { ...w, designation: e.target.value } : w))} required /></label>
            <label>Work Details<input value={worker.work_done} onChange={e => setWorkers(p => p.map((w, i) => i === index ? { ...w, work_done: e.target.value } : w))} required /></label>
            <div className="workEntryExtras">
              <label>Unit<input value={worker.unit} onChange={e => setWorkers(p => p.map((w, i) => i === index ? { ...w, unit: e.target.value } : w))} placeholder="Pcs / Litre / Set" /></label>
              <label>Quantity<input type="number" min="0" step="any" value={worker.quantity} onChange={e => setWorkers(p => p.map((w, i) => i === index ? { ...w, quantity: e.target.value } : w))} placeholder="Optional" /></label>
              <label>Reference Number<input value={worker.reference_number} onChange={e => setWorkers(p => p.map((w, i) => i === index ? { ...w, reference_number: e.target.value } : w))} placeholder="Optional" /></label>
              <label>Work Remarks<input value={worker.remarks} onChange={e => setWorkers(p => p.map((w, i) => i === index ? { ...w, remarks: e.target.value } : w))} placeholder="Optional" /></label>
            </div>
            {workers.length > 1 && <button type="button" className="iconAction deactivate" onClick={() => setWorkers(p => p.filter((_, i) => i !== index))}>Remove</button>}
          </div>)}
        </div>
        <div className="siteFormCard" style={{ marginTop: 18 }}>
          <div className="siteFormTitle"><div className="siteIcon">03</div><div><h3>Release remarks</h3><p>Add any final inspection or release notes (optional).</p></div></div>
          <div className="siteFields"><label className="siteAddress">OUT Remarks<input value={outRemarks} onChange={e => setOutRemarks(e.target.value)} placeholder="Final inspection / release remarks" /></label></div>
        </div>
        <div className="siteFormActions"><button className="primaryBtn siteSave" disabled={saving || previewMode}>{saving ? "Saving..." : "Confirm Vehicle OUT"}</button></div>
      </form>}
    </div>}

    {(section === "vehicle-in-history" || section === "vehicle-out-history") && <div className="moduleToolbar moduleToolbarAdvanced vehicleHistoryToolbar"><input aria-label="Search vehicle history" placeholder="Search PTC ID, site, vehicle type, problem..." value={historySearch} onChange={e=>setHistorySearch(e.target.value)}/><select aria-label="Filter vehicle status" value={historyStatus} onChange={e=>setHistoryStatus(e.target.value)}><option value="all">All statuses</option>{Array.from(new Set(visibleVehicles.map(v=>statusFor(v)))).filter(Boolean).sort().map(s=><option key={s} value={s}>{s}</option>)}</select><button type="button" className="toolbarIconButton" aria-pressed={historyView==="cards"} title="Card view" onClick={()=>setHistoryView("cards")}>▦</button><button type="button" className="toolbarIconButton" aria-pressed={historyView==="table"} title="Excel table view" onClick={()=>setHistoryView("table")}>▤</button><span>{historyRows.length} records</span></div>}
    {historyView==="table"&&(section === "vehicle-in-history" || section === "vehicle-out-history") ? <div className="moduleExcelTableWrap"><table className="moduleExcelTable"><thead><tr>{[{key:"ptc_id",label:"PTC ID"},{key:"site",label:"Site"},{key:"vehicle_type",label:"Vehicle Type"},{key:"purpose_of_visit",label:"Purpose"},{key:"status",label:"Status"},{key:"in_at",label:"Vehicle IN"},{key:"out_at",label:"Vehicle OUT"},{key:"complaint",label:"Problem"},{key:"duration",label:"Garage Duration"}].map(col=><th key={col.key}><button type="button" onClick={()=>{const key=col.key==="site"?"site":col.key==="status"?"status":col.key==="duration"?"in_at":col.key as any;setHistorySortDirection(historySort===key&&historySortDirection==="asc"?"desc":"asc");setHistorySort(key);}}>{col.label} {historySort===(col.key==="duration"?"in_at":col.key) ? (historySortDirection==="asc"?"↑":"↓"):"↕"}</button></th>)}<th>Details</th>{isAdmin&&canDelete&&<th>Admin</th>}</tr></thead><tbody>{historyRows.map(v=><tr key={v.id}><td>{v.ptc_id||"—"}</td><td>{siteName(v.site_id)}</td><td>{v.vehicle_type||"—"}</td><td>{v.purpose_of_visit||"—"}</td><td>{section === "vehicle-in-history" && (isAdmin || profile.role === "supervisor") ? <select aria-label={"Change status for " + (v.ptc_id || "vehicle")} value={statusFor(v)} disabled={saving || previewMode} onChange={e => void updateVehicleStatus(v, e.target.value)}>{Array.from(new Set([statusFor(v), ...vehicleStatusOptions])).map(s => <option key={s} value={s}>{s}</option>)}</select> : statusFor(v)}</td><td>{v.in_at?formatDateTime(v.in_at):"—"}</td><td>{v.out_at?formatDateTime(v.out_at):"—"}</td><td title={v.complaint||""}>{v.complaint||"—"}</td><td>{formatElapsedDuration(v.in_at,v.out_at)}</td><td><details><summary>View</summary><div className="recordCardFields expanded"><div className="recordCardField"><small>IN Remarks</small><b>{v.in_remark||"—"}</b></div><div className="recordCardField"><small>OUT Remarks</small><b>{v.out_remark||"—"}</b></div><div className="recordCardField"><small>Final Work</small><b>{v.final_work_description||v.work_description||"—"}</b></div></div></details></td>{isAdmin&&canDelete&&<td><button type="button" className="breakdownUpdateBtn secondary" disabled={saving||previewMode} onClick={()=>void deleteVisit(v)}>Delete visit</button></td>}</tr>)}</tbody></table></div> : (historyView==="cards" || !(section === "vehicle-in-history" || section === "vehicle-out-history")) && historyRows.map(vehicle => <article className="recordCard vehicleMovementCard" key={vehicle.id}>
      <div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow" style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{vehicle.ptc_id || "No PTC ID"} - {vehicle.vehicle_type || "Vehicle"} - {siteName(vehicle.site_id)}</span><small>{vehicle.purpose_of_visit || "Garage visit"}</small></div>{section === "vehicle-in-history" && (isAdmin || profile.role === "supervisor") ? <select aria-label={"Change status for " + (vehicle.ptc_id || "vehicle")} value={statusFor(vehicle)} disabled={saving || previewMode} onChange={e => void updateVehicleStatus(vehicle, e.target.value)}>{Array.from(new Set([statusFor(vehicle), ...vehicleStatusOptions])).map(s => <option key={s} value={s}>{s}</option>)}</select> : <span className={vehicle.status === "IN" ? "statusActive" : "statusInactive"}>{statusFor(vehicle)}</span>}</div>
      <div className="recordCardFields">
        <div className="recordCardField"><small>Problem</small><b>{vehicle.complaint}</b></div>
        <div className="recordCardField"><small>Vehicle IN Time</small><b>{formatDateTime(vehicle.in_at)}</b></div>
        <div className="recordCardField"><small>Vehicle OUT Time</small><b>{vehicle.out_at ? formatDateTime(vehicle.out_at) : "Not released yet"}</b></div>
        <div className="recordCardField"><small>Total Garage Duration</small><b>{formatElapsedDuration(vehicle.in_at, vehicle.out_at)}</b></div>
        <div className="recordCardField"><small>Open reason</small><b>{vehicle.open_reason || (vehicle.status === "IN" ? vehicle.complaint : "—")}</b></div>
      </div>
      <details className="recordCardDetails"><summary>View complete details & status history <span>→</span></summary>
        <div className="recordCardFields expanded">
          <div className="recordCardField"><small>IN Remarks</small><b>{vehicle.in_remark || "—"}</b></div><div className="recordCardField"><small>Repair Start</small><b>{vehicle.repair_started_at ? formatDateTime(vehicle.repair_started_at) : "—"}</b></div>
          <div className="recordCardField"><small>Repair Completed</small><b>{vehicle.repair_completed_at ? formatDateTime(vehicle.repair_completed_at) : "—"}</b></div><div className="recordCardField"><small>Parts Used</small><b>{vehicle.parts_used || "—"}</b></div>
          <div className="recordCardField"><small>Final Work</small><b>{vehicle.final_work_description || vehicle.work_description || "—"}</b></div><div className="recordCardField"><small>Work Completed By</small><b>{vehicle.work_completed_by || "—"}</b></div>
          <div className="recordCardField"><small>Driver Handover</small><b>{vehicle.driver_handover_confirmed ? "Confirmed · " + (vehicle.driver_name || "Driver") : "Not recorded"}</b></div>
          <div className="recordCardField"><small>Mechanics</small><b>{vehicle.work_details?.length ? vehicle.work_details.map(w => w.name + " (" + w.designation + "): " + w.work_done).join("; ") : "—"}</b></div>
          <div className="recordCardField"><small>OUT Remarks</small><b>{vehicle.out_remark || "—"}</b></div>
        </div>
        <div className="recordCardFields expanded">{logsFor(vehicle.id).map(log => <div className="recordCardField" key={log.id}><small>{formatDateTime(log.changed_at)}</small><b>{log.vehicle_status}{log.reason ? " · " + log.reason : ""}</b></div>)}</div>
      </details>
      {isAdmin&&canDelete&&<div className="siteFormActions" style={{justifyContent:"flex-end",marginTop:12}}><button type="button" className="breakdownUpdateBtn secondary" disabled={saving||previewMode} onClick={()=>void deleteVisit(vehicle)}>{saving?"Please wait...":"Delete this visit permanently"}</button></div>}
    </article>)}
    {!loading && historyRows.length === 0 && (section === "vehicle-in-history" || section === "vehicle-out-history") && <div className="siteEmpty">No vehicle history records match this search or filter.</div>}
    {loading && <div className="siteEmpty">Loading vehicle records...</div>}
    <div className="siteFootnote">Vehicle IN and OUT timestamps are automatic. Repair Time / Garage Duration is calculated from Vehicle IN to Vehicle OUT. Existing historical records remain available.</div>
  </section>;
}
