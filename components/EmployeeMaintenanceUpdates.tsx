"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Plus, Pencil, Trash2, RefreshCw, Save, X, Download, Users, Printer } from "lucide-react";

type Profile = { user_id: string; full_name: string; username?: string | null; role: string; site_id: string | null };
type Site = { id: string; name: string; code?: string; is_active?: boolean };
type Employee = { id: string; employee_code: string | null; full_name: string; designation: string | null; site_id: string | null; employment_status: string };
type RecordRow = {
  id: string; maintenance_date: string; employee_id: string | null; employee_name: string;
  employee_code: string | null; ptc_id: string | null; vehicle_name: string | null;
  site_id: string; work_description: string; start_time: string | null; end_time: string | null;
  duration_minutes: number | null; maintenance_history_id?: string | null; supervisor_user_id: string; supervisor_name: string; created_at: string;
};
type DailyHistoryRow = { id:string; maintenance_date:string|null; ptc_id:string|null; vehicle_number:string|null; vehicle_type:string|null; site_id:string|null; work_description:string|null; work_spare_parts:string; mechanic_name:string|null; source_file:string|null };
type FormState = {
  maintenance_date: string; employee_ids: string[]; ptc_id: string; vehicle_name: string;
  site_id: string; work_description: string; start_time: string; end_time: string;
};
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
const emptyForm = (site_id = ""): FormState => ({
  maintenance_date: today(), employee_ids: [], ptc_id: "", vehicle_name: "",
  site_id, work_description: "", start_time: "", end_time: ""
});
const durationMinutes = (start: string, end: string) => {
  if (!start || !end) return null;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  let mins = eh * 60 + em - (sh * 60 + sm);
  if (mins < 0) mins += 1440;
  return mins;
};
const durationLabel = (mins: number | null | undefined) => {
  if (mins === null || mins === undefined) return "—";
  const h = Math.floor(mins / 60), m = mins % 60;
  return [h ? h + "h" : "", m ? m + "m" : ""].filter(Boolean).join(" ") || "0m";
};
const displayDate = (value: string) => { if (!value) return "—"; const [y,m,d] = value.split("-"); return `${d}-${m}-${y.slice(-2)}`; };
const csvCell = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';

