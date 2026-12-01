"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Download, RefreshCw, CalendarDays, Save, Clock3 } from "lucide-react";

type Profile = { user_id:string; role:"admin"|"supervisor"|"storekeeper"|"manager"; site_id:string|null; full_name:string };
type Site = { id:string; name:string };
type Employee = { id:string; employee_code:string; full_name:string; department:string|null; designation:string|null; site_id:string|null; employment_status:string };
type TimesheetRow = { id:string; employee_id:string; site_id:string|null; work_date:string; employee_code:string|null; employee_name:string; employee_role:string|null; working_location:string|null; in_time:string|null; lunch_start:string|null; lunch_end:string|null; out_time:string|null; working_hours:number|null; remarks:string|null; marked_by:string };
type OvertimeRow = { id:string; employee_id:string; site_id:string|null; overtime_date:string; hours:number; remarks:string|null; entered_by:string };
type Draft = { work_date:string; employee_code:string; employee_name:string; employee_role:string; working_location:string; in_time:string; lunch_start:string; lunch_end:string; out_time:string; overtime:string; remarks:string };
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
const monthNow=()=>today().slice(0,7);
const monthRange=(month:string)=>{const [y,m]=month.split("-").map(Number);const fromDate=new Date(y,m-2,21);const toDate=new Date(y,m-1,20);const from=[fromDate.getFullYear(),String(fromDate.getMonth()+1).padStart(2,"0"),String(fromDate.getDate()).padStart(2,"0")].join("-");const to=[toDate.getFullYear(),String(toDate.getMonth()+1).padStart(2,"0"),String(toDate.getDate()).padStart(2,"0")].join("-");return {from,to,days:Math.round((toDate.getTime()-fromDate.getTime())/86400000)+1};};
const dayName=(date:string)=>new Date(date+"T12:00:00").toLocaleDateString("en-US",{weekday:"long"});
const timeValue=(v:string|null|undefined)=>v?v.slice(0,5):"";
const calcHours=(d:Draft)=>{if(!d.in_time||!d.out_time)return null;const mins=(v:string)=>{const [h,m]=v.split(":").map(Number);return h*60+m;};let span=mins(d.out_time)-mins(d.in_time);if(span<0)span+=1440;if(d.lunch_start&&d.lunch_end){let lunch=mins(d.lunch_end)-mins(d.lunch_start);if(lunch<0)lunch+=1440;span-=lunch;}return Math.max(0,span/60);};
const csvCell=(v:unknown)=>'"'+String(v??"").replace(/"/g,'""')+'"';

export default function AttendanceWorkspace({profile,sites}:{profile:Profile;sites:Site[]}) {
  const isAdmin=profile.role==="admin";
  const [employees,setEmployees]=useState<Employee[]>([]);
  const [records,setRecords]=useState<TimesheetRow[]>([]);
  const [overtime,setOvertime]=useState<OvertimeRow[]>([]);
  const [month,setMonth]=useState(monthNow());
  const [siteFilter,setSiteFilter]=useState(profile.site_id||"all");
  const [activeEmployee,setActiveEmployee]=useState("");
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});
  const [loading,setLoading]=useState(true);
  const [savingKey,setSavingKey]=useState("");
  const [message,setMessage]=useState("");
  const [view,setView]=useState<"timesheet"|"overtime">("timesheet");
  const [reportFrom,setReportFrom]=useState(monthNow()+"-01");
  const [reportTo,setReportTo]=useState(today());

  const range=useMemo(()=>monthRange(month),[month]);
  const load=useCallback(async()=>{
    if(!supabase)return;
    setLoading(true);setMessage("");
    let peopleQuery=supabase.from("employee_directory").select("id,employee_code,full_name,department,designation,site_id,employment_status").in("employment_status",["Active","On Leave"]).order("full_name");
    if(!isAdmin&&profile.site_id)peopleQuery=peopleQuery.eq("site_id",profile.site_id);
    const {data:people,error:peopleError}=await peopleQuery;
    if(peopleError){setMessage("Could not load employees: "+peopleError.message);setLoading(false);return;}
    const visible=(people||[]).filter((e:Employee)=>isAdmin|| (!!e.site_id&&e.site_id===profile.site_id&&!(e.department||"").toLowerCase().includes("preventive maintenance")));
    setEmployees(visible);
    if(!activeEmployee&&visible.length)setActiveEmployee(visible[0].id);
    if(activeEmployee&&!visible.some(e=>e.id===activeEmployee))setActiveEmployee(visible[0]?.id||"");
    let tsQuery=supabase.from("employee_timesheet").select("*").gte("work_date",range.from).lte("work_date",range.to).order("work_date");
    if(!isAdmin)tsQuery=tsQuery.eq("site_id",profile.site_id||"");
    else if(siteFilter!=="all")tsQuery=tsQuery.eq("site_id",siteFilter);
    const {data:ts,error:tsError}=await tsQuery;
    if(tsError)setMessage("Could not load timesheet: "+tsError.message);else setRecords((ts||[]) as TimesheetRow[]);
    if(isAdmin){
      const otFrom=view==="timesheet"?range.from:reportFrom;
      const otTo=view==="timesheet"?range.to:reportTo;
      const {data:ot,error:otError}=await supabase.from("employee_overtime").select("*").gte("overtime_date",otFrom).lte("overtime_date",otTo).order("overtime_date",{ascending:false});
      if(otError)setMessage("Could not load overtime: "+otError.message);else setOvertime((ot||[]) as OvertimeRow[]);
    }else setOvertime([]);
    setDrafts({});
    setLoading(false);
  },[activeEmployee,isAdmin,month,profile.site_id,range.from,range.to,reportFrom,reportTo,siteFilter,view]);
  useEffect(()=>{void load();},[load]);

  const visibleEmployees=useMemo(()=>employees.filter(e=>!isAdmin||siteFilter==="all"||e.site_id===siteFilter),[employees,isAdmin,siteFilter]);
  const employee=visibleEmployees.find(e=>e.id===activeEmployee)||visibleEmployees[0];
  const employeeById=useMemo(()=>new Map(employees.map(e=>[e.id,e])),[employees]);
  const recordMap=useMemo(()=>new Map(records.map(r=>[r.employee_id+"|"+r.work_date,r])),[records]);
  const overtimeMap=useMemo(()=>new Map(overtime.map(r=>[r.employee_id+"|"+r.overtime_date,r])),[overtime]);
  const monthDays=useMemo(()=>Array.from({length:range.days},(_,i)=>{const d=new Date(range.from+"T12:00:00");d.setDate(d.getDate()+i);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}),[range.days,range.from]);
  const employeeRows=useMemo(()=>records.filter(r=>r.employee_id===employee?.id),[records,employee]);
  const totalHours=employeeRows.reduce((n,r)=>n+Number(r.working_hours||0),0);
  const totalOt=employeeRows.reduce((n,r)=>n+Number(overtimeMap.get(r.employee_id+"|"+r.work_date)?.hours||0),0);
  const reportTotal=overtime.reduce((n,r)=>n+Number(r.hours||0),0);

  function keyFor(empId:string,date:string){return empId+"|"+date;}
  function getDraft(emp:Employee,date:string):Draft{
    const key=keyFor(emp.id,date);
    if(drafts[key])return drafts[key];
    const row=recordMap.get(key);
    const ot=overtimeMap.get(key);
    return {
      work_date:row?.work_date||date,employee_code:row?.employee_code||emp.employee_code||"",
      employee_name:row?.employee_name||emp.full_name,employee_role:row?.employee_role||emp.designation||"",
      working_location:row?.working_location||sites.find(s=>s.id===emp.site_id)?.name||(emp.site_id?"":"PM Team"),
      in_time:timeValue(row?.in_time),lunch_start:timeValue(row?.lunch_start),lunch_end:timeValue(row?.lunch_end),
      out_time:timeValue(row?.out_time),overtime:ot?String(Number(ot.hours)):"",remarks:row?.remarks||""
    };
  }
  function changeDraft(emp:Employee,date:string,field:keyof Draft,value:string){
    const key=keyFor(emp.id,date);
    setDrafts(prev=>({...prev,[key]:{...getDraft(emp,date),...prev[key], [field]:value}}));
  }

  async function saveRow(emp:Employee,date:string){
    if(!supabase)return;
    const key=keyFor(emp.id,date);const draft=getDraft(emp,date);
    if(!draft.work_date){setMessage("Please enter a valid date.");return;}
    const hours= draft.overtime.trim()===""?0:Number(draft.overtime);
    if(!Number.isFinite(hours)||hours<0||hours>24){setMessage("OT must be between 0 and 24 hours.");return;}
    if(draft.lunch_start&&!draft.lunch_end||!draft.lunch_start&&draft.lunch_end){setMessage("Please enter both Lunch Start and Lunch End.");return;}
    const existing=recordMap.get(key);
    const hasWork=!!(draft.in_time||draft.lunch_start||draft.lunch_end||draft.out_time||draft.remarks.trim()||
      draft.employee_code!==emp.employee_code||draft.employee_name!==emp.full_name||
      draft.employee_role!==(emp.designation||"")||draft.working_location!==(sites.find(s=>s.id===emp.site_id)?.name||(emp.site_id?"":"PM Team")));
    setSavingKey(key);setMessage("");
    const {data:{user}}=await supabase.auth.getUser();
    let savedRecord:TimesheetRow|null=existing||null;
    if(hasWork||existing){
      const payload={employee_id:emp.id,site_id:emp.site_id,work_date:draft.work_date,employee_code:draft.employee_code.trim()||null,
        employee_name:draft.employee_name.trim()||emp.full_name,employee_role:draft.employee_role.trim()||null,
        working_location:draft.working_location.trim()||null,in_time:draft.in_time||null,lunch_start:draft.lunch_start||null,
        lunch_end:draft.lunch_end||null,out_time:draft.out_time||null,remarks:draft.remarks.trim()||null,marked_by:user?.id};
      const result=existing
        ?await supabase.from("employee_timesheet").update(payload).eq("id",existing.id).select("*").single()
        :await supabase.from("employee_timesheet").upsert(payload,{onConflict:"employee_id,work_date"}).select("*").single();
      if(result.error){setMessage("Could not save timesheet: "+result.error.message);setSavingKey("");return;}
      savedRecord=result.data as TimesheetRow;
    }
    if(isAdmin){
      const existingOt=overtimeMap.get(key);
      if(hours>0){
        const otPayload={employee_id:emp.id,site_id:emp.site_id,overtime_date:draft.work_date,hours,remarks:draft.remarks.trim()||null,entered_by:user?.id};
        const otResult=await supabase.from("employee_overtime").upsert(otPayload,{onConflict:"employee_id,overtime_date"}).select("*").single();
        if(otResult.error){setMessage("Timesheet saved, but OT could not be saved: "+otResult.error.message);setSavingKey("");return;}
        setOvertime(prev=>[...prev.filter(x=>!(x.employee_id===emp.id&&x.overtime_date===draft.work_date)),otResult.data as OvertimeRow]);
      }else if(existingOt){
        const del=await supabase.from("employee_overtime").delete().eq("id",existingOt.id);
        if(del.error){setMessage("Timesheet saved, but OT could not be cleared: "+del.error.message);setSavingKey("");return;}
        setOvertime(prev=>prev.filter(x=>x.id!==existingOt.id));
      }
    }
    if(savedRecord)setRecords(prev=>[...prev.filter(x=>x.id!==savedRecord!.id&&!(x.employee_id===savedRecord!.employee_id&&x.work_date===savedRecord!.work_date)),savedRecord!]);
    setDrafts(prev=>{const next={...prev};delete next[key];return next;});
    setMessage("Saved "+emp.full_name+" · "+draft.work_date);
    setSavingKey("");
  }

  function exportEmployee(){
    if(!employee)return;
    const rows=monthDays.map(date=>{
      const d=getDraft(employee,date);const saved=recordMap.get(keyFor(employee.id,date));
      const ot=overtimeMap.get(keyFor(employee.id,date));
      const h=calcHours(d)??saved?.working_hours;
      return [d.employee_code,d.employee_name,d.employee_role,d.working_location,d.in_time,d.lunch_start,d.lunch_end,d.out_time,h,ot?.hours||d.overtime,dayName(d.work_date),d.work_date];
    });
    const header=["ID NO","Name","Role","Working Location","In","Lunch In","Lunch Out","Out","Hrs","OT","Day","Date"];
    const csv=[header,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n");
    const a=document.createElement("a");const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
    a.href=url;a.download=(employee.employee_code||"Employee")+"_"+month+"_Timesheet.csv";a.click();URL.revokeObjectURL(url);
  }
  function exportOvertime(){
    const rows=overtime.map(r=>{const e=employeeById.get(r.employee_id);return [r.overtime_date,e?.employee_code,e?.full_name,e?.designation,e?.site_id?sites.find(s=>s.id===r.site_id)?.name:"PM Team",r.hours,r.remarks];});
    const csv=[["Date","ID NO","Name","Role","Working Location","OT Hours","Remarks"],...rows].map(row=>row.map(csvCell).join(",")).join("\r\n");
    const a=document.createElement("a");const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
    a.href=url;a.download="PTC_Overtime_"+reportFrom+"_to_"+reportTo+".csv";a.click();URL.revokeObjectURL(url);
  }

  return <section className="sitePage attendancePage timesheetPage">
    <div className="timesheetHero"><div><span className="eyebrow dark">PTC GARAGE · PEOPLE MANAGEMENT</span><h1>Employee Timesheet</h1><p>Employee-wise attendance, working hours and overtime records.</p></div><button className="refreshBtn" onClick={()=>void load()}><RefreshCw size={15}/> Refresh</button></div>
    <div className="attendanceTabs"><button className={view==="timesheet"?"filterActive":"filterBtn"} onClick={()=>setView("timesheet")}><CalendarDays size={15}/> Timesheet</button>{isAdmin&&<button className={view==="overtime"?"filterActive":"filterBtn"} onClick={()=>setView("overtime")}><Clock3 size={15}/> Overtime Report</button>}</div>
    {message&&<div className={message.startsWith("Could not")||message.includes("must")||message.includes("but OT")?"siteError":"siteSuccess"} style={{marginBottom:14}}>{message}</div>}
    {view==="timesheet"&&<>
      <div className="siteFormCard timesheetToolbar"><div className="siteFields attendanceFilters">
        <label>Timesheet Period<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/><small className="timesheetPeriodHint">{new Date(range.from+"T12:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"})} – {new Date(range.to+"T12:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"})}</small></label>
        {isAdmin?<label>Site<select value={siteFilter} onChange={e=>setSiteFilter(e.target.value)}><option value="all">All sites + PM team</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>:<label>Working Site<input value={sites.find(s=>s.id===profile.site_id)?.name||"Assigned site"} disabled/></label>}
      </div></div>
      {loading?<div className="siteEmpty">Loading employee timesheet...</div>:visibleEmployees.length===0?<div className="siteEmpty">No active employees found for this selection.</div>:<>
        <div className="employeeSheetTabs" role="tablist">{visibleEmployees.map(emp=><button key={emp.id} role="tab" aria-selected={employee?.id===emp.id} className={employee?.id===emp.id?"active":""} onClick={()=>setActiveEmployee(emp.id)}><b>{emp.full_name}</b><small>{emp.employee_code||"No ID"}</small></button>)}</div>
        {employee&&<><div className="timesheetSummary"><div><small>EMPLOYEE</small><b>{employee.full_name}</b><span>{employee.employee_code} · {employee.designation||employee.department||"—"}</span></div><div><small>MONTHLY WORK HOURS</small><b>{totalHours.toFixed(2)}</b></div><div><small>OVERTIME HOURS</small><b>{totalOt.toFixed(2)}</b></div><button className="secondaryBtn" onClick={exportEmployee}><Download size={15}/> Export Excel CSV</button></div>
          <div className="timesheetTableWrap"><table className="siteTable employeeTimesheetTable"><thead><tr><th>ID NO</th><th>Name</th><th>Role</th><th>Working Location</th><th>In</th><th>Lunch In</th><th>Lunch Out</th><th>Out</th><th>Hrs</th><th>OT</th><th>Day</th><th>Date</th><th>Save</th></tr></thead><tbody>
            {monthDays.map(date=>{const draft=getDraft(employee,date);const ot=overtimeMap.get(keyFor(employee.id,date));const hours=calcHours(draft);const isFriday=dayName(date)==="Friday";return <tr key={date} className={isFriday?"timesheetFridayRow":""}>
              <td><input aria-label="ID number" value={draft.employee_code} onChange={e=>changeDraft(employee,date,"employee_code",e.target.value)}/></td>
              <td><input aria-label="Employee name" value={draft.employee_name} onChange={e=>changeDraft(employee,date,"employee_name",e.target.value)}/></td>
              <td><input aria-label="Role" value={draft.employee_role} onChange={e=>changeDraft(employee,date,"employee_role",e.target.value)}/></td>
              <td><input aria-label="Working location" value={draft.working_location} onChange={e=>changeDraft(employee,date,"working_location",e.target.value)}/></td>
              <td><input aria-label="In time" type="time" value={draft.in_time} onChange={e=>changeDraft(employee,date,"in_time",e.target.value)}/></td>
              <td><input aria-label="Lunch start" type="time" value={draft.lunch_start} onChange={e=>changeDraft(employee,date,"lunch_start",e.target.value)}/></td>
              <td><input aria-label="Lunch end" type="time" value={draft.lunch_end} onChange={e=>changeDraft(employee,date,"lunch_end",e.target.value)}/></td>
              <td><input aria-label="Out time" type="time" value={draft.out_time} onChange={e=>changeDraft(employee,date,"out_time",e.target.value)}/></td>
              <td className="hoursCell">{hours===null||hours===undefined?"—":Number(hours).toFixed(2)}</td>
              <td>{isAdmin?<input aria-label="Overtime hours" className="otCellInput" type="number" min="0" max="24" step="0.25" value={draft.overtime} onChange={e=>changeDraft(employee,date,"overtime",e.target.value)}/>:<span>{ot?Number(ot.hours).toFixed(2):"—"}</span>}</td>
              <td className={isFriday?"fridayCell":""}>{isFriday?"FRIDAY":""}</td>
              <td><input aria-label="Date" type="date" value={draft.work_date} onChange={e=>changeDraft(employee,date,"work_date",e.target.value)}/></td>
              <td><button className="timesheetSaveBtn" disabled={savingKey===keyFor(employee.id,date)} onClick={()=>void saveRow(employee,date)} title="Save row"><Save size={14}/></button></td>
            </tr>;})}
          </tbody></table></div>
          <p className="timesheetHint">Payroll period: 21st to 20th. Edit the required cells and save each row. Working hours calculate automatically after entering In, Lunch In, Lunch Out and Out. Only Friday is highlighted.</p>
        </>}
      </>}
    </>}
    {view==="overtime"&&isAdmin&&<>
      <div className="siteFormCard"><div className="siteFields attendanceFilters"><label>Report From<input type="date" value={reportFrom} onChange={e=>setReportFrom(e.target.value)}/></label><label>Report To<input type="date" value={reportTo} onChange={e=>setReportTo(e.target.value)}/></label></div></div>
      <div className="siteListHeader"><div><h3>Overtime report</h3><p>{overtime.length} employee-day entries · {reportTotal.toFixed(2)} hours total</p></div><button className="secondaryBtn" onClick={exportOvertime} disabled={!overtime.length}><Download size={15}/> Export Excel CSV</button></div>
      <div className="timesheetTableWrap"><table className="siteTable attendanceTable"><thead><tr><th>Date</th><th>ID NO</th><th>Employee</th><th>Role</th><th>Site</th><th>OT Hours</th><th>Remarks</th></tr></thead><tbody>{overtime.map(r=>{const e=employeeById.get(r.employee_id);return <tr key={r.id}><td>{r.overtime_date}</td><td>{e?.employee_code||"—"}</td><td><b>{e?.full_name||"Unknown"}</b></td><td>{e?.designation||"—"}</td><td>{sites.find(s=>s.id===r.site_id)?.name||"PM Team"}</td><td>{Number(r.hours).toFixed(2)}</td><td>{r.remarks||"—"}</td></tr>;})}</tbody></table></div>
    </>}
  </section>;
}
