"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Download, RefreshCw, Clock3, CalendarCheck, Save, Trash2 } from "lucide-react";

type Profile = { user_id:string; role:"admin"|"supervisor"|"storekeeper"|"manager"; site_id:string|null; full_name:string };
type Site = { id:string; name:string };
type Employee = { id:string; employee_code:string; full_name:string; department:string|null; designation:string|null; site_id:string|null; employment_status:string };
type AttendanceRow = { id:string; employee_id:string; site_id:string; work_date:string; status:"Present"|"Absent"|"Off Duty"|"On Leave"; remarks:string|null; marked_by:string };
type OvertimeRow = { id:string; employee_id:string; site_id:string|null; overtime_date:string; hours:number; remarks:string|null; entered_by:string };
const STATUSES = ["Present","Absent","Off Duty","On Leave"] as const;
const today = () => { const d=new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-"); };

export default function AttendanceWorkspace({profile,sites}:{profile:Profile;sites:Site[]}) {
  const isAdmin=profile.role==="admin";
  const [employees,setEmployees]=useState<Employee[]>([]);
  const [attendance,setAttendance]=useState<AttendanceRow[]>([]);
  const [overtime,setOvertime]=useState<OvertimeRow[]>([]);
  const [date,setDate]=useState(today());
  const [siteFilter,setSiteFilter]=useState(profile.site_id||"all");
  const [statusDraft,setStatusDraft]=useState<Record<string,string>>({});
  const [remarksDraft,setRemarksDraft]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  const [tab,setTab]=useState<"attendance"|"overtime">( "attendance");
  const [otEmployee,setOtEmployee]=useState("");
  const [otDate,setOtDate]=useState(today());
  const [otHours,setOtHours]=useState("");
  const [otRemarks,setOtRemarks]=useState("");
  const [editingOvertime,setEditingOvertime]=useState<string|null>(null);
  const [otSaving,setOtSaving]=useState(false);
  const [otFrom,setOtFrom]=useState(today().slice(0,7)+"-01");
  const [otTo,setOtTo]=useState(today());

  const load=useCallback(async()=>{
    if(!supabase)return;
    setLoading(true);setMessage("");
    let eq=supabase.from("employee_directory").select("id,employee_code,full_name,department,designation,site_id,employment_status").in("employment_status",["Active","On Leave"]).order("full_name");
    if(!isAdmin && profile.site_id)eq=eq.eq("site_id",profile.site_id);
    const {data:people,error:peopleError}=await eq;
    if(peopleError){setMessage("Could not load employees: "+peopleError.message);setLoading(false);return;}
    const visible=(people||[]).filter((e:Employee)=>isAdmin || (!!e.site_id && e.site_id===profile.site_id && !(e.department||"").toLowerCase().includes("preventive maintenance")));
    setEmployees(visible);
    let aq=supabase.from("employee_attendance").select("*").eq("work_date",date).order("created_at");
    if(!isAdmin)aq=aq.eq("site_id",profile.site_id||"");
    else if(siteFilter!=="all")aq=aq.eq("site_id",siteFilter);
    const {data:marks,error:markError}=await aq;
    if(markError)setMessage("Could not load attendance: "+markError.message);
    else{
      const rows=(marks||[]) as AttendanceRow[];setAttendance(rows);
      setStatusDraft(Object.fromEntries(rows.map(r=>[r.employee_id,r.status])));
      setRemarksDraft(Object.fromEntries(rows.map(r=>[r.employee_id,r.remarks||""])));
    }
    if(isAdmin){
      const {data:ot,error:otError}=await supabase.from("employee_overtime").select("*").gte("overtime_date",otFrom).lte("overtime_date",otTo).order("overtime_date",{ascending:false});
      if(otError)setMessage("Could not load overtime: "+otError.message);else setOvertime((ot||[]) as OvertimeRow[]);
    }else setOvertime([]);
    setLoading(false);
  },[date,isAdmin,otFrom,otTo,profile.site_id,siteFilter]);
  useEffect(()=>{void load();},[load]);

  const attendanceEmployees=useMemo(()=>employees.filter(e=>isAdmin?(siteFilter==="all" || e.site_id===siteFilter):e.site_id===profile.site_id),[employees,isAdmin,siteFilter,profile.site_id]);
  const employeeById=useMemo(()=>new Map(employees.map(e=>[e.id,e])),[employees]);
  const overtimeTotal=useMemo(()=>filteredOvertime.reduce((n,r)=>n+Number(r.hours||0),0),[filteredOvertime]);
  const filteredOvertime=useMemo(()=>overtime.filter(r=>siteFilter==="all" || r.site_id===siteFilter || (!r.site_id && (employeeById.get(r.employee_id)?.department||"").toLowerCase().includes("preventive maintenance"))),[overtime,siteFilter,employeeById]);

  async function saveAttendance(employee:Employee){
    if(!supabase)return;
    const status=(statusDraft[employee.id]||"Present") as typeof STATUSES[number];
    if(!STATUSES.includes(status)){setMessage("Choose a valid attendance status.");return;}
    setSaving(true);setMessage("");
    const {data:{user}}=await supabase.auth.getUser();
    const {error}=await supabase.from("employee_attendance").upsert({
      employee_id:employee.id,site_id:employee.site_id,work_date:date,status,
      remarks:remarksDraft[employee.id]?.trim()||null,marked_by:user?.id
    },{onConflict:"employee_id,work_date"});
    if(error)setMessage("Could not save attendance: "+error.message);
    else{setMessage("Attendance saved for "+employee.full_name+".");await load();}
    setSaving(false);
  }

  async function saveOvertime(e:React.FormEvent){
    e.preventDefault();if(!supabase||!isAdmin)return;
    const hours=Number(otHours);
    if(!otEmployee||!otDate||!Number.isFinite(hours)||hours<=0||hours>24){setMessage("Select an employee, date and valid overtime hours (maximum 24).");return;}
    const emp=employees.find(x=>x.id===otEmployee);
    if(!emp){setMessage("Employee not found.");return;}
    setOtSaving(true);setMessage("");
    const {data:{user}}=await supabase.auth.getUser();
    const payload={employee_id:emp.id,site_id:emp.site_id,overtime_date:otDate,hours,remarks:otRemarks.trim()||null,entered_by:user?.id};
    const {error}=editingOvertime?await supabase.from("employee_overtime").update(payload).eq("id",editingOvertime):await supabase.from("employee_overtime").insert(payload);
    if(error)setMessage("Could not save overtime: "+error.message);
    else{setMessage(editingOvertime?"Overtime entry updated.":"Overtime entry saved.");setEditingOvertime(null);setOtEmployee("");setOtHours("");setOtRemarks("");await load();}
    setOtSaving(false);
  }

  function editOvertime(row:OvertimeRow){setEditingOvertime(row.id);setOtEmployee(row.employee_id);setOtDate(row.overtime_date);setOtHours(String(row.hours));setOtRemarks(row.remarks||"");setTab("overtime");window.scrollTo({top:0,behavior:"smooth"});}

  async function deleteOvertime(id:string){
    if(!supabase||!isAdmin||!window.confirm("Delete this overtime entry?"))return;
    const {error}=await supabase.from("employee_overtime").delete().eq("id",id);
    if(error)setMessage("Could not delete overtime: "+error.message);else{setMessage("Overtime entry deleted.");await load();}
  }

  function exportCsv(kind:"attendance"|"overtime"){
    const rows=kind==="attendance"?attendance.map(r=>{const e=employeeById.get(r.employee_id);return [r.work_date,e?.employee_code,e?.full_name,e?.department,sites.find(s=>s.id===r.site_id)?.name,r.status,r.remarks];}):filteredOvertime.map(r=>{const e=employeeById.get(r.employee_id);return [r.overtime_date,e?.employee_code,e?.full_name,e?.department,sites.find(s=>s.id===r.site_id)?.name||"PM / All sites",r.hours,r.remarks];});
    const header=kind==="attendance"?["Date","Employee ID","Employee Name","Department","Site","Status","Remarks"]:["Date","Employee ID","Employee Name","Department","Site","Overtime Hours","Remarks"];
    const csv=[header,...rows].map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const link=document.createElement("a");const url=URL.createObjectURL(new Blob(["\\uFEFF",csv],{type:"text/csv;charset=utf-8"}));link.href=url;link.download=kind==="attendance"?"PTC_Attendance_"+date+".csv":"PTC_Overtime_"+otFrom+"_to_"+otTo+".csv";link.click();URL.revokeObjectURL(url);
  }

  const marked=new Set(attendance.map(r=>r.employee_id));
  return <section className="sitePage attendancePage">
    <div className="siteIntro"><div><span className="eyebrow dark">PEOPLE MANAGEMENT</span><h1>Attendance &amp; Overtime</h1><p>Daily attendance by site and Admin-controlled overtime records.</p></div><button className="refreshBtn" onClick={()=>void load()}><RefreshCw size={15}/> Refresh</button></div>
    <div className="attendanceTabs"><button className={tab==="attendance"?"filterActive":"filterBtn"} onClick={()=>setTab("attendance")}><CalendarCheck size={15}/> Attendance</button>{isAdmin&&<button className={tab==="overtime"?"filterActive":"filterBtn"} onClick={()=>setTab("overtime")}><Clock3 size={15}/> Overtime</button>}</div>
    {message&&<div className={message.startsWith("Could not")||message.startsWith("Select")?"siteError":"siteSuccess"} style={{marginBottom:14}}>{message}</div>}
    {tab==="attendance"&&<>
      <div className="siteFormCard"><div className="siteFields attendanceFilters">
        <label>Attendance Date<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
        {isAdmin?<label>Site<select value={siteFilter} onChange={e=>setSiteFilter(e.target.value)}><option value="all">All sites + PM team</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>:<label>Assigned Site<input value={sites.find(s=>s.id===profile.site_id)?.name||"Assigned site"} disabled/></label>}
      </div></div>
      <div className="siteListHeader"><div><h3>Daily attendance</h3><p>{attendanceEmployees.length} employees · {marked.size} marked for {date}</p></div><button className="secondaryBtn" onClick={()=>exportCsv("attendance")} disabled={!attendance.length}><Download size={15}/> Export CSV</button></div>
      {loading?<div className="siteEmpty">Loading attendance...</div>:attendanceEmployees.length===0?<div className="siteEmpty">No active employees found for this selection.</div>:<div className="siteTableWrap"><table className="siteTable attendanceTable"><thead><tr><th>Employee ID</th><th>Employee Name</th><th>Department</th>{isAdmin&&<th>Site</th>}<th>Status</th><th>Remarks</th><th>Action</th></tr></thead><tbody>{attendanceEmployees.map(emp=><tr key={emp.id}><td>{emp.employee_code}</td><td><b>{emp.full_name}</b><small className="tableSub">{emp.designation||""}</small></td><td>{emp.department||"—"}</td>{isAdmin&&<td>{sites.find(s=>s.id===emp.site_id)?.name||"PM Team"}</td>}<td><select value={statusDraft[emp.id]||"Present"} onChange={e=>setStatusDraft(v=>({...v,[emp.id]:e.target.value}))}>{STATUSES.map(s=><option key={s}>{s}</option>)}</select></td><td><input className="attendanceRemark" value={remarksDraft[emp.id]||""} onChange={e=>setRemarksDraft(v=>({...v,[emp.id]:e.target.value}))} placeholder="Optional"/></td><td><button className="iconAction" disabled={saving} onClick={()=>void saveAttendance(emp)}><Save size={14}/> {marked.has(emp.id)?"Update":"Save"}</button></td></tr>)}</tbody></table></div>}
    </>}
    {tab==="overtime"&&isAdmin&&<>
      <div className="siteFormCard"><div className="siteFormTitle"><div className="siteIcon"><Clock3 size={19}/></div><div><h3>{editingOvertime?"Edit overtime entry":"Add overtime entry"}</h3><p>Enter overtime received from Supervisors by WhatsApp. Only Admin can manage this section.</p></div></div>
        <form className="siteForm" onSubmit={saveOvertime}><div className="siteFields">
          <label>Employee<select value={otEmployee} onChange={e=>setOtEmployee(e.target.value)} required><option value="">Select employee</option>{employees.map(e=><option key={e.id} value={e.id}>{e.employee_code} · {e.full_name}{!e.site_id?" · PM Team":""}</option>)}</select></label>
          <label>Overtime Date<input type="date" value={otDate} onChange={e=>setOtDate(e.target.value)} required/></label>
          <label>Overtime Hours<input type="number" min="0.25" max="24" step="0.25" value={otHours} onChange={e=>setOtHours(e.target.value)} placeholder="e.g. 2.5" required/></label>
          
          <label className="siteAddress">Remarks / WhatsApp reference<input value={otRemarks} onChange={e=>setOtRemarks(e.target.value)} placeholder="Optional details"/></label>
        </div><div className="siteFormActions"><button className="primaryBtn siteSave" disabled={otSaving}>{otSaving?"Saving...":editingOvertime?"Update Overtime":"Save Overtime"} <Save size={15}/></button></div></form>
      </div>
      <div className="siteFormCard"><div className="siteFields attendanceFilters"><label>Report From<input type="date" value={otFrom} onChange={e=>setOtFrom(e.target.value)}/></label><label>Report To<input type="date" value={otTo} onChange={e=>setOtTo(e.target.value)}/></label><label>Filter Site<select value={siteFilter} onChange={e=>setSiteFilter(e.target.value)}><option value="all">All sites + PM team</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div></div>
      <div className="siteListHeader"><div><h3>Overtime report</h3><p>{filteredOvertime.length} entries · {overtimeTotal.toFixed(2)} hours total</p></div><button className="secondaryBtn" onClick={()=>exportCsv("overtime")} disabled={!filteredOvertime.length}><Download size={15}/> Export CSV</button></div>
      {loading?<div className="siteEmpty">Loading overtime...</div>:<div className="siteTableWrap"><table className="siteTable attendanceTable"><thead><tr><th>Date</th><th>Employee</th><th>Department</th><th>Site</th><th>Hours</th><th>Remarks</th><th>Action</th></tr></thead><tbody>{filteredOvertime.map(r=>{const e=employeeById.get(r.employee_id);return <tr key={r.id}><td>{r.overtime_date}</td><td><b>{e?.employee_code} · {e?.full_name}</b></td><td>{e?.department||"—"}</td><td>{sites.find(s=>s.id===r.site_id)?.name||"PM Team"}</td><td><b>{Number(r.hours).toFixed(2)}</b></td><td>{r.remarks||"—"}</td><td><div className="siteActions"><button className="iconAction" onClick={()=>editOvertime(r)}>Edit</button><button className="iconAction deactivate" onClick={()=>void deleteOvertime(r.id)}><Trash2 size={14}/> Delete</button></div></td></tr>})}</tbody></table></div>}
    </>}
  </section>;
}