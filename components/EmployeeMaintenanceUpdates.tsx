"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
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
type DailyHistoryRow = { id:string; maintenance_date:string|null; ptc_id:string|null; vehicle_number:string|null; vehicle_type:string|null; site_id:string|null; work_description:string|null; work_spare_parts:string; mechanic_name:string|null; source_file:string|null; work_details?: any[] | null };
type EmployeeWorkLine = { work: string; parts: string; quantity: string; unit: string; reference: string; remarks: string };
const blankWorkLine = (): EmployeeWorkLine => ({ work: "", parts: "", quantity: "", unit: "", reference: "", remarks: "" });
// Lightweight deterministic extraction: keep the original supervisor message and derive
// part/quantity suggestions from common garage wording. Unclear quantities stay blank.
function extractWorkParts(message: string) {
  const chunks = message
    .replace(/\\r/g, "")
    .replace(/\\s+(?=[A-Za-z])/g, (space, offset, whole) => space)
    .split(/\\n|[,;]|(?<=\\bnew)\\s+(?=[A-Za-z])|(?<=\\bpcs?)\\s+(?=[A-Za-z])|(?<=\\bpieces?)\\s+(?=[A-Za-z])|(?<=\\blitres?)\\s+(?=[A-Za-z])|(?<=\\bliters?)\\s+(?=[A-Za-z])|(?<=\\bchanged)\\s+(?=[A-Za-z])|(?<=\\bone)\\s+(?=[A-Za-z])/i)
    .map(x => x.replace(/^\\s*\\d+\\s*[.)-]?\\s*/, "").trim())
    .filter(Boolean);
  const parts: string[] = [];
  const quantities: string[] = [];
  for (const chunk of chunks) {
    const match = chunk.match(/^(.*?)(?:\\s+(?:filled|top[- ]?up|qty)?\\s*)(\\d+(?:\\.\\d+)?)\\s*(pcs?|pieces?|sets?|litres?|liters?|ltr|l|kg|kgs?|meters?|metres?|nos?)\\b/i);
    if (match) {
      const name = match[1].replace(/\\b(filled|top[- ]?up|used|with)\\b/gi, "").trim();
      if (name) parts.push(name);
      const rawUnit = match[3].toLowerCase();
      const unit = /^(pc|pcs|piece|pieces|no|nos)$/.test(rawUnit) ? "Pcs" : /^(l|ltr|litre|litres|liter|liters)$/.test(rawUnit) ? "Litre" : /^(set|sets)$/.test(rawUnit) ? "Set" : rawUnit.toUpperCase();
      quantities.push(match[2] + " " + unit);
      const remainder = chunk.slice(match[0].length).replace(/^\\s*(new|old|changed|fitted)\\b/i, "").trim();
      if (remainder) parts.push(remainder);
    } else {
      parts.push(chunk.replace(/\\b(work done|work details)\\b:?/gi, "").trim());
    }
  }
  return { parts: [...new Set(parts.filter(Boolean))].join("; "), quantity: quantities.join("; ") };
}
type FormState = {
  maintenance_date: string; employee_ids: string[]; ptc_id: string; vehicle_name: string;
  site_id: string; employee_work: Record<string, EmployeeWorkLine>; start_time: string; end_time: string;
};
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
const emptyForm = (site_id = ""): FormState => ({
  maintenance_date: today(), employee_ids: [], ptc_id: "", vehicle_name: "",
  site_id, employee_work: {}, start_time: "", end_time: ""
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
const timeToMinutes = (value: string | null | undefined) => {
  if (!value) return null;
  const match = String(value).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
};
const nonOverlappingWorkMinutes = (rows: RecordRow[]) => {
  const intervals = rows.map(row => {
    const start = timeToMinutes(row.start_time), end = timeToMinutes(row.end_time);
    if (start === null || end === null) return null;
    return { start, end: end >= start ? end : end + 1440 };
  }).filter((item): item is { start: number; end: number } => !!item && item.end > item.start).sort((a,b) => a.start - b.start);
  let total = 0, current: { start: number; end: number } | null = null;
  for (const interval of intervals) {
    if (!current) current = { ...interval };
    else if (interval.start <= current.end) current.end = Math.max(current.end, interval.end);
    else { total += current.end - current.start; current = { ...interval }; }
  }
  if (current) total += current.end - current.start;
  return total;
};
const displayDate = (value: string) => { if (!value) return "—"; const [y,m,d] = value.split("-"); return `${d}-${m}-${y.slice(-2)}`; };
const csvCell = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';

export default function EmployeeMaintenanceUpdates({ profile, sites: suppliedSites = [] }: { profile: Profile; sites?: Site[] }) {
  const isAdmin = profile.role === "admin";
  const [sites, setSites] = useState<Site[]>(suppliedSites);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [dailyHistory, setDailyHistory] = useState<DailyHistoryRow[]>([]);
  const [supervisors, setSupervisors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm(profile.site_id || ""));
  const [reportView, setReportView] = useState<"vehicle" | "employee">("vehicle");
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
      supabase.from("maintenance_history").select("id,maintenance_date,ptc_id,vehicle_number,vehicle_type,site_id,work_description,work_spare_parts,mechanic_name,source_file,work_details").eq("source_file", "PTC Garage App - Employee Maintenance Sync").order("maintenance_date", { ascending: false }).limit(1000)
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
  ).sort((a, b) => b.maintenance_date.localeCompare(a.maintenance_date) || (a.ptc_id || "").localeCompare(b.ptc_id || "") || (a.maintenance_history_id || a.id).localeCompare(b.maintenance_history_id || b.id) || a.employee_name.localeCompare(b.employee_name)), [records, filterSite, filterEmployee, filterSupervisor, fromDate, toDate]);
  const groupedRecords = useMemo(() => {
    const groups = new Map<string, RecordRow[]>();
    for (const row of filteredRecords) {
      const key = row.maintenance_history_id || row.id;
      const group = groups.get(key) || [];
      group.push(row);
      groups.set(key, group);
    }
    return [...groups.entries()].map(([key, rows]) => ({
      key,
      rows: [...rows].sort((a, b) => a.employee_name.localeCompare(b.employee_name))
    }));
  }, [filteredRecords]);
  const employeeDailyGroups = useMemo(() => {
    const groups = new Map<string, RecordRow[]>();
    for (const row of filteredRecords) {
      const key = (row.employee_id || row.employee_name) + "|" + row.maintenance_date;
      const group = groups.get(key) || [];
      group.push(row);
      groups.set(key, group);
    }
    return [...groups.entries()].map(([key, rows]) => {
      const workedMinutes = nonOverlappingWorkMinutes(rows);
      const first = rows[0];
      return {
        key, rows: [...rows].sort((a,b) => (a.ptc_id || "").localeCompare(b.ptc_id || "")),
        employeeName: first.employee_name,
        designation: employees.find(emp => emp.id === first.employee_id)?.designation || "—",
        date: first.maintenance_date,
        vehicles: [...new Set(rows.map(row => (row.ptc_id || "").trim()).filter(Boolean))],
        workedMinutes,
        notWorkedMinutes: Math.max(0, 600 - workedMinutes),
        overtimeMinutes: Math.max(0, workedMinutes - 600),
        missingTiming: rows.filter(row => timeToMinutes(row.start_time) === null || timeToMinutes(row.end_time) === null).length
      };
    }).sort((a,b) => b.date.localeCompare(a.date) || a.employeeName.localeCompare(b.employeeName));
  }, [filteredRecords, employees]);
  const selectedEmployees = employees.filter(e => form.employee_ids.includes(e.id));
  const duration = durationMinutes(form.start_time, form.end_time);
  const reportStats = useMemo(() => ({
    records: filteredRecords.length,
    vehicles: new Set(filteredRecords.map(r => (r.ptc_id || "").trim()).filter(Boolean)).size,
    employees: new Set(filteredRecords.map(r => r.employee_id || r.employee_name)).size,
    totalMinutes: [...new Map(filteredRecords.map(r => [r.maintenance_history_id || r.id, Number(r.duration_minutes || 0)])).values()].reduce((sum, mins) => sum + mins, 0)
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
      employee_work: row.employee_id ? { [row.employee_id]: (() => { const detail = (dailyHistory.find(h => h.id === row.maintenance_history_id)?.work_details || []).find((d:any) => d.name === row.employee_name); return { ...blankWorkLine(), work: row.work_description || "", parts: detail?.parts_used || detail?.part_name || "", quantity: String(detail?.quantity ?? ""), unit: detail?.unit || "Pcs", reference: detail?.reference_number || "", remarks: detail?.remarks || "" }; })() } : {}, start_time: (row.start_time || "").slice(0, 5),
      end_time: (row.end_time || "").slice(0, 5)
    });
    setError(""); setMessage(""); setFormOpen(true);
  }
  function printReport() { window.print(); }

  function exportReport() {
    const headings = ["Date", "Site", "PTC ID", "Vehicle / Equipment", "Employee", "Designation", "Employee Code", "Work Description", "Spare Parts / Details", "Quantity", "Unit", "Reference Number", "Work Remarks", "Start Time", "End Time", "Duration", "Supervisor"];
    const exportedDurationKeys = new Set<string>();
    const rows = filteredRecords.map(r => {
      const durationKey = r.maintenance_history_id || r.id;
      const showDuration = !exportedDurationKeys.has(durationKey);
      exportedDurationKeys.add(durationKey);
      return [
        displayDate(r.maintenance_date), siteLabel(r.site_id), r.ptc_id, r.vehicle_name, r.employee_name,
        employees.find(emp => emp.id === r.employee_id)?.designation || "", r.employee_code, r.work_description,
        (() => { const d = (dailyHistory.find(h => h.id === r.maintenance_history_id)?.work_details || []).find((x:any) => x.name === r.employee_name); return d?.parts_used || d?.part_name || ""; })(),
        (() => { const d = (dailyHistory.find(h => h.id === r.maintenance_history_id)?.work_details || []).find((x:any) => x.name === r.employee_name); return d?.quantity || ""; })(),
        (() => { const d = (dailyHistory.find(h => h.id === r.maintenance_history_id)?.work_details || []).find((x:any) => x.name === r.employee_name); return d?.unit || ""; })(),
        (() => { const d = (dailyHistory.find(h => h.id === r.maintenance_history_id)?.work_details || []).find((x:any) => x.name === r.employee_name); return d?.reference_number || ""; })(),
        (() => { const d = (dailyHistory.find(h => h.id === r.maintenance_history_id)?.work_details || []).find((x:any) => x.name === r.employee_name); return d?.remarks || ""; })(),
        String(r.start_time || "").slice(0, 5), String(r.end_time || "").slice(0, 5), showDuration ? durationLabel(r.duration_minutes) : "",
        supervisors[r.supervisor_user_id] || r.supervisor_name || ""
      ];
    });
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
    if (!form.employee_ids.length || selectedEmployees.length !== form.employee_ids.length || !form.maintenance_date || !form.ptc_id.trim() || selectedEmployees.some(emp => !form.employee_work[emp.id]?.work?.trim()) || !form.start_time || !form.end_time || duration === null) {
      setError("Please select employees and enter each employee’s Work Description, along with Date, PTC ID, Start Time and End Time."); return;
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
      start_time: form.start_time,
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
            work_description: records.filter(row => row.maintenance_history_id === current.maintenance_history_id).map(row => row.id === editingId ? form.employee_work[employee.id]?.work?.trim() : row.work_description).filter(Boolean).join(" | "),
            work_spare_parts: records.filter(row => row.maintenance_history_id === current.maintenance_history_id).map(row => row.id === editingId ? form.employee_work[employee.id]?.work?.trim() : row.work_description).filter(Boolean).join(" | "),
            work_details: records.filter(row => row.maintenance_history_id === current.maintenance_history_id).map(row => { const oldDetail = (dailyHistory.find(h => h.id === current.maintenance_history_id)?.work_details || []).find((d:any) => d.name === row.employee_name); const line = row.id === editingId ? form.employee_work[employee.id] : { ...blankWorkLine(), parts: oldDetail?.parts_used || oldDetail?.part_name || "", quantity: String(oldDetail?.quantity ?? ""), unit: oldDetail?.unit || "", reference: oldDetail?.reference_number || "", remarks: oldDetail?.remarks || "" }; return ({ name: row.employee_name, work_done: row.id === editingId ? line.work.trim() : row.work_description, parts_used: line.parts || "", unit: line.unit || "", quantity: line.quantity || "", reference_number: line.reference || "", remarks: line.remarks || "", start_time: common.start_time, end_time: common.end_time, duration_minutes: common.duration_minutes }); }),
            mechanic_name: linkedNames.join(", ")
          }).eq("id", current.maintenance_history_id);
          if (historyError) throw historyError;
          const { error: siblingsError } = await supabase.from("employee_maintenance_updates")
            .update({ ...common, updated_at: new Date().toISOString() })
            .eq("maintenance_history_id", current.maintenance_history_id);
          if (siblingsError) throw siblingsError;
        }
        const { error: updateError } = await supabase.from("employee_maintenance_updates").update({
          ...common, work_description: form.employee_work[employee.id].work.trim(), employee_id: employee.id, employee_name: employee.full_name,
          employee_code: employee.employee_code, updated_at: new Date().toISOString()
        }).eq("id", editingId);
        if (updateError) throw updateError;
        setMessage("Employee maintenance record updated and linked history synchronized.");
      } else {
        const names = selectedEmployees.map(emp => emp.full_name);
        const workDetails = selectedEmployees.map(emp => { const line = form.employee_work[emp.id]; return { name: emp.full_name, work_done: line.work.trim(), parts_used: line.parts.trim(), unit: line.unit.trim(), quantity: line.quantity.trim(), reference_number: line.reference.trim(), remarks: line.remarks.trim(), start_time: common.start_time, end_time: common.end_time, duration_minutes: common.duration_minutes }; });
        const historyId = crypto.randomUUID();
        const { error: historyError } = await supabase.from("maintenance_history").insert({
          id: historyId, maintenance_date: common.maintenance_date, ptc_id: common.ptc_id,
          vehicle_number: common.vehicle_name, vehicle_type: common.vehicle_name,
          site_id: siteId, source_site: siteLabel(siteId),
          work_description: selectedEmployees.map(emp => form.employee_work[emp.id].work.trim()).filter(Boolean).join(" | "),
          work_spare_parts: selectedEmployees.map(emp => form.employee_work[emp.id].work.trim()).filter(Boolean).join(" | "),
          mechanic_name: names.join(", "), work_type: "Maintenance",
          work_details: workDetails,
          source_sheet: "Daily Maintenance", source_file: "PTC Garage App - Employee Maintenance Sync",
          created_by: profile.user_id
        });
        if (historyError) throw historyError;
        const { error: insertError } = await supabase.from("employee_maintenance_updates").insert(selectedEmployees.map(emp => ({
          ...common, work_description: form.employee_work[emp.id].work.trim(), employee_id: emp.id, employee_name: emp.full_name, employee_code: emp.employee_code,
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
        <p>{isAdmin ? "Review team activity across sites, analyse working hours and export filtered maintenance reports." : "Record each team member’s individual work on a vehicle. Vehicle timings and total duration are shared."}</p>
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
      <div className="siteFormTitle"><div className="siteIcon"><Users size={20}/></div><div><h3>{editingId ? "Edit employee work record" : "Record vehicle work team"}</h3><p>{isAdmin ? "Review and correct the employee, work details and recorded timings." : "Enter a separate work description for each employee. Vehicle start/end times and duration are shared by the whole team."}</p></div></div>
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
        {selectedEmployees.map(emp => {
          const line = form.employee_work[emp.id] || blankWorkLine();
          const detected = extractWorkParts(line.work);
          return <div key={emp.id} className="employeeWorkLine" style={{ gridColumn: "1 / -1", border:"1px solid #dbe3ec", borderRadius:10, padding:12, background:"#f8fafc" }}>
            <b style={{display:"block",marginBottom:8,color:"#1e3a5f"}}>{emp.full_name} — {emp.designation || "Designation not set"}</b>
            <label style={{display:"block"}}>Work Message<textarea value={line.work} onChange={e => { const work = e.target.value; const parsed = extractWorkParts(work); setForm(v => ({ ...v, employee_work: { ...v.employee_work, [emp.id]: { ...blankWorkLine(), ...v.employee_work[emp.id], work, parts: parsed.parts, quantity: parsed.quantity, unit: "" } } })); }} rows={4} placeholder="Paste the complete WhatsApp work message here..." required/></label>
            <div style={{marginTop:9,padding:"10px 12px",borderRadius:8,background:"#eef6ff",border:"1px solid #cfe3ff"}}>
              <b style={{fontSize:12,color:"#1e40af"}}>Automatic parts & quantity check</b>
              <div style={{fontSize:12,color:"#334155",marginTop:5}}><b>Detected parts:</b> {detected.parts || "No parts detected yet"}</div>
              <div style={{fontSize:12,color:"#334155",marginTop:3}}><b>Detected quantity:</b> {detected.quantity || "Quantity not clear — will remain unverified"}</div>
              <div style={{fontSize:11,color:"#64748b",marginTop:5}}>Original message will also be saved. Please check the detected details before saving.</div>
            </div>
          </div>;
        })}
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

    <div className="siteListHeader">
      <div><h3>{isAdmin ? "Maintenance history view" : "My submitted work updates"}</h3><p>{reportView === "vehicle" ? "Vehicle-wise history with one separate row for each employee’s work." : "Employee-wise daily hours. Duty is fixed at 10 hours; missing timings are not counted as worked time."}</p></div>
      {isAdmin && <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className={reportView === "vehicle" ? "primaryBtn" : "secondaryBtn"} onClick={() => setReportView("vehicle")}>Vehicle-wise</button>
        <button type="button" className={reportView === "employee" ? "primaryBtn" : "secondaryBtn"} onClick={() => setReportView("employee")}>Employee-wise hours</button>
        <span className="siteCount">{reportView === "vehicle" ? groupedRecords.length + " Jobs" : employeeDailyGroups.length + " Employee-days"}</span>
      </div>}
    </div>
    {loading ? <div className="siteEmpty">Loading employee maintenance updates...</div> : filteredRecords.length === 0 ? <div className="siteEmpty">No employee maintenance updates found.</div> :
      reportView === "employee" ? (
        <div className="maintenanceExcelWrap employeeMaintenancePrintTable" style={{ width: "100%", overflowX: "auto", border: "1px solid #dbe3ec", borderRadius: 12, background: "#fff" }}>
          <table style={{ width: "100%", minWidth: 1250, borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
            <thead><tr>{["Date","Employee","Designation","Vehicles Worked","Work Details","Total Duty","Total Work","Not Worked","Overtime","Missing Timing"].map(label => <th key={label} style={{ position:"sticky",top:0,zIndex:1,background:"#eef2f7",color:"#26384b",fontWeight:750,padding:"12px 14px",borderBottom:"2px solid #cbd5e1",whiteSpace:"nowrap" }}>{label}</th>)}</tr></thead>
            <tbody>{employeeDailyGroups.map(day => <Fragment key={day.key}>
              <tr style={{ background:"#f3f7fb" }}>
                <td style={{padding:"11px 14px",whiteSpace:"nowrap",fontWeight:700}}>{displayDate(day.date)}</td>
                <td style={{padding:"11px 14px",fontWeight:800}}>{day.employeeName}</td>
                <td style={{padding:"11px 14px"}}>{day.designation}</td>
                <td style={{padding:"11px 14px"}}>{day.vehicles.length ? day.vehicles.join(", ") : "—"}</td>
                <td style={{padding:"11px 14px",minWidth:260,whiteSpace:"normal"}}>{day.rows.map(item => <div key={item.id} style={{marginBottom:5}}><b>{item.ptc_id || "Vehicle"}:</b> {item.work_description}</div>)}</td>
                <td style={{padding:"11px 14px",fontWeight:700}}>10h</td>
                <td style={{padding:"11px 14px",fontWeight:800,color:"#166534"}}>{durationLabel(day.workedMinutes)}</td>
                <td style={{padding:"11px 14px",fontWeight:800,color:"#b45309"}}>{durationLabel(day.notWorkedMinutes)}</td>
                <td style={{padding:"11px 14px"}}>{day.overtimeMinutes ? durationLabel(day.overtimeMinutes) : "—"}</td>
                <td style={{padding:"11px 14px"}}>{day.missingTiming ? day.missingTiming + " record(s)" : "None"}</td>
              </tr>
            </Fragment>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="maintenanceExcelWrap employeeMaintenancePrintTable" style={{ width: "100%", overflowX: "auto", border: "1px solid #dbe3ec", borderRadius: 12, background: "#fff" }}>
          <table style={{ width: "100%", minWidth: 1450, borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
            <thead><tr>{["Date", "PTC ID", "Vehicle / Equipment", "Site", "Work description", "Spare parts / details", "Qty", "Mechanic", "Work Start", "Work End", "Work Hours", "Cost", "Source", "Status"].map(label => <th key={label} style={{ position: "sticky", top: 0, zIndex: 1, background: "#eef2f7", color: "#26384b", fontWeight: 750, padding: "12px 14px", borderBottom: "2px solid #cbd5e1", whiteSpace: "nowrap" }}>{label}</th>)}{isAdmin && <th className="employeeMaintenanceNoPrint" style={{ position: "sticky", top: 0, zIndex: 1, background: "#eef2f7", color: "#26384b", fontWeight: 750, padding: "12px 14px", borderBottom: "2px solid #cbd5e1" }}>Actions</th>}</tr></thead>
            <tbody>{(() => {
              let previousDate = "";
              return groupedRecords.map(group => {
                const first = group.rows[0];
                const currentDate = first.maintenance_date || "";
                const showDate = currentDate !== previousDate;
                previousDate = currentDate;
                const vehicle = first.vehicle_name || "—";
                const site = siteLabel(first.site_id);
                const time = (value: string | null) => String(value || "").slice(0, 5) || "—";
                return <Fragment key={group.key}>
                  {showDate && <tr style={{background:"#e8eef6"}}><td colSpan={isAdmin ? 15 : 14} style={{padding:"10px 14px",fontWeight:800,color:"#1e3a5f",borderBottom:"1px solid #cbd5e1"}}>{currentDate ? displayDate(currentDate) : "Date not recorded"}</td></tr>}
                  <tr style={{background:"#f3f7fb"}}><td colSpan={isAdmin ? 15 : 14} style={{padding:"9px 14px",fontWeight:750,color:"#28435e",borderBottom:"1px solid #dbe3ec"}}>{first.ptc_id || "Vehicle"} · {vehicle} · {site} <span style={{fontWeight:500,color:"#64748b"}}>· {group.rows.length} work {group.rows.length===1?"entry":"entries"}</span></td></tr>
                  {group.rows.map((member,index) => <tr key={member.id} style={{borderBottom:"1px solid #e5eaf0",verticalAlign:"top"}}>
                    <td style={{padding:"11px 14px",whiteSpace:"nowrap"}}>{currentDate ? displayDate(currentDate) : "—"}</td>
                    <td style={{padding:"11px 14px",fontWeight:700,whiteSpace:"nowrap"}}>{first.ptc_id || "—"}</td>
                    <td style={{padding:"11px 14px",whiteSpace:"nowrap"}}>{vehicle}</td>
                    <td style={{padding:"11px 14px",whiteSpace:"nowrap"}}>{site}</td>
                    <td style={{padding:"11px 14px",minWidth:220,whiteSpace:"normal"}}>{member.work_description}</td>
                    {(() => { const detail = (dailyHistory.find(h => h.id === member.maintenance_history_id)?.work_details || []).find((d:any) => d.name === member.employee_name); return <><td style={{padding:"11px 14px",minWidth:180,whiteSpace:"normal"}}>{detail?.parts_used || detail?.part_name || "—"}</td><td style={{padding:"11px 14px",whiteSpace:"nowrap"}}>{detail?.quantity ? [detail.quantity, detail.unit].filter(Boolean).join(" ") : "—"}</td></>; })()}
                    <td style={{padding:"11px 14px",minWidth:150,whiteSpace:"normal"}}>{member.employee_name}</td>
                    <td style={{padding:"11px 14px",whiteSpace:"nowrap"}}>{index===0 ? time(first.start_time) : "—"}</td>
                    <td style={{padding:"11px 14px",whiteSpace:"nowrap"}}>{index===0 ? time(first.end_time) : "—"}</td>
                    <td style={{padding:"11px 14px",whiteSpace:"nowrap",fontWeight:700}}>{index===0 ? durationLabel(first.duration_minutes) : "—"}</td>
                    <td style={{padding:"11px 14px",whiteSpace:"nowrap"}}>—</td><td style={{padding:"11px 14px",whiteSpace:"nowrap"}}>Daily Maintenance</td>
                    <td style={{padding:"11px 14px",whiteSpace:"nowrap"}}>{first.end_time ? "Completed" : "In Progress"}</td>
                    {isAdmin && <td className="employeeMaintenanceNoPrint" style={{padding:"9px 10px",minWidth:190}}><div className="siteActions"><button type="button" className="iconAction" title={"Edit "+member.employee_name} onClick={()=>startEdit(member)}><Pencil size={14}/> Edit</button><button type="button" className="iconAction deactivate" title={"Delete "+member.employee_name} onClick={()=>void deleteRecord(member)}><Trash2 size={14}/> Delete</button></div></td>}
                  </tr>)}
                </Fragment>;
              });
            })()}</tbody>
          </table>
        </div>
      )}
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
      .employeeMaintenancePrint .siteTable tbody tr:hover { filter:brightness(.985); }
      .employeeMaintenancePrint .siteTable tbody tr.employeeVehicleGroupRow td { border-top:0; border-bottom:1px solid rgba(100,116,139,.16); }
      .employeeMaintenancePrint .siteTable tbody tr.employeeVehicleGroupRow:first-child td { border-top:1px solid rgba(100,116,139,.16); }
      .employeeMaintenancePrint .siteTable tbody tr.employeeVehicleGroupRow td:first-child { font-weight:750; }
      .employeeMaintenancePrint .siteTable tbody tr.employeeVehicleGroupRow td:nth-child(2) b { color:#0f2747; }
      .employeeMaintenancePrint .siteTable tbody tr.employeeVehicleGroupRow td:nth-child(8),
      .employeeMaintenancePrint .siteTable tbody tr.employeeVehicleGroupRow td:nth-child(9) { font-weight:750; color:#1e3a8a; }
      @media print {
        .employeeMaintenancePrint .siteTable tbody tr.employeeVehicleGroupRow { print-color-adjust:exact; -webkit-print-color-adjust:exact; }
      }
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