"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Plus, Pencil, Trash2, RefreshCw, Save, X } from "lucide-react";

type Profile = { user_id: string; full_name: string; username?: string | null; role: string; site_id: string | null };
type Site = { id: string; name: string; code?: string; is_active?: boolean };
type Employee = { id: string; employee_code: string | null; full_name: string; designation: string | null; site_id: string | null; employment_status: string };
type RecordRow = {
  id: string; maintenance_date: string; employee_id: string | null; employee_name: string;
  employee_code: string | null; ptc_id: string | null; vehicle_name: string | null;
  site_id: string; work_description: string; start_time: string; end_time: string;
  duration_minutes: number; supervisor_user_id: string; supervisor_name: string;
  created_at: string;
};
type FormState = {
  maintenance_date: string; employee_id: string; ptc_id: string; vehicle_name: string;
  site_id: string; work_description: string; start_time: string; end_time: string;
};
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
const emptyForm = (site_id = ""): FormState => ({
  maintenance_date: today(), employee_id: "", ptc_id: "", vehicle_name: "",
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

export default function EmployeeMaintenanceUpdates({ profile, sites: suppliedSites = [] }: { profile: Profile; sites?: Site[] }) {
  const isAdmin = profile.role === "admin";
  const [sites, setSites] = useState<Site[]>(suppliedSites);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<RecordRow[]>([]);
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
    const [employeeResult, recordResult, siteResult] = await Promise.all([
      employeeQuery,
      supabase.from("employee_maintenance_updates").select("*").order("maintenance_date", { ascending: false }).order("created_at", { ascending: false }).limit(5000),
      suppliedSites.length ? Promise.resolve({ data: suppliedSites, error: null }) : supabase.from("sites").select("id,name,code,is_active").order("name")
    ]);
    if (employeeResult.error) setError("Could not load employees: " + employeeResult.error.message);
    else setEmployees((employeeResult.data || []) as Employee[]);
    if (recordResult.error) setError("Could not load employee maintenance updates: " + recordResult.error.message);
    else setRecords((recordResult.data || []) as RecordRow[]);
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
  const filteredRecords = useMemo(() => records.filter(r => {
    return (filterSite === "all" || r.site_id === filterSite)
      && (filterEmployee === "all" || r.employee_id === filterEmployee)
      && (filterSupervisor === "all" || r.supervisor_user_id === filterSupervisor)
      && (!fromDate || r.maintenance_date >= fromDate)
      && (!toDate || r.maintenance_date <= toDate);
  }).sort((a, b) => a.employee_name.localeCompare(b.employee_name) || b.maintenance_date.localeCompare(a.maintenance_date)), [records, filterSite, filterEmployee, filterSupervisor, fromDate, toDate]);
  const selectedEmployee = employees.find(e => e.id === form.employee_id);
  const duration = durationMinutes(form.start_time, form.end_time);

  function startAdd() {
    setEditingId("");
    setForm(emptyForm(profile.site_id || (isAdmin ? "" : "")));
    setError(""); setMessage(""); setFormOpen(true);
  }
  function startEdit(row: RecordRow) {
    if (!isAdmin) return;
    setEditingId(row.id);
    setForm({
      maintenance_date: row.maintenance_date || "", employee_id: row.employee_id || "",
      ptc_id: row.ptc_id || "", vehicle_name: row.vehicle_name || "", site_id: row.site_id,
      work_description: row.work_description || "", start_time: (row.start_time || "").slice(0, 5),
      end_time: (row.end_time || "").slice(0, 5)
    });
    setError(""); setMessage(""); setFormOpen(true);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || saving) return;
    if (!isAdmin && (!profile.site_id || form.site_id !== profile.site_id)) {
      setError("Your account can only submit updates for its assigned site."); return;
    }
    if (!form.employee_id || !selectedEmployee || !form.maintenance_date || !form.ptc_id.trim() || !form.work_description.trim() || !form.start_time || !form.end_time || duration === null) {
      setError("Please complete Employee, Date, PTC ID, Work Description, Start Time and End Time."); return;
    }
    if (isAdmin && !form.site_id) { setError("Please select a site."); return; }
    setSaving(true); setError(""); setMessage("");
    const siteId = isAdmin ? form.site_id : profile.site_id!;
    const payload = {
      maintenance_date: form.maintenance_date, employee_id: selectedEmployee.id,
      employee_name: selectedEmployee.full_name, employee_code: selectedEmployee.employee_code,
      ptc_id: form.ptc_id.trim(), vehicle_name: form.vehicle_name.trim() || null,
      site_id: siteId, work_description: form.work_description.trim(),
      start_time: form.start_time, end_time: form.end_time, duration_minutes: duration,
      ...(editingId ? {} : { supervisor_user_id: profile.user_id, supervisor_name: profile.full_name, created_by: profile.user_id })
    };
    const result = editingId && isAdmin
      ? await supabase.from("employee_maintenance_updates").update({ ...payload, updated_at: new Date().toISOString() }).eq("id", editingId)
      : await supabase.from("employee_maintenance_updates").insert(payload);
    if (result.error) setError("Could not save update: " + result.error.message);
    else {
      setMessage(editingId ? "Employee maintenance record updated." : "Employee maintenance update submitted.");
      setFormOpen(false); setEditingId(""); setForm(emptyForm(profile.site_id || ""));
      await loadAll();
    }
    setSaving(false);
  }
  async function deleteRecord(row: RecordRow) {
    if (!isAdmin || !supabase || !window.confirm("Permanently delete this employee maintenance record?")) return;
    setError(""); setMessage("");
    const { error: deleteError } = await supabase.from("employee_maintenance_updates").delete().eq("id", row.id);
    if (deleteError) setError("Could not delete record: " + deleteError.message);
    else { setMessage("Employee maintenance record deleted."); await loadAll(); }
  }

  return <section className="sitePage">
    <div className="siteIntro">
      <div><span className="eyebrow dark">{isAdmin ? "ADMIN RECORDS" : "SUPERVISOR UPDATE"}</span>
        <h1>{isAdmin ? "Employee Maintenance Records" : "Employee Maintenance Update"}</h1>
        <p>{isAdmin ? "Review all supervisor submissions. You can edit or delete any record." : "Submit daily employee work updates for your assigned site. Submitted records cannot be edited or deleted from Supervisor login."}</p>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="refreshBtn" onClick={() => void loadAll()}><RefreshCw size={16}/> Refresh</button>
        {!isAdmin && <button type="button" className="primaryBtn" onClick={startAdd}><Plus size={16}/> Add update</button>}
      </div>
    </div>

    {message && <div className="siteSuccess" style={{ marginBottom: 14 }}>{message}</div>}
    {error && <div className="siteError" style={{ marginBottom: 14 }}>{error}</div>}

    {formOpen && <form className="siteFormCard employeeMaintenanceForm" onSubmit={save}>
      <div className="siteFormTitle"><div className="siteIcon"><Plus size={20}/></div><div><h3>{editingId ? "Edit employee maintenance record" : "New employee maintenance update"}</h3><p>{isAdmin ? "Admin can correct any submitted record." : "This update will be linked to your Supervisor ID and assigned site."}</p></div></div>
      <div className="siteFields">
        <label>Date<input type="date" value={form.maintenance_date} onChange={e => setForm(v => ({ ...v, maintenance_date: e.target.value }))} required/></label>
        {isAdmin && <label>Site<select value={form.site_id} onChange={e => setForm(v => ({ ...v, site_id: e.target.value, employee_id: "" }))} required><option value="">Select site</option>{sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        <label>Employee<select value={form.employee_id} onChange={e => setForm(v => ({ ...v, employee_id: e.target.value }))} required><option value="">Select employee</option>{eligibleEmployees.map(emp => <option key={emp.id} value={emp.id}>{emp.employee_code ? emp.employee_code + " · " : ""}{emp.full_name}</option>)}</select></label>
        <label>PTC ID<input value={form.ptc_id} onChange={e => setForm(v => ({ ...v, ptc_id: e.target.value }))} placeholder="Enter PTC ID" required/></label>
        <label>Vehicle / Equipment<input value={form.vehicle_name} onChange={e => setForm(v => ({ ...v, vehicle_name: e.target.value }))} placeholder="Vehicle or equipment"/></label>
        <label>Start Time<input type="time" value={form.start_time} onChange={e => setForm(v => ({ ...v, start_time: e.target.value }))} required/></label>
        <label>End Time<input type="time" value={form.end_time} onChange={e => setForm(v => ({ ...v, end_time: e.target.value }))} required/></label>
        <label style={{ gridColumn: "1 / -1" }}>Work Description<textarea value={form.work_description} onChange={e => setForm(v => ({ ...v, work_description: e.target.value }))} rows={3} placeholder="Describe the work completed by this employee" required/></label>
        <div className="recordCardField"><small>Duration (automatic)</small><b>{durationLabel(duration)}</b></div>
      </div>
      <div className="siteFormActions"><button type="submit" className="primaryBtn" disabled={saving}><Save size={16}/>{saving ? "Saving..." : "Save update"}</button><button type="button" className="secondaryBtn" onClick={() => { setFormOpen(false); setEditingId(""); }}><X size={16}/> Cancel</button></div>
    </form>}

    {isAdmin && <div className="siteFormCard" style={{ marginBottom: 16 }}>
      <div className="employeeDirectoryFilters">
        <label>Site<select value={filterSite} onChange={e => setFilterSite(e.target.value)}><option value="all">All sites</option>{sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>Employee<select value={filterEmployee} onChange={e => setFilterEmployee(e.target.value)}><option value="all">All employees</option>{employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></label>
        <label>Supervisor<select value={filterSupervisor} onChange={e => setFilterSupervisor(e.target.value)}><option value="all">All supervisors</option>{Object.entries(supervisors).map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>From<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)}/></label>
        <label>To<input type="date" value={toDate} onChange={e => setToDate(e.target.value)}/></label>
      </div>
    </div>}

    <div className="siteListHeader"><div><h3>{isAdmin ? "Submitted employee work" : "Updates from your assigned site"}</h3><p>{filteredRecords.length} records · grouped by employee and date</p></div><span className="siteCount">{filteredRecords.length} Records</span></div>
    {loading ? <div className="siteEmpty">Loading employee maintenance updates...</div> : filteredRecords.length === 0 ? <div className="siteEmpty">No employee maintenance updates found.</div> :
      <div className="siteTableWrap" style={{ overflowX: "auto" }}><table className="siteTable" style={{ minWidth: 1050, width: "100%" }}>
        <thead><tr><th>Date</th><th>Employee</th><th>PTC ID</th><th>Vehicle / Equipment</th><th>Site</th><th>Work Description</th><th>Start</th><th>End</th><th>Duration</th>{isAdmin && <><th>Supervisor</th><th>Actions</th></>}</tr></thead>
        <tbody>{filteredRecords.map(row => <tr key={row.id}>
          <td>{displayDate(row.maintenance_date)}</td><td><b>{row.employee_name}</b>{row.employee_code && <small style={{ display: "block" }}>{row.employee_code}</small>}</td>
          <td>{row.ptc_id || "—"}</td><td>{row.vehicle_name || "—"}</td><td>{siteLabel(row.site_id)}</td>
          <td style={{ whiteSpace: "normal", minWidth: 220 }}>{row.work_description}</td><td>{String(row.start_time || "").slice(0,5) || "—"}</td><td>{String(row.end_time || "").slice(0,5) || "—"}</td><td><b>{durationLabel(row.duration_minutes)}</b></td>
          {isAdmin && <><td>{supervisors[row.supervisor_user_id] || row.supervisor_name || "—"}</td><td><div className="siteActions"><button type="button" className="iconAction" onClick={() => startEdit(row)}><Pencil size={14}/> Edit</button><button type="button" className="iconAction deactivate" onClick={() => void deleteRecord(row)}><Trash2 size={14}/> Delete</button></div></td></>}
        </tr>)}</tbody>
      </table></div>}
    {!isAdmin && <p className="siteFootnote">Your Supervisor ID is automatically attached to each submission. Admin can review, edit and delete submitted records.</p>}
  </section>;
}