export default function EmployeeMaintenanceUpdates({ profile, sites: suppliedSites = [] }: { profile: Profile; sites?: Site[] }) {
  const isAdmin = profile.role === "admin";
  const [sites, setSites] = useState<Site[]>(suppliedSites);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [dailyHistory, setDailyHistory] = useState<DailyHistoryRow[]>([]);
  const [assigningHistory, setAssigningHistory] = useState<DailyHistoryRow | null>(null);
  const [assignmentEmployeeIds, setAssignmentEmployeeIds] = useState<string[]>([]);
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const [supervisors, setSupervisors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm(profile.site_id || ""));
  const [filterSite, setFilterSite] = useState("all");
  const [filterEmployee, setFilterEmployee] = useState("all");
  const [filterSupervisor, setFilterSupervisor] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  async function loadAll() {
    if (!supabase) return;
    setLoading(true); setError("");
    const employeeQuery = isAdmin
      ? supabase.from("employee_directory").select("id,employee_code,full_name,designation,site_id,employment_status").order("full_name")
      : supabase.from("employee_directory").select("id,employee_code,full_name,designation,site_id,employment_status").eq("employment_status", "Active").order("full_name");
    const [employeeResult, recordResult, siteResult, historyResult] = await Promise.all([
      employeeQuery,
      supabase.from("employee_maintenance_updates").select("*").order("maintenance_date", { ascending: false }).order("created_at", { ascending: false }).limit(5000),
      suppliedSites.length ? Promise.resolve({ data: suppliedSites, error: null }) : supabase.from("sites").select("id,name,code,is_active").order("name"),
      isAdmin ? supabase.from("maintenance_history").select("id,maintenance_date,ptc_id,vehicle_number,vehicle_type,site_id,work_description,work_spare_parts,mechanic_name,source_file").eq("source_sheet", "Daily Maintenance").order("maintenance_date", { ascending: false }).limit(300) : Promise.resolve({ data: [], error: null })
    ]);
    if (employeeResult.error) setError("Could not load employees: " + employeeResult.error.message);
    else setEmployees((employeeResult.data || []) as Employee[]);
    if (recordResult.error) setError("Could not load employee maintenance updates: " + recordResult.error.message);
    else setRecords((recordResult.data || []) as RecordRow[]);
    if (historyResult.error) setError("Could not load Daily Maintenance entries: " + historyResult.error.message);
    else setDailyHistory((historyResult.data || []) as DailyHistoryRow[]);
    if (siteResult.data) setSites(siteResult.data as Site[]);
    if (isAdmin && recordResult.data?.length) {
      const ids = [...new Set(recordResult.data.map((r: any) => r.supervisor_user_id).filter(Boolean))];
      if (ids.length) {
        const { data } = await supabase.from("profiles").select("user_id,full_name,username").in("user_id", ids);
        const names: Record<string, string> = {};
        for (const p of data || []) names[p.user_id] = p.full_name || p.username || p.user_id;
        setSupervisors(names);
      }
    }
    setLoading(false);
  }

  useEffect(() => { void loadAll(); }, []);

  const siteLabel = (id: string) => sites.find(s => s.id === id)?.name || "—";
  const eligibleEmployees = useMemo(() => employees.filter(e => !form.site_id || e.site_id === form.site_id), [employees, form.site_id]);
  const filteredRecords = useMemo(() => records.filter(r =>
    (filterSite === "all" || r.site_id === filterSite)
    && (filterEmployee === "all" || r.employee_id === filterEmployee)
    && (filterSupervisor === "all" || r.supervisor_user_id === filterSupervisor)
    && (!fromDate || r.maintenance_date >= fromDate)
    && (!toDate || r.maintenance_date <= toDate)
  ).sort((a, b) => b.maintenance_date.localeCompare(a.maintenance_date) || a.ptc_id?.localeCompare(b.ptc_id || "") || a.employee_name.localeCompare(b.employee_name)), [records, filterSite, filterEmployee, filterSupervisor, fromDate, toDate]);
  const selectedEmployees = employees.filter(e => form.employee_ids.includes(e.id));
  const duration = durationMinutes(form.start_time, form.end_time);
  const reportStats = useMemo(() => ({
    records: filteredRecords.length,
    vehicles: new Set(filteredRecords.map(r => (r.ptc_id || "").trim()).filter(Boolean)).size,
    employees: new Set(filteredRecords.map(r => r.employee_id || r.employee_name)).size,
    totalMinutes: filteredRecords.reduce((sum, r) => sum + Number(r.duration_minutes || 0), 0)
  }), [filteredRecords]);

  function startAdd() {
    setEditingId("");
    setForm(emptyForm(profile.site_id || ""));
    setError(""); setMessage(""); setFormOpen(true);
  }
  function startEdit(row: RecordRow) {
    if (!isAdmin) return;
    setEditingId(row.id);
    setForm({
      maintenance_date: row.maintenance_date || "", employee_ids: row.employee_id ? [row.employee_id] : [],
      ptc_id: row.ptc_id || "", vehicle_name: row.vehicle_name || "", site_id: row.site_id,
      work_description: row.work_description || "", start_time: (row.start_time || "").slice(0, 5),
      end_time: (row.end_time || "").slice(0, 5)
    });
    setError(""); setMessage(""); setFormOpen(true);
  }
  function printReport() { window.print(); }

  function exportReport() {
    const headings = ["Date", "Site", "PTC ID", "Vehicle / Equipment", "Employee", "Employee Code", "Work Description", "Start Time", "End Time", "Duration", "Supervisor"];
    const rows = filteredRecords.map(r => [
      displayDate(r.maintenance_date), siteLabel(r.site_id), r.ptc_id, r.vehicle_name, r.employee_name,
      r.employee_code, r.work_description, String(r.start_time || "").slice(0, 5),
      String(r.end_time || "").slice(0, 5), durationLabel(r.duration_minutes),
      supervisors[r.supervisor_user_id] || r.supervisor_name || ""
    ]);
    const csv = [headings, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `employee-maintenance-report-${today()}.csv`;
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || saving) return;
    if (!isAdmin && (!profile.site_id || form.site_id !== profile.site_id)) {
      setError("Your account can only submit updates for its assigned site."); return;
    }
    if (!form.employee_ids.length || selectedEmployees.length !== form.employee_ids.length || !form.maintenance_date || !form.ptc_id.trim() || !form.work_description.trim() || !form.start_time || !form.end_time || duration === null) {
      setError("Please select at least one employee and complete Date, PTC ID, Work Description, Start Time and End Time."); return;
    }
    if (isAdmin && !form.site_id) { setError("Please select a site."); return; }
    if (selectedEmployees.some(emp => emp.site_id !== (isAdmin ? form.site_id : profile.site_id))) {
      setError("All selected employees must belong to the selected site."); return;
    }
    setSaving(true); setError(""); setMessage("");
    const siteId = isAdmin ? form.site_id : profile.site_id!;
    const common = {
      maintenance_date: form.maintenance_date, ptc_id: form.ptc_id.trim(),
      vehicle_name: form.vehicle_name.trim() || null, site_id: siteId,
      work_description: form.work_description.trim(), start_time: form.start_time,
      end_time: form.end_time, duration_minutes: duration
    };
    try {
      if (editingId) {
        const current = records.find(row => row.id === editingId);
        if (!current) throw new Error("The employee work record could not be found. Refresh and try again.");
        const employee = selectedEmployees[0];
        if (current.maintenance_history_id) {
          const linkedNames = records.filter(row => row.maintenance_history_id === current.maintenance_history_id)
            .map(row => row.id === editingId ? selectedEmployees[0].full_name : row.employee_name);
          const { error: historyError } = await supabase.from("maintenance_history").update({
            maintenance_date: common.maintenance_date, ptc_id: common.ptc_id,
            vehicle_number: common.vehicle_name, vehicle_type: common.vehicle_name,
            site_id: siteId, source_site: siteLabel(siteId),
            work_description: common.work_description, work_spare_parts: common.work_description,
            mechanic_name: linkedNames.join(", ")
          }).eq("id", current.maintenance_history_id);
          if (historyError) throw historyError;
          const { error: siblingsError } = await supabase.from("employee_maintenance_updates")
            .update({ ...common, updated_at: new Date().toISOString() })
            .eq("maintenance_history_id", current.maintenance_history_id);
          if (siblingsError) throw siblingsError;
        }
        const { error: updateError } = await supabase.from("employee_maintenance_updates").update({
          ...common, employee_id: employee.id, employee_name: employee.full_name,
          employee_code: employee.employee_code, updated_at: new Date().toISOString()
        }).eq("id", editingId);
        if (updateError) throw updateError;
        setMessage("Employee maintenance record updated and linked history synchronized.");
      } else {
        const names = selectedEmployees.map(emp => emp.full_name);
        const historyId = crypto.randomUUID();
        const { error: historyError } = await supabase.from("maintenance_history").insert({
          id: historyId, maintenance_date: common.maintenance_date, ptc_id: common.ptc_id,
          vehicle_number: common.vehicle_name, vehicle_type: common.vehicle_name,
          site_id: siteId, source_site: siteLabel(siteId),
          work_description: common.work_description, work_spare_parts: common.work_description,
          mechanic_name: names.join(", "), work_type: "Maintenance",
          work_details: names.map(name => ({ name, work_done: common.work_description })),
          source_sheet: "Daily Maintenance", source_file: "PTC Garage App - Employee Maintenance Sync",
          created_by: profile.user_id
        });
        if (historyError) throw historyError;
        const { error: insertError } = await supabase.from("employee_maintenance_updates").insert(selectedEmployees.map(emp => ({
          ...common, employee_id: emp.id, employee_name: emp.full_name, employee_code: emp.employee_code,
          maintenance_history_id: historyId,
          supervisor_user_id: profile.user_id, supervisor_name: profile.full_name,
          created_by: profile.user_id
        })));
        if (insertError) {
          await supabase.from("maintenance_history").delete().eq("id", historyId);
          throw insertError;
        }
        setMessage(`Work update saved for ${selectedEmployees.length} employee(s) and added once to Daily Maintenance History.`);
      }
      setFormOpen(false); setEditingId(""); setForm(emptyForm(profile.site_id || ""));
      await loadAll();
    } catch (e: any) {
      setError("Could not save employee maintenance update: " + (e?.message || "Unknown error"));
    }
    setSaving(false);
  }

  async function startAssignHistory(row: DailyHistoryRow) {
    if (!supabase) return;
    const { data, error: linkError } = await supabase.from("employee_maintenance_updates")
      .select("employee_id").eq("maintenance_history_id", row.id);
    if (linkError) { setError("Could not load assigned employees: " + linkError.message); return; }
    setAssigningHistory(row);
    setAssignmentEmployeeIds((data || []).map((item: any) => item.employee_id).filter(Boolean));
    setError(""); setMessage("");
  }

  async function saveHistoryAssignments() {
    if (!isAdmin || !supabase || !assigningHistory || assignmentSaving) return;
    const selected = employees.filter(emp => assignmentEmployeeIds.includes(emp.id));
    if (selected.some(emp => emp.site_id !== assigningHistory.site_id)) {
      setError("All selected employees must belong to the Daily Maintenance entry's site."); return;
    }
    setAssignmentSaving(true); setError(""); setMessage("");
    try {
      const { data: existing, error: existingError } = await supabase.from("employee_maintenance_updates")
        .select("id,employee_id,start_time,end_time,duration_minutes,supervisor_user_id,supervisor_name,created_by")
        .eq("maintenance_history_id", assigningHistory.id);
      if (existingError) throw existingError;
      const existingByEmployee = new Map((existing || []).map((row: any) => [row.employee_id, row]));
      const selectedIds = new Set(selected.map(emp => emp.id));
      const removeIds = (existing || []).filter((row: any) => !selectedIds.has(row.employee_id)).map((row: any) => row.id);
      if (removeIds.length) {
        const { error: deleteError } = await supabase.from("employee_maintenance_updates").delete().in("id", removeIds);
        if (deleteError) throw deleteError;
      }
      const history = assigningHistory;
      for (const emp of selected) {
        const old: any = existingByEmployee.get(emp.id);
        const payload: any = {
          maintenance_history_id: history.id, maintenance_date: history.maintenance_date,
          employee_id: emp.id, employee_name: emp.full_name, employee_code: emp.employee_code,
          ptc_id: history.ptc_id || "", vehicle_name: history.vehicle_type || history.vehicle_number || null,
          site_id: history.site_id, work_description: history.work_description || history.work_spare_parts,
          start_time: old?.start_time ?? null, end_time: old?.end_time ?? null,
          duration_minutes: old?.duration_minutes ?? null,
          supervisor_user_id: old?.supervisor_user_id || profile.user_id,
          supervisor_name: old?.supervisor_name || "Admin Assigned",
          created_by: old?.created_by || profile.user_id,
          updated_at: new Date().toISOString()
        };
        const result = old
          ? await supabase.from("employee_maintenance_updates").update(payload).eq("id", old.id)
          : await supabase.from("employee_maintenance_updates").insert(payload);
        if (result.error) throw result.error;
      }
      const { error: historyUpdateError } = await supabase.from("maintenance_history").update({
        mechanic_name: selected.map(emp => emp.full_name).join(", ") || null
      }).eq("id", history.id);
      if (historyUpdateError) throw historyUpdateError;
      setMessage("Employees assigned to Daily Maintenance History and Employee Maintenance Report synchronized.");
      setAssigningHistory(null); setAssignmentEmployeeIds([]);
      await loadAll();
    } catch (e: any) {
      setError("Could not assign employees: " + (e?.message || "Unknown error"));
    } finally { setAssignmentSaving(false); }
  }

  async function deleteRecord(row: RecordRow) {
    if (!isAdmin || !supabase || !window.confirm("Permanently delete this employee maintenance record?")) return;
    setError(""); setMessage("");
    const { error: deleteError } = await supabase.from("employee_maintenance_updates").delete().eq("id", row.id);
    if (deleteError) setError("Could not delete record: " + deleteError.message);
    else {
      if (row.maintenance_history_id) {
        const remaining = records.filter(item => item.maintenance_history_id === row.maintenance_history_id && item.id !== row.id);
        const history = dailyHistory.find(item => item.id === row.maintenance_history_id);
        if (remaining.length) {
          await supabase.from("maintenance_history").update({ mechanic_name: remaining.map(item => item.employee_name).join(", ") }).eq("id", row.maintenance_history_id);
        } else if (history?.source_file === "PTC Garage App - Employee Maintenance Sync") {
          const { error: historyDeleteError } = await supabase.from("maintenance_history").delete().eq("id", row.maintenance_history_id);
          if (historyDeleteError) setError("Employee record deleted, but linked history could not be removed: " + historyDeleteError.message);
        } else {
          await supabase.from("maintenance_history").update({ mechanic_name: null }).eq("id", row.maintenance_history_id);
        }
      }
      if (!error) setMessage("Employee maintenance record deleted.");
      await loadAll();
    }
  }

  return <section className="sitePage employeeMaintenancePrint">
    <div className="siteIntro">
      <div><span className="eyebrow dark">{isAdmin ? "WORKFORCE ANALYTICS" : "WORKSHOP OPERATIONS"}</span>
        <h1>{isAdmin ? "Employee Maintenance Reports" : "Employee Work Updates"}</h1>
        <p>{isAdmin ? "Review team activity across sites, analyse working hours and export filtered maintenance reports." : "Record the complete team working on each vehicle, with work timings and automatic duration tracking."}</p>
      </div>
      <div className="employeeMaintenanceNoPrint" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {isAdmin && <>
          <button type="button" className="primaryBtn" onClick={exportReport} disabled={!filteredRecords.length}><Download size={16}/> Export report (CSV)</button>
          <button type="button" className="secondaryBtn" onClick={printReport} disabled={!filteredRecords.length}><Printer size={16}/> Print / Save PDF</button>
        </>}
        <button type="button" className="refreshBtn" onClick={() => void loadAll()}><RefreshCw size={16}/> Refresh</button>
        {!isAdmin && <button type="button" className="primaryBtn" onClick={startAdd}><Plus size={16}/> Add update</button>}
      </div>
    </div>

    <div className="employeeMaintenanceStats">
      <article className="employeeMaintenanceStat"><span>{isAdmin ? "FILTERED WORK RECORDS" : "MY WORK RECORDS"}</span><strong>{reportStats.records.toLocaleString()}</strong><small>{isAdmin ? "Matching current report filters" : "Updates submitted by your account"}</small></article>
      <article className="employeeMaintenanceStat"><span>VEHICLES SERVICED</span><strong>{reportStats.vehicles.toLocaleString()}</strong><small>Distinct PTC IDs in this view</small></article>
      <article className="employeeMaintenanceStat"><span>TEAM MEMBERS</span><strong>{reportStats.employees.toLocaleString()}</strong><small>Employees represented in the records</small></article>
      <article className="employeeMaintenanceStat"><span>TOTAL WORK HOURS</span><strong>{(reportStats.totalMinutes / 60).toFixed(1)}h</strong><small>Combined recorded duration</small></article>
    </div>

    {message && <div className="siteSuccess" style={{ marginBottom: 14 }}>{message}</div>}
    {error && <div className="siteError" style={{ marginBottom: 14 }}>{error}</div>}

    {formOpen && <form className="siteFormCard employeeMaintenanceForm" onSubmit={save}>
      <div className="siteFormTitle"><div className="siteIcon"><Users size={20}/></div><div><h3>{editingId ? "Edit employee work record" : "Record vehicle work team"}</h3><p>{isAdmin ? "Review and correct the employee, work details and recorded timings." : "Select every team member who worked on this vehicle. Each employee will be linked to the same work entry."}</p></div></div>
      <div className="siteFields">
        <label>Date<input type="date" value={form.maintenance_date} onChange={e => setForm(v => ({ ...v, maintenance_date: e.target.value }))} required/></label>
        {isAdmin && <label>Site<select value={form.site_id} onChange={e => setForm(v => ({ ...v, site_id: e.target.value, employee_ids: [] }))} required><option value="">Select site</option>{sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        <div style={{ gridColumn: "1 / -1", border: "1px solid var(--border, #ddd)", borderRadius: 10, padding: 12 }}>
          <b style={{ display: "block", marginBottom: 8 }}>Employees who worked on this vehicle ({form.employee_ids.length} selected)</b>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 18px" }}>
            {eligibleEmployees.map(emp => <label key={emp.id} style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 190 }}>
              <input type="checkbox" checked={form.employee_ids.includes(emp.id)} onChange={e => setForm(v => ({ ...v, employee_ids: e.target.checked ? [...v.employee_ids, emp.id] : v.employee_ids.filter(id => id !== emp.id) }))}/>
              <span>{emp.employee_code ? emp.employee_code + " · " : ""}{emp.full_name}</span>
            </label>)}
            {!eligibleEmployees.length && <span>No active employees found for this site.</span>}
          </div>
        </div>
        <label>PTC ID<input value={form.ptc_id} onChange={e => setForm(v => ({ ...v, ptc_id: e.target.value }))} placeholder="Enter PTC ID" required/></label>
        <label>Vehicle / Equipment<input value={form.vehicle_name} onChange={e => setForm(v => ({ ...v, vehicle_name: e.target.value }))} placeholder="Vehicle or equipment"/></label>
        <label>Start Time<input type="time" value={form.start_time} onChange={e => setForm(v => ({ ...v, start_time: e.target.value }))} required/></label>
        <label>End Time<input type="time" value={form.end_time} onChange={e => setForm(v => ({ ...v, end_time: e.target.value }))} required/></label>
        <label style={{ gridColumn: "1 / -1" }}>Work Description<textarea value={form.work_description} onChange={e => setForm(v => ({ ...v, work_description: e.target.value }))} rows={3} placeholder="Describe the work completed by the team" required/></label>
        <div className="recordCardField"><small>Duration (automatic)</small><b>{durationLabel(duration)}</b></div>
      </div>
      <div className="siteFormActions"><button type="submit" className="primaryBtn" disabled={saving}><Save size={16}/>{saving ? "Saving..." : editingId ? "Save changes" : `Save for ${form.employee_ids.length} employee(s)`}</button><button type="button" className="secondaryBtn" onClick={() => { setFormOpen(false); setEditingId(""); }}><X size={16}/> Cancel</button></div>
    </form>}

    {isAdmin && <div className="siteFormCard" style={{ marginBottom: 16 }}>
      <div className="siteFormTitle"><div className="siteIcon"><Download size={18}/></div><div><h3>Report filters</h3><p>Refine the report by site, employee, supervisor and maintenance date.</p></div></div>
      <div className="employeeDirectoryFilters">
        <label>Site<select value={filterSite} onChange={e => { const nextSite = e.target.value; setFilterSite(nextSite); if (filterEmployee !== "all" && !employees.some(emp => emp.id === filterEmployee && (nextSite === "all" || emp.site_id === nextSite))) setFilterEmployee("all"); }}><option value="all">All sites</option>{sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>Employee<select value={filterEmployee} onChange={e => setFilterEmployee(e.target.value)}><option value="all">All employees</option>{employees.filter(emp => filterSite === "all" || emp.site_id === filterSite).map(e => <option key={e.id} value={e.id}>{e.full_name}{e.employment_status !== "Active" ? " (Inactive)" : ""}</option>)}</select></label>
        <label>Supervisor<select value={filterSupervisor} onChange={e => setFilterSupervisor(e.target.value)}><option value="all">All supervisors</option>{Object.entries(supervisors).map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>From date<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)}/></label>
        <label>To date<input type="date" value={toDate} onChange={e => setToDate(e.target.value)}/></label>
      </div>
    </div>}

    {isAdmin && <div className="siteFormCard" style={{ marginBottom: 16 }}>
      <div className="siteFormTitle"><div className="siteIcon"><Users size={18}/></div><div><h3>Daily Maintenance – assign employees</h3><p>Choose employees for Admin-entered Daily Maintenance history. Assigned work will appear in the Employee Maintenance Report.</p></div></div>
      <div style={{ display: "grid", gap: 8 }}>
        {dailyHistory.map(row => {
          const assigned = records.filter(item => item.maintenance_history_id === row.id);
          return <div key={row.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: 10, border: "1px solid var(--border, #ddd)", borderRadius: 9 }}>
            <div><b>{row.ptc_id || "No PTC ID"} · {row.work_description || row.work_spare_parts}</b><small style={{ display: "block", color: "#64748b" }}>{displayDate(row.maintenance_date || "")} · {siteLabel(row.site_id || "")} · {assigned.length ? assigned.map(x => x.employee_name).join(", ") : "No employees assigned"}</small></div>
            <button type="button" className="secondaryBtn" onClick={() => void startAssignHistory(row)}>{assigned.length ? "Edit employees" : "Assign employees"}</button>
          </div>;
        })}
        {!dailyHistory.length && <div className="siteEmpty">No Daily Maintenance history entries found.</div>}
      </div>
    </div>}

    {assigningHistory && isAdmin && <div className="siteFormCard" style={{ marginBottom: 16 }}>
      <div className="siteFormTitle"><div className="siteIcon"><Users size={18}/></div><div><h3>Assign employees to Daily Maintenance</h3><p>{assigningHistory.ptc_id || "PTC"} · {assigningHistory.work_description || assigningHistory.work_spare_parts}</p></div></div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 18px" }}>
        {employees.filter(emp => emp.site_id === assigningHistory.site_id).map(emp => <label key={emp.id} style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 190 }}>
          <input type="checkbox" checked={assignmentEmployeeIds.includes(emp.id)} onChange={e => setAssignmentEmployeeIds(ids => e.target.checked ? [...ids, emp.id] : ids.filter(id => id !== emp.id))}/>
          <span>{emp.employee_code ? emp.employee_code + " · " : ""}{emp.full_name}{emp.employment_status !== "Active" ? " (Inactive)" : ""}</span>
        </label>)}
      </div>
      <div className="siteFormActions"><button type="button" className="primaryBtn" disabled={assignmentSaving} onClick={() => void saveHistoryAssignments()}><Save size={16}/>{assignmentSaving ? "Saving..." : "Save employee assignments"}</button><button type="button" className="secondaryBtn" onClick={() => { setAssigningHistory(null); setAssignmentEmployeeIds([]); }}>Cancel</button></div>
    </div>}

    <div className="siteListHeader"><div><h3>{isAdmin ? "Maintenance activity register" : "My submitted work updates"}</h3><p>{filteredRecords.length} employee work records · team members are listed individually under each vehicle job</p></div><span className="siteCount">{filteredRecords.length} Records</span></div>
    {loading ? <div className="siteEmpty">Loading employee maintenance updates...</div> : filteredRecords.length === 0 ? <div className="siteEmpty">No employee maintenance updates found.</div> :
      <div className="siteTableWrap employeeMaintenancePrintTable" style={{ overflowX: "auto" }}><table className="siteTable" style={{ minWidth: 1050, width: "100%" }}>
        <thead><tr><th>Date</th><th>Employee</th><th>PTC ID</th><th>Vehicle / Equipment</th><th>Site</th><th>Work Description</th><th>Start</th><th>End</th><th>Duration</th>{isAdmin && <><th>Supervisor</th><th className="employeeMaintenanceNoPrint">Actions</th></>}</tr></thead>
        <tbody>{filteredRecords.map(row => <tr key={row.id}>
          <td>{displayDate(row.maintenance_date)}</td><td><b>{row.employee_name}</b>{row.employee_code && <small style={{ display: "block" }}>{row.employee_code}</small>}</td>
          <td>{row.ptc_id || "—"}</td><td>{row.vehicle_name || "—"}</td><td>{siteLabel(row.site_id)}</td>
          <td style={{ whiteSpace: "normal", minWidth: 220 }}>{row.work_description}</td><td>{String(row.start_time || "").slice(0,5) || "—"}</td><td>{String(row.end_time || "").slice(0,5) || "—"}</td><td><b>{durationLabel(row.duration_minutes)}</b></td>
          {isAdmin && <><td>{supervisors[row.supervisor_user_id] || row.supervisor_name || "—"}</td><td className="employeeMaintenanceNoPrint"><div className="siteActions"><button type="button" className="iconAction" onClick={() => startEdit(row)}><Pencil size={14}/> Edit</button><button type="button" className="iconAction deactivate" onClick={() => void deleteRecord(row)}><Trash2 size={14}/> Delete</button></div></td></>}
        </tr>)}</tbody>
      </table></div>}
    {!isAdmin && <p className="siteFootnote">Your Supervisor ID is automatically attached to each submission. Admin can review, edit and delete submitted records.</p>}
    <style jsx global>{`

      .employeeMaintenanceStats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; margin:0 0 18px; }
      .employeeMaintenanceStat { background:linear-gradient(145deg,#fff 0%,#f8fafc 100%); border:1px solid #e2e8f0; border-radius:14px; padding:15px 17px; box-shadow:0 4px 14px rgba(15,23,42,.045); min-width:0; }
      .employeeMaintenanceStat span { display:block; color:#64748b; font-size:10px; font-weight:800; letter-spacing:.075em; line-height:1.4; }
      .employeeMaintenanceStat strong { display:block; color:#0f2747; font-size:26px; font-weight:800; line-height:1.25; margin:7px 0 3px; font-variant-numeric:tabular-nums; }
      .employeeMaintenanceStat small { display:block; color:#64748b; font-size:11px; line-height:1.4; }
      .employeeMaintenancePrint .siteIntro h1 { letter-spacing:-.025em; }
      .employeeMaintenancePrint .siteFormCard { border:1px solid #e2e8f0; border-radius:15px; box-shadow:0 5px 18px rgba(15,23,42,.04); }
      .employeeMaintenancePrint .siteTable { border-collapse:separate; border-spacing:0; }
      .employeeMaintenancePrint .siteTable thead th { background:#f1f5f9; color:#334155; font-size:11px; font-weight:800; letter-spacing:.035em; text-transform:uppercase; }
      .employeeMaintenancePrint .siteTable tbody tr:hover { background:#f8fafc; }
      .sidebar .employeeMaintenanceNavItem { border:1px solid transparent; }
      .sidebar .employeeMaintenanceNavItem.active { background:linear-gradient(90deg,rgba(37,99,235,.13),rgba(37,99,235,.045)); border-color:rgba(59,130,246,.2); color:#1d4ed8; font-weight:750; }
      @media (max-width: 900px) { .employeeMaintenanceStats { grid-template-columns:repeat(2,minmax(0,1fr)); } }
      @media (max-width: 480px) { .employeeMaintenanceStats { gap:8px; } .employeeMaintenanceStat { padding:12px; } .employeeMaintenanceStat strong { font-size:22px; } }
      @media print {
        @page { size: A4 landscape; margin: 10mm; }
        body * { visibility: hidden !important; }
        .employeeMaintenancePrint, .employeeMaintenancePrint * { visibility: visible !important; }
        .employeeMaintenancePrint { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; padding: 0 !important; margin: 0 !important; }
        .employeeMaintenanceNoPrint, .employeeMaintenancePrint .siteActions { display: none !important; }
        .employeeMaintenanceStats { grid-template-columns:repeat(4,minmax(0,1fr)) !important; gap:6px !important; margin-bottom:8px !important; }
        .employeeMaintenanceStat { padding:7px !important; box-shadow:none !important; border-radius:4px !important; }
        .employeeMaintenanceStat strong { font-size:15pt !important; margin:3px 0 !important; }
        .employeeMaintenanceStat span, .employeeMaintenanceStat small { font-size:7pt !important; }
        .employeeMaintenancePrint .siteIntro { margin-bottom: 12px !important; }
        .employeeMaintenancePrint .siteIntro h1 { font-size: 18pt !important; }
        .employeeMaintenancePrint .siteIntro p { font-size: 9pt !important; }
        .employeeMaintenancePrint .siteFormCard { box-shadow: none !important; break-inside: avoid; padding: 8px !important; margin-bottom: 8px !important; }
        .employeeMaintenancePrint .siteListHeader { margin: 8px 0 !important; }
        .employeeMaintenancePrint .siteTableWrap { overflow: visible !important; }
        .employeeMaintenancePrint table { min-width: 0 !important; width: 100% !important; border-collapse: collapse !important; font-size: 7.5pt !important; }
        .employeeMaintenancePrint th, .employeeMaintenancePrint td { padding: 4px 5px !important; border: 1px solid #999 !important; color: #111 !important; }
        .employeeMaintenancePrint tr { break-inside: avoid; }
      }
    `}</style>
  </section>;
}
