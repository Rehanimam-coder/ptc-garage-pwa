"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { formatDateTime } from "@/lib/date-format";

type Profile = { user_id: string; username: string | null; full_name: string; role: "admin" | "supervisor" | "storekeeper" | "manager"; site_id: string | null };
type Site = { id: string; name: string; is_active: boolean };
type Worker = { name: string; designation: string; work_done: string };
type Visit = {
  id: string; site_id: string; ptc_id: string | null; vehicle_type: string; complaint: string;
  work_description: string | null; purpose_of_visit: string | null; status: "IN" | "OUT";
  in_at: string; out_at: string | null; in_remark: string | null; out_remark: string | null;
  work_details: Worker[]; vehicle_status?: string; vehicle_status_updated_at?: string;
  open_reason?: string | null; repair_started_at?: string | null; repair_completed_at?: string | null;
  parts_used?: string | null; final_work_description?: string | null; work_completed_by?: string | null;
  driver_handover_confirmed?: boolean; driver_name?: string | null;
};
type StatusLog = { id: string; vehicle_visit_id: string; vehicle_status: string; reason: string | null; changed_at: string; changed_by: string | null };

const statuses = ["Check In Progress", "Waiting for Parts", "Work in Progress"] as const;
const purposes = ["Breakdown", "Maintenance", "Preventive Maintenance", "General Maintenance", "Inspection", "Tyre Change / Repair", "Battery Issue", "Accident Repair", "Electrical Work", "Washing / Cleaning", "Other"];
const localInput = (value?: string | null) => {
  const date = value ? new Date(value) : new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const isoValue = (value: string) => value ? new Date(value).toISOString() : null;

export default function VehicleRepairWorkflow({ section, profile, sites }: { section: string; profile: Profile; sites: Site[] }) {
  const [vehicles, setVehicles] = useState<Visit[]>([]);
  const [history, setHistory] = useState<StatusLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [previewMode, setPreviewMode] = useState(true);
  const [siteFilter, setSiteFilter] = useState(profile.site_id || "");
  const [ptcId, setPtcId] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [problem, setProblem] = useState("");
  const [purpose, setPurpose] = useState("Breakdown");
  const [otherPurpose, setOtherPurpose] = useState("");
  const [inRemarks, setInRemarks] = useState("");
  const [statusEdits, setStatusEdits] = useState<Record<string, { status: string; reason: string }>>({});
  const [selectedId, setSelectedId] = useState("");
  const [workers, setWorkers] = useState<Worker[]>([{ name: "", designation: "Mechanic", work_done: "" }]);
  const [repairStart, setRepairStart] = useState("");
  const [repairComplete, setRepairComplete] = useState(localInput());
  const [partsUsed, setPartsUsed] = useState("");
  const [finalWork, setFinalWork] = useState("");
  const [completedBy, setCompletedBy] = useState("");
  const [driverConfirmed, setDriverConfirmed] = useState(false);
  const [driverName, setDriverName] = useState("");
  const [outRemarks, setOutRemarks] = useState("");

  const isAdmin = profile.role === "admin";
  const selectedVehicle = vehicles.find(v => v.id === selectedId) || null;
  const siteName = (id: string) => sites.find(s => s.id === id)?.name || "—";
  const visibleVehicles = useMemo(() => {
    const rows = siteFilter ? vehicles.filter(v => v.site_id === siteFilter) : vehicles;
    if (section === "vehicle-in") return rows.filter(v => v.status === "IN");
    if (section === "vehicle-out") return rows.filter(v => v.status === "IN");
    if (section === "vehicle-in-history") return rows;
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
    setStatusEdits(Object.fromEntries(rows.filter(v => v.status === "IN").map(v => [v.id, {
      status: v.vehicle_status || "Check In Progress",
      reason: v.open_reason || ""
    }])));
    const ids = rows.map(v => v.id);
    if (ids.length) {
      const { data: logs, error: logError } = await supabase.from("vehicle_status_history").select("*").in("vehicle_visit_id", ids).order("changed_at", { ascending: false }).limit(10000);
      if (logError) setMessage("Vehicle records loaded, but status history could not be loaded: " + logError.message);
      else setHistory((logs || []) as StatusLog[]);
    } else setHistory([]);
    setLoading(false);
  }

  useEffect(() => { setPreviewMode(window.location.hostname !== "ptc-garage.vercel.app"); }, []);
  useEffect(() => { if (!isAdmin) setSiteFilter(profile.site_id || ""); }, [profile.user_id, profile.role, profile.site_id]);
  useEffect(() => { void load(); }, [profile.user_id, section]);

  async function registerVehicleIn(e: FormEvent) {
    e.preventDefault();
    if (previewMode) { setMessage("Preview is read-only. Connect a separate test database before saving records."); return; }
    if (!supabase) return;
    const actualSite = isAdmin ? siteFilter : profile.site_id;
    if (!actualSite) { setMessage("Please select a site before registering the vehicle."); return; }
    if (!ptcId.trim() || !vehicleNumber.trim() || !problem.trim()) {
      setMessage("PTC ID, Vehicle Number and Problem Description are required.");
      return;
    }
    if (purpose === "Other" && !otherPurpose.trim()) { setMessage("Please describe the Other purpose."); return; }
    setSaving(true); setMessage("");
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("vehicle_visits").insert({
      site_id: actualSite,
      ptc_id: ptcId.trim(),
      vehicle_type: vehicleNumber.trim(),
      complaint: problem.trim(),
      purpose_of_visit: purpose === "Other" ? "Other: " + otherPurpose.trim() : purpose,
      in_remark: inRemarks.trim() || null,
      received_by: user?.id
    });
    if (error) setMessage("Could not register Vehicle IN: " + error.message);
    else {
      setMessage("Vehicle IN registered successfully. Status: Check In Progress.");
      setPtcId(""); setVehicleNumber(""); setProblem(""); setPurpose("Breakdown"); setOtherPurpose(""); setInRemarks("");
      await load();
    }
    setSaving(false);
  }

  async function updateVehicleStatus(vehicle: Visit) {
    if (previewMode) { setMessage("Preview is read-only. Connect a separate test database before saving records."); return; }
    if (!supabase) return;
    const edit = statusEdits[vehicle.id] || { status: vehicle.vehicle_status || "Check In Progress", reason: vehicle.open_reason || "" };
    if (edit.status === "Waiting for Parts" && !edit.reason.trim()) {
      setMessage("Enter the reason / parts required while the vehicle is waiting.");
      return;
    }
    setSaving(true); setMessage("");
    const payload: Record<string, unknown> = {
      vehicle_status: edit.status,
      vehicle_status_updated_at: new Date().toISOString(),
      open_reason: edit.reason.trim() || null
    };
    if (edit.status === "Work in Progress" && !vehicle.repair_started_at) payload.repair_started_at = new Date().toISOString();
    const { error } = await supabase.from("vehicle_visits").update(payload).eq("id", vehicle.id).eq("status", "IN");
    if (error) setMessage("Could not update vehicle status: " + error.message);
    else { setMessage("Vehicle status updated successfully."); await load(); }
    setSaving(false);
  }

  function selectForRelease(vehicle: Visit) {
    setSelectedId(vehicle.id);
    setRepairStart(localInput(vehicle.repair_started_at || (vehicle.vehicle_status === "Work in Progress" ? vehicle.vehicle_status_updated_at : null)));
    setRepairComplete(localInput());
    setPartsUsed(vehicle.parts_used || "");
    setFinalWork(vehicle.final_work_description || vehicle.work_description || "");
    setCompletedBy(vehicle.work_completed_by || profile.full_name || "");
    setDriverConfirmed(Boolean(vehicle.driver_handover_confirmed));
    setDriverName(vehicle.driver_name || "");
    setOutRemarks(vehicle.out_remark || "");
    setWorkers(vehicle.work_details?.length ? vehicle.work_details : [{ name: "", designation: "Mechanic", work_done: "" }]);
  }

  async function releaseVehicle(e: FormEvent) {
    e.preventDefault();
    if (previewMode) { setMessage("Preview is read-only. Connect a separate test database before saving records."); return; }
    if (!supabase || !selectedVehicle) return;
    if (!repairStart || !repairComplete || new Date(repairComplete) < new Date(repairStart)) {
      setMessage("Enter valid Repair Start and Completion date/time. Completion cannot be before repair start.");
      return;
    }
    if (!finalWork.trim() || !completedBy.trim()) { setMessage("Final Work Description and Work Completed By are required."); return; }
    if (workers.some(w => !w.name.trim() || !w.designation.trim() || !w.work_done.trim())) {
      setMessage("Complete every mechanic's name, designation and work description, or remove the empty row.");
      return;
    }
    if (!driverConfirmed || !driverName.trim()) { setMessage("Confirm the driver handover and enter the driver's name."); return; }
    setSaving(true); setMessage("");
    const { data: { user } } = await supabase.auth.getUser();
    const now = new Date().toISOString();
    const { error } = await supabase.from("vehicle_visits").update({
      status: "OUT",
      out_at: now,
      released_by: user?.id,
      out_remark: outRemarks.trim() || null,
      work_details: workers.map(w => ({ name: w.name.trim(), designation: w.designation.trim(), work_done: w.work_done.trim() })),
      repair_started_at: isoValue(repairStart),
      repair_completed_at: isoValue(repairComplete),
      parts_used: partsUsed.trim() || null,
      final_work_description: finalWork.trim(),
      work_completed_by: completedBy.trim(),
      driver_handover_confirmed: true,
      driver_name: driverName.trim(),
      vehicle_status: "Complete",
      vehicle_status_updated_at: now,
      open_reason: null
    }).eq("id", selectedVehicle.id).eq("status", "IN");
    if (error) setMessage("Could not register Vehicle OUT: " + error.message);
    else {
      setMessage("Vehicle OUT confirmed. Repair details and driver handover saved.");
      setSelectedId(""); setWorkers([{ name: "", designation: "Mechanic", work_done: "" }]);
      setRepairStart(""); setRepairComplete(localInput()); setPartsUsed(""); setFinalWork(""); setCompletedBy("");
      setDriverConfirmed(false); setDriverName(""); setOutRemarks("");
      await load();
    }
    setSaving(false);
  }

  const title = section === "vehicle-in" ? "Vehicle IN" : section === "vehicle-out" ? "Vehicle OUT" : section === "vehicle-in-history" ? "Vehicle IN History" : "Vehicle OUT History";
  const description = section === "vehicle-in" ? "Register vehicles entering the garage and start their repair tracking." : section === "vehicle-out" ? "Update repair status, record completed work and confirm driver handover before release." : "Review vehicle movements, repair details and status history.";
  const statusFor = (vehicle: Visit) => vehicle.vehicle_status || (vehicle.status === "OUT" ? "Complete" : "Check In Progress");
  const logsFor = (id: string) => history.filter(h => h.vehicle_visit_id === id);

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

    {section === "vehicle-in" && <div className="siteFormCard">
      <div className="siteFormTitle"><div className="siteIcon">01</div><div><h3>Register Vehicle IN</h3><p>PTC ID, vehicle number, site and problem are recorded at garage entry.</p></div></div>
      <form className="siteForm" onSubmit={registerVehicleIn}>
        <div className="siteFields">
          {isAdmin && <label>Site<select required value={siteFilter} onChange={e => setSiteFilter(e.target.value)}><option value="">Select site</option>{sites.filter(s => s.is_active).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
          <label>PTC ID<input value={ptcId} onChange={e => setPtcId(e.target.value)} placeholder="Enter PTC ID" required /></label>
          <label>Vehicle Number<input value={vehicleNumber} onChange={e => setVehicleNumber(e.target.value)} placeholder="Registration / fleet number" required /></label>
          <label>Problem Description<input value={problem} onChange={e => setProblem(e.target.value)} placeholder="Describe the problem" required /></label>
          <label>Purpose of Visit<select value={purpose} onChange={e => { setPurpose(e.target.value); setOtherPurpose(""); }}><option value="">Select purpose</option>{purposes.map(p => <option key={p}>{p}</option>)}</select></label>
          {purpose === "Other" && <label>Other purpose<input value={otherPurpose} onChange={e => setOtherPurpose(e.target.value)} required /></label>}
          <label className="siteAddress">IN Remarks<input value={inRemarks} onChange={e => setInRemarks(e.target.value)} placeholder="Additional notes (optional)" /></label>
        </div>
        <div className="siteFormActions"><button className="primaryBtn siteSave" disabled={saving || previewMode}>{saving ? "Saving..." : "Register Vehicle IN"}</button></div>
      </form>
    </div>}

    {section === "vehicle-out" && <div className="siteFormCard">
      <div className="siteFormTitle"><div className="siteIcon">02</div><div><h3>Repair Completion & Vehicle OUT</h3><p>Select a vehicle currently in the garage. Complete the repair record and confirm the driver's handover.</p></div></div>
      <div className="siteFields">
        <label className="siteAddress">Select vehicle currently in garage<select value={selectedId} onChange={e => { const v = vehicles.find(x => x.id === e.target.value); if (v) selectForRelease(v); else setSelectedId(""); }}><option value="">Select vehicle</option>{vehicles.filter(v => v.status === "IN" && (!siteFilter || v.site_id === siteFilter)).map(v => <option key={v.id} value={v.id}>{v.ptc_id || "No PTC ID"} · {v.vehicle_type} · {siteName(v.site_id)}</option>)}</select></label>
      </div>
      {selectedVehicle && <form className="siteForm" onSubmit={releaseVehicle}>
        <div className="selectedVehiclePanel"><div className="selectedVehicleHeader"><b>Vehicle / breakdown details</b><span className="statusActive">{statusFor(selectedVehicle)}</span></div>
          <div className="selectedVehicleGrid">
            <div><small>PTC ID</small><strong>{selectedVehicle.ptc_id || "—"}</strong></div><div><small>Vehicle Number</small><strong>{selectedVehicle.vehicle_type}</strong></div><div><small>Site</small><strong>{siteName(selectedVehicle.site_id)}</strong></div>
            <div><small>Garage IN</small><strong>{formatDateTime(selectedVehicle.in_at)}</strong></div><div className="selectedVehicleWide"><small>Problem</small><strong>{selectedVehicle.complaint}</strong></div>
            <div className="selectedVehicleWide"><small>Current open reason</small><strong>{selectedVehicle.open_reason || selectedVehicle.complaint}</strong></div>
          </div>
        </div>
        <div className="siteFields">
          <label>Repair Start Date & Time<input type="datetime-local" value={repairStart} onChange={e => setRepairStart(e.target.value)} required /></label>
          <label>Repair Completion Date & Time<input type="datetime-local" value={repairComplete} onChange={e => setRepairComplete(e.target.value)} required /></label>
          <label className="siteAddress">Parts Used<input value={partsUsed} onChange={e => setPartsUsed(e.target.value)} placeholder="List parts fitted / used" /></label>
          <label className="siteAddress">Final Work Description<textarea value={finalWork} onChange={e => setFinalWork(e.target.value)} placeholder="Describe the final repair and checks completed" required /></label>
          <label>Work Completed By<input value={completedBy} onChange={e => setCompletedBy(e.target.value)} placeholder="Technician / responsible person" required /></label>
        </div>
        <div className="siteFormCard" style={{ marginTop: 18 }}>
          <div className="workTeamHeading"><b>Mechanic / Technician details</b><button type="button" className="secondaryBtn" onClick={() => setWorkers(p => [...p, { name: "", designation: "Mechanic", work_done: "" }])}>+ Add mechanic</button></div>
          {workers.map((worker, index) => <div className="workTeamRow" key={index}>
            <label>Mechanic / Technician Name<input value={worker.name} onChange={e => setWorkers(p => p.map((w, i) => i === index ? { ...w, name: e.target.value } : w))} required /></label>
            <label>Designation<input value={worker.designation} onChange={e => setWorkers(p => p.map((w, i) => i === index ? { ...w, designation: e.target.value } : w))} required /></label>
            <label>Work Description<input value={worker.work_done} onChange={e => setWorkers(p => p.map((w, i) => i === index ? { ...w, work_done: e.target.value } : w))} required /></label>
            {workers.length > 1 && <button type="button" className="iconAction deactivate" onClick={() => setWorkers(p => p.filter((_, i) => i !== index))}>Remove</button>}
          </div>)}
        </div>
        <div className="siteFormCard" style={{ marginTop: 18 }}>
          <div className="siteFormTitle"><div className="siteIcon">03</div><div><h3>Driver handover confirmation</h3><p>Confirm the vehicle was handed back to its driver before completing Vehicle OUT.</p></div></div>
          <div className="siteFields"><label>Driver Name<input value={driverName} onChange={e => setDriverName(e.target.value)} required /></label><label className="siteAddress">OUT Remarks<input value={outRemarks} onChange={e => setOutRemarks(e.target.value)} placeholder="Final inspection / release remarks" /></label></div>
          <label className="siteFootnote" style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16 }}><input type="checkbox" checked={driverConfirmed} onChange={e => setDriverConfirmed(e.target.checked)} /> I confirm the vehicle has been handed over to the driver.</label>
        </div>
        <div className="siteFormActions"><button className="primaryBtn siteSave" disabled={saving || previewMode}>{saving ? "Saving..." : "Confirm Vehicle OUT"}</button></div>
      </form>}
    </div>}

    {section === "vehicle-out" && <div className="siteListHeader"><div><h3>Vehicles waiting in the garage</h3><p>Update the operational stage and the reason when work is not yet complete.</p></div><span className="siteCount">{vehicles.filter(v => v.status === "IN").length} Open</span></div>}
    {visibleVehicles.map(vehicle => <article className="recordCard" key={vehicle.id}>
      <div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{vehicle.ptc_id || "No PTC ID"} · {siteName(vehicle.site_id)}</span><h3>{vehicle.vehicle_type}</h3><small>{vehicle.purpose_of_visit || "Garage visit"}</small></div><span className={vehicle.status === "IN" ? "statusActive" : "statusInactive"}>{statusFor(vehicle)}</span></div>
      <div className="recordCardFields">
        <div className="recordCardField"><small>Problem</small><b>{vehicle.complaint}</b></div><div className="recordCardField"><small>Garage IN</small><b>{formatDateTime(vehicle.in_at)}</b></div>
        <div className="recordCardField"><small>Repair duration</small><b>{vehicle.repair_started_at ? formatDateTime(vehicle.repair_started_at) + " → " + (vehicle.repair_completed_at ? formatDateTime(vehicle.repair_completed_at) : "In progress") : "Not started"}</b></div>
        <div className="recordCardField"><small>Garage duration</small><b>{vehicle.out_at ? formatDateTime(vehicle.out_at) : "Still in garage"}</b></div>
        <div className="recordCardField"><small>Open reason</small><b>{vehicle.open_reason || (vehicle.status === "IN" ? vehicle.complaint : "—")}</b></div>
      </div>
      {vehicle.status === "IN" && <div className="storeEditForm recordCardStoreEdit">
        <div className="storeEditHeading"><div><b>Update repair status</b><small>Each change is automatically added to status history.</small></div><span>WORKFLOW</span></div>
        <div className="storeEditSection">
          <label>Vehicle Status<select value={statusEdits[vehicle.id]?.status || statusFor(vehicle)} onChange={e => setStatusEdits(p => ({ ...p, [vehicle.id]: { status: e.target.value, reason: p[vehicle.id]?.reason ?? vehicle.open_reason ?? "" } }))}>{statuses.map(s => <option key={s}>{s}</option>)}</select></label>
          <label>Reason / Parts Required<input value={statusEdits[vehicle.id]?.reason ?? vehicle.open_reason ?? ""} onChange={e => setStatusEdits(p => ({ ...p, [vehicle.id]: { status: p[vehicle.id]?.status ?? statusFor(vehicle), reason: e.target.value } }))} placeholder="Why is the vehicle still open?" /></label>
          <button type="button" className="primaryBtn siteSave" disabled={saving || previewMode} onClick={() => updateVehicleStatus(vehicle)}>Save Status</button>
        </div>
      </div>}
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
    </article>)}
    {!loading && visibleVehicles.length === 0 && <div className="siteEmpty">{section === "vehicle-in" || section === "vehicle-out" ? "No matching vehicles found." : "No vehicle history records found."}</div>}
    {loading && <div className="siteEmpty">Loading vehicle records...</div>}
    <div className="siteFootnote">Vehicle IN/OUT timestamps are automatic. Repair time is calculated from Repair Start to Repair Completion; garage duration is calculated from IN to OUT. Existing historical records remain available.</div>
  </section>;
}
