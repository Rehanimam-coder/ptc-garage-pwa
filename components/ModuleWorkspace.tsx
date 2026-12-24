"use client";

import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Wrench, CheckCircle2, AlertCircle, Package, Cog, Search, PackageCheck, Building2, LayoutGrid, List, Table2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/date-format";
import GeneralStoreHistory from "@/components/GeneralStoreHistory";
import DateInput from "@/components/DateInput";

type Profile = { user_id: string; username: string | null; full_name: string; role: string; site_id: string | null };
type Site = { id: string; name: string; is_active: boolean };
type Field = { key: string; label: string; type?: "text" | "number" | "date" | "datetime-local" | "textarea" | "select"; required?: boolean; options?: string[] };
type Config = { table: string; title: string; description: string; fields: Field[]; adminOnly?: boolean };

const configs: Record<string, Config> = {
  breakdowns: { table: "breakdown_jobs", title: "Breakdown Management", description: "Track each breakdown incident, its status, parts timeline and completion details.", fields: [
    {key:"ptc_id",label:"PTC ID"},{key:"vehicle_type",label:"Vehicle or equipment"},{key:"reported_date",label:"Date reported",type:"date"},{key:"source_site",label:"Source site"},{key:"problem_category",label:"Problem category",type:"select",options:["Breakdown","Minor Fault","Completed"],required:true},{key:"complaint",label:"Problem description",type:"textarea",required:true},
    {key:"priority",label:"Priority",type:"select",options:["Low","Normal","High","Urgent"],required:true},{key:"status",label:"Vehicle status",type:"select",options:["Detecting the issue","Check in Progress","Work in Progress","Waiting for Parts","Parts Received","Sent service center","Send outside garage","Need to send service center","Under Investigation","Completed"],required:true},
    {key:"assigned_to",label:"Assigned to"},{key:"remarks",label:"Remarks",type:"textarea"}
  ]},
  maintenance: { table: "preventive_maintenance", title: "Preventive Maintenance", description: "Set up recurring maintenance schedules and monitor due dates by time, distance or operating hours.", fields: [
    {key:"ptc_id",label:"PTC ID",required:true},{key:"vehicle_type",label:"Vehicle or equipment"},{key:"maintenance_work",label:"Maintenance work",type:"textarea",required:true},
    {key:"repeat_by",label:"Repeat by",type:"select",options:["Days","Kilometres","Operating Hours"],required:true},{key:"repeat_interval",label:"Repeat interval",type:"number",required:true},
    {key:"last_done_value",label:"Meter reading at last service",type:"number"},{key:"current_value",label:"Current meter reading",type:"number"},{key:"expected_due_date",label:"Next due date",type:"date"},
    {key:"responsible_person",label:"Assigned to"},{key:"status",label:"Status",type:"select",options:["Active","Paused","Completed"]},{key:"remarks",label:"Remarks",type:"textarea"}
  ]},
  "ptc-assets": { table:"ptc_assets", title:"PTC Asset Register", description:"Maintain the master register of PTC vehicles, trailers and equipment. Site assignment can be completed later.", fields:[
    {key:"ptc_id",label:"PTC ID",required:true},{key:"asset_name",label:"Vehicle / Equipment name",required:true},{key:"registration_number",label:"Registration number"},
    {key:"fleet_category",label:"Fleet category",required:true},{key:"manufacturer",label:"Manufacturer"},{key:"model_year",label:"Model year"},{key:"chassis_number",label:"Chassis number"},{key:"vehicle_category",label:"Vehicle category (Heavy / Light / Machine)"},
    {key:"status",label:"Status",type:"select",options:["Active","Under Repair","Disposed"]},{key:"remarks",label:"Remarks",type:"textarea"}
  ]},
  "general-stores": { table:"general_store_items", title:"General Stores", description:"Manage stock levels, available quantities and reorder points across assigned sites.", fields:[
    {key:"item_code",label:"Item code"},{key:"item_name",label:"Item name",required:true},{key:"category",label:"Category"},{key:"unit",label:"Unit",type:"select",options:["Pcs","Nos","Box","Litre","Kg","Set","Roll"]},
    {key:"quantity_on_hand",label:"Available quantity",type:"number",required:true},{key:"reorder_level",label:"Reorder point",type:"number"},{key:"remarks",label:"Remarks",type:"textarea"}
  ]},
  "tasks-projects": { table:"tasks_projects", title:"Tasks and projects", description:"Assign workshop and store tasks, set due dates and monitor progress.", fields:[
    {key:"title",label:"Task or project title",required:true},{key:"description",label:"Description",type:"textarea"},{key:"assigned_to",label:"Assigned to"},
    {key:"due_date",label:"Due date",type:"date"},{key:"priority",label:"Priority",type:"select",options:["Low","Normal","High","Urgent"]},{key:"status",label:"Status",type:"select",options:["Open","In Progress","On Hold","Completed","Cancelled"]}
  ]}
};

const empty = (fields: Field[]) => Object.fromEntries(fields.map(f => [f.key, f.type === "select" ? (f.options?.[0] || "") : ""])) as Record<string,string>;


function parseBreakdownDate(value:any):Date|null {
  if(value===null||value===undefined||value==="")return null;
  const raw=String(value).trim();
  const native=new Date(raw);
  if(!Number.isNaN(native.getTime()))return native;
  const match=raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if(!match)return null;
  const year=Number(match[3].length===2?"20"+match[3]:match[3]);
  const parsed=new Date(year,Number(match[2])-1,Number(match[1]),Number(match[4]||0),Number(match[5]||0),Number(match[6]||0));
  return Number.isNaN(parsed.getTime())?null:parsed;
}


function breakdownDateKey(value:any):string {
  if(value===null||value===undefined||value==="")return "";
  const raw=String(value).trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw;
  const dmy=raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  let parsed:Date|null=null;
  if(dmy){
    const year=Number(dmy[3].length===2?"20"+dmy[3]:dmy[3]);
    parsed=new Date(year,Number(dmy[2])-1,Number(dmy[1]));
  }else{
    const date=new Date(raw);
    parsed=Number.isNaN(date.getTime())?parseBreakdownDate(raw):date;
  }
  if(!parsed||Number.isNaN(parsed.getTime()))return "";
  return parsed.getFullYear()+"-"+String(parsed.getMonth()+1).padStart(2,"0")+"-"+String(parsed.getDate()).padStart(2,"0");
}

function breakdownDateInputValue(offsetDays=0):string {
  const date=new Date();
  date.setDate(date.getDate()+offsetDays);
  return date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");
}

function breakdownPartsWaitingDuration(row:any,now=Date.now()):string {
  const start=row.parts_ordered_at?new Date(row.parts_ordered_at):null;
  const end=row.parts_received_at?new Date(row.parts_received_at):(String(row.status||"").toLowerCase()==="waiting for parts"?new Date(now):null);
  if(start&&!Number.isNaN(start.getTime())&&end&&!Number.isNaN(end.getTime())&&end.getTime()>=start.getTime()){
    const totalMinutes=Math.floor((end.getTime()-start.getTime())/60000);
    const days=Math.floor(totalMinutes/1440);
    const hours=Math.floor((totalMinutes%1440)/60);
    const minutes=totalMinutes%60;
    return [days?days+"d":"",hours?hours+"h":"",minutes?minutes+"m":""].filter(Boolean).join(" ")||"0m";
  }
  return row.waiting_days_for_parts||"—";
}

function breakdownRepairDuration(row:any,now=Date.now()):string {
  const entry=parseBreakdownDate(row.started_at||row.entry_time_text);
  const completed=parseBreakdownDate(row.completed_at||row.completed_time_text);
  const done=!!completed||/^(completed|complete|done|closed)$/i.test(String(row.status||"").trim());
  const end=completed||(done?null:new Date(now));
  if(entry&&end&&end.getTime()>=entry.getTime()){
    const totalMinutes=Math.floor((end.getTime()-entry.getTime())/60000);
    const days=Math.floor(totalMinutes/1440);
    const hours=Math.floor((totalMinutes%1440)/60);
    const minutes=totalMinutes%60;
    return [days?days+"d":"",hours?hours+"h":"",minutes?minutes+"m":""].filter(Boolean).join(" ")||"0m";
  }
  return row.repair_time||"—";
}

function BreakdownBoard({rows,summaryRows,filtered,loading,search,setSearch,statusFilter,setStatusFilter,canManage,canDelete,siteName,onEdit,onStatusUpdate,onDelete,isAdmin,statusSaving,hasMore,loadingMore,onLoadMore,onTimelineUpdated,profileUserId}:{
  rows:any[];summaryRows:any[];filtered:any[];loading:boolean;search:string;setSearch:(v:string)=>void;hasMore:boolean;loadingMore:boolean;onLoadMore:()=>void;
  statusFilter:string;setStatusFilter:(v:string)=>void;canManage:boolean;canDelete:boolean;
  siteName:(id:string|null)=>string;onEdit:(row:any)=>void;onStatusUpdate:(row:any,status:string)=>void;onDelete:(row:any)=>void;isAdmin:boolean;statusSaving:boolean;onTimelineUpdated:()=>Promise<void>;profileUserId:string;
}) {
  const [pendingStatuses,setPendingStatuses]=useState<Record<string,string>>({});
  const [clockNow,setClockNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=window.setInterval(()=>setClockNow(Date.now()),60000);return ()=>window.clearInterval(timer);},[]);
  const [customStatusOpen,setCustomStatusOpen]=useState<Record<string,boolean>>({});
  const [customStatusDraft,setCustomStatusDraft]=useState<Record<string,string>>({});
  const [metricEditor,setMetricEditor]=useState<{row:any;key:string}|null>(null);
  const [metricDraft,setMetricDraft]=useState<Record<string,string>>({});
  const [metricSaving,setMetricSaving]=useState(false);
  const [recordView,setRecordView]=useState<"active"|"history">("active");
  const [layoutView,setLayoutView]=useState<"cards"|"compact"|"table">("cards");
  const [selectedSummary,setSelectedSummary]=useState("");
  const [boardView,setBoardView]=useState<"register"|"date-report">("register");
  const [reportMode,setReportMode]=useState<"daily"|"monthly">("daily");
  const [reportDate,setReportDate]=useState(()=>breakdownDateInputValue());
  const [reportMonth,setReportMonth]=useState(()=>breakdownDateInputValue().slice(0,7));
  const [statusHistory,setStatusHistory]=useState<Record<string,{id:string;status:string;changed_at:string}[]>>({});
  useEffect(()=>{
    let cancelled=false;
    const ids=rows.map(r=>r.id).filter(Boolean);
    if(!ids.length){setStatusHistory({});return;}
    void (async()=>{
      const {data,error}=await supabase!.from("breakdown_status_history").select("id,breakdown_job_id,status,changed_at").in("breakdown_job_id",ids).order("changed_at",{ascending:true});
      if(cancelled)return;
      if(error){console.error("Could not load breakdown status timeline:",error.message);return;}
      const grouped:Record<string,{id:string;status:string;changed_at:string}[]>={};
      (data||[]).forEach((item:any)=>{(grouped[item.breakdown_job_id] ||= []).push({id:item.id,status:item.status,changed_at:item.changed_at});});
      setStatusHistory(grouped);
    })();
    return ()=>{cancelled=true;};
  },[rows]);
  const count=(test:(r:any)=>boolean)=>summaryRows.filter(test).length;
  const normalized=(r:any)=>String(r.status||"").trim().toLowerCase();
  const isCompleted=(r:any)=>!!r.completed_at||/^(completed|complete|done|closed)$/i.test(normalized(r));
  const active=count(r=>!isCompleted(r));
  const waiting=count(r=>/waiting for parts/.test(normalized(r))&&!isCompleted(r));
  const checking=count(r=>/check in progress|work in progress|in progress/.test(normalized(r))&&!isCompleted(r));
  const completed=count(isCompleted);
  const visibleFiltered=rows.filter(r=>{
    const status=normalized(r).replace(/\s+/g," ").trim();
    const selected=String(statusFilter||"all").toLowerCase().replace(/\s+/g," ").trim();
    const matchesStatus=selected==="all"||(selected==="open"?!isCompleted(r):status===selected);
    const haystack=[r.ptc_id,r.vehicle_type,r.source_site,r.complaint,r.remarks,r.problem_category,r.status].filter(Boolean).join(" ").toLowerCase();
    const matchesSearch=!search.trim()||haystack.includes(search.trim().toLowerCase());
    const matchesView=recordView==="history"?isCompleted(r):!isCompleted(r);
    return matchesStatus&&matchesSearch&&matchesView;
  });

  const issue=(r:any)=>{const raw=String(r.complaint||"");const summary=raw.match(/^Summary:\s*(.*)$/m)?.[1]?.trim()||"";const details=raw.replace(/^Summary:\s*.*(?:\n|$)/m,"").replace(/^Fault type:\s*.*(?:\n|$)/m,"").trim();return [summary,details].filter(Boolean).join(" — ")||"No problem description recorded";};
  const label=(r:any)=>String(r.status||"Open");
  const statusTone=(value:string)=>{
    const v=String(value||"").toLowerCase();
    if(/completed|done/.test(v))return "statusToneCompleted";
    if(/waiting for parts|waiting/.test(v))return "statusToneWaiting";
    if(/parts received/.test(v))return "statusToneReceived";
    if(/need to send/.test(v))return "statusToneNeedService";
    if(/sent service center|service center/.test(v))return "statusToneService";
    if(/send outside garage|outside garage/.test(v))return "statusToneOutside";
    if(/work in progress/.test(v))return "statusToneWork";
    if(/check in progress/.test(v))return "statusToneCheck";
    if(/detecting/.test(v))return "statusToneDetecting";
    if(/under investigation/.test(v))return "statusToneInvestigation";
    return "statusToneDefault";
  };

  const toLocalDateTime=(value:any)=>{
    if(!value)return "";
    const d=new Date(value);
    return Number.isNaN(d.getTime())?"":new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  };
  const openMetricEditor=(row:any,key:string)=>{
    if(!canManage)return;
    const entry=row.started_at||row.entry_time_text||"";
    const completedAt=row.completed_at||row.completed_time_text||"";
    setMetricEditor({row,key});
    if(key==="repair_time")setMetricDraft({start:toLocalDateTime(entry),end:toLocalDateTime(completedAt)});
    else if(key==="waiting_duration")setMetricDraft({start:toLocalDateTime(row.parts_ordered_at),end:toLocalDateTime(row.parts_received_at)});
    else if(key==="assigned_to")setMetricDraft({value:row.assigned_to||""});
    else {
      const field=key==="entry_time"?"started_at":key==="completed_time"?"completed_at":key==="parts_order_date"?"parts_ordered_at":"parts_received_at";
      setMetricDraft({value:toLocalDateTime(row[field])});
    }
  };
  const saveMetricEdit=async()=>{
    if(!canManage||!metricEditor||!supabase||metricSaving)return;
    const {row,key}=metricEditor;
    setMetricSaving(true);
    const iso=(v:string)=>v?new Date(v).toISOString():null;
    const update:any={};
    if(key==="repair_time"){update.started_at=iso(metricDraft.start||"");update.completed_at=iso(metricDraft.end||"");}
    else if(key==="waiting_duration"){update.parts_ordered_at=iso(metricDraft.start||"");update.parts_received_at=iso(metricDraft.end||"");}
    else if(key==="assigned_to")update.assigned_to=(metricDraft.value||"").trim()||null;
    else if(key==="entry_time")update.started_at=iso(metricDraft.value||"");
    else if(key==="completed_time")update.completed_at=iso(metricDraft.value||"");
    else if(key==="parts_order_date")update.parts_ordered_at=iso(metricDraft.value||"");
    else if(key==="parts_received_date")update.parts_received_at=iso(metricDraft.value||"");
    if((update.started_at&&update.completed_at&&new Date(update.completed_at)<new Date(update.started_at))||
       (update.parts_ordered_at&&update.parts_received_at&&new Date(update.parts_received_at)<new Date(update.parts_ordered_at))){
      window.alert("End date/time cannot be earlier than start date/time.");
      setMetricSaving(false);return;
    }
    const {error}=await supabase.from("breakdown_jobs").update(update).eq("id",row.id);
    if(error){window.alert("Could not save update: "+error.message);setMetricSaving(false);return;}
    await supabase.from("audit_logs").insert({user_id:profileUserId,action:"UPDATE",module:"breakdown_jobs",record_id:row.id,details:{changed_fields:Object.keys(update),source:"breakdown_timeline_editor",values:update}});
    setMetricEditor(null);setMetricDraft({});setMetricSaving(false);await onTimelineUpdated();
  };
  const metric=(row:any,key:string,title:string,value:any)=> <div className="breakdownMetricValue">
    <div><small>{title}</small><b>{value||"—"}</b></div>
    {canManage&&<button type="button" className="breakdownMetricEdit" title={"Edit "+title} aria-label={"Edit "+title} onClick={()=>openMetricEditor(row,key)}>✏️</button>}
    {metricEditor&&metricEditor.row.id===row.id&&metricEditor.key===key&&<div className="breakdownMetricEditor">
      {key==="repair_time"||key==="waiting_duration"?<><label>Start date &amp; time<input type="datetime-local" value={metricDraft.start||""} onChange={e=>setMetricDraft(p=>({...p,start:e.target.value}))}/></label><label>End date &amp; time<input type="datetime-local" value={metricDraft.end||""} onChange={e=>setMetricDraft(p=>({...p,end:e.target.value}))}/></label></>:key==="assigned_to"?<label>Assigned to<input value={metricDraft.value||""} onChange={e=>setMetricDraft(p=>({...p,value:e.target.value}))}/></label>:<label>{title}<input type="datetime-local" value={metricDraft.value||""} onChange={e=>setMetricDraft(p=>({...p,value:e.target.value}))}/></label>}
      <div><button type="button" disabled={metricSaving} onClick={()=>void saveMetricEdit()}>{metricSaving?"Saving...":"Save"}</button><button type="button" className="secondary" onClick={()=>setMetricEditor(null)}>Cancel</button></div>
    </div>}
  </div>;
  const statusOptions=["Detecting the issue","Check in Progress","Work in Progress","Waiting for Parts","Parts Received","Sent service center","Send outside garage","Need to send service center","Under Investigation","Completed"];
  const summaryCards=[
    {key:"total",label:"TOTAL RECORDS",icon:ClipboardList,rows:summaryRows},
    {key:"breakdowns",label:"ACTIVE BREAKDOWNS",icon:Wrench,rows:summaryRows.filter(r=>String(r.problem_category||"").toLowerCase().includes("breakdown")&&!isCompleted(r))},
    {key:"completed",label:"COMPLETED",icon:CheckCircle2,rows:summaryRows.filter(isCompleted)},
    {key:"open",label:"OPEN CASES",icon:AlertCircle,rows:summaryRows.filter(r=>!isCompleted(r))},
    {key:"waiting",label:"WAITING FOR PARTS",icon:Package,rows:summaryRows.filter(r=>/waiting for parts|waiting/.test(normalized(r)))},
    {key:"work",label:"WORK IN PROGRESS",icon:Cog,rows:summaryRows.filter(r=>/work in progress/.test(normalized(r)))},
    {key:"check",label:"CHECK IN PROGRESS",icon:Search,rows:summaryRows.filter(r=>/check in progress|detecting the issue|under investigation/.test(normalized(r)))},
    {key:"parts",label:"PARTS RECEIVED",icon:PackageCheck,rows:summaryRows.filter(r=>/parts received/.test(normalized(r)))},
    {key:"service",label:"SENT SERVICE CENTER",icon:Building2,rows:summaryRows.filter(r=>/service center|outside garage/.test(normalized(r)))}
  ];
  const selectedSummaryCard=summaryCards.find(card=>card.key===selectedSummary);

  const reportStartKey=reportMode==="daily"?reportDate:reportMonth+"-01";
  const reportEndKey=reportMode==="daily"?reportDate:(()=>{
    const [year,month]=reportMonth.split("-").map(Number);
    return reportMonth+"-"+String(new Date(year,month,0).getDate()).padStart(2,"0");
  })();
  const inReportRange=(key:string)=>Boolean(key&&reportStartKey&&reportEndKey&&key>=reportStartKey&&key<=reportEndKey);
  const reportDateOf=(row:any)=>breakdownDateKey(row.reported_date||row.started_at||row.entry_time_text);
  const closedDateOf=(row:any)=>isCompleted(row)?breakdownDateKey(row.completed_at||row.completed_time_text):"";
  const reportedInRange=summaryRows.filter(row=>inReportRange(reportDateOf(row)));
  const closedInRange=summaryRows.filter(row=>inReportRange(closedDateOf(row)));
  const reportDayKeys=reportMode==="daily"?[reportDate]:Array.from({length:Number(reportEndKey.slice(-2))},(_,index)=>reportMonth+"-"+String(index+1).padStart(2,"0"));
  const dailyReportRows=reportDayKeys.map(date=>{
    const reportedRows=summaryRows.filter(row=>reportDateOf(row)===date);
    return {date,reported:reportedRows.length,closedFromReports:reportedRows.filter(isCompleted).length,pending:reportedRows.filter(row=>!isCompleted(row)).length,closedOnDate:summaryRows.filter(row=>closedDateOf(row)===date).length};
  });
  const reportPeriodLabel=reportMode==="daily"?formatDate(reportDate):new Date(Number(reportMonth.slice(0,4)),Number(reportMonth.slice(5,7))-1,1).toLocaleDateString("en-GB",{month:"long",year:"numeric"});
  const reportedDateTimeLabel=(row:any)=>{
    const value=row.started_at||row.entry_time_text;
    if(value){const date=parseBreakdownDate(value);if(date)return formatDateTime(value);}
    const reported=row.reported_date||row.source_row?.["Date Reported"];
    return reported?formatDate(String(reported).slice(0,10)):"—";
  };
  const completionDateTimeLabel=(row:any)=>{
    const sourceValue=row.source_row?.["Completed Time"];
    const textValue=row.completed_time_text;
    const legacyDateOnly=!!row.source_file&&typeof sourceValue==="string"&&/^\d{4}-\d{2}-\d{2}(?:T00:00:00)?$/.test(sourceValue);
    if(legacyDateOnly)return formatDate(sourceValue.slice(0,10));
    if(typeof textValue==="string"&&/^\d{4}-\d{2}-\d{2}T00:00:00$/.test(textValue)&&row.source_file)return formatDate(textValue.slice(0,10));
    const value=row.completed_at||textValue;
    if(!value)return "—";
    const date=parseBreakdownDate(value);
    if(!date)return String(value);
    return formatDateTime(value);
  };
  const completedIncidentRows=[...closedInRange].sort((a,b)=>closedDateOf(b).localeCompare(closedDateOf(a)));
  const additionalCompletedIncidentRows=completedIncidentRows.filter(row=>{const reportedKey=reportDateOf(row);return Boolean(reportedKey&&reportedKey<reportStartKey);});

  const exportBreakdownReport=(format:"word"|"excel")=>{
    const escapeHtml=(value:any)=>String(value??"—").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
    const statusColors=(value:string)=>{
      const tone=statusTone(value);
      const colors:Record<string,{bg:string;color:string}>={
        statusToneCompleted:{bg:"#dcfce7",color:"#166534"},
        statusToneWaiting:{bg:"#fef3c7",color:"#92400e"},
        statusToneReceived:{bg:"#cffafe",color:"#0e7490"},
        statusToneNeedService:{bg:"#fee2e2",color:"#b91c1c"},
        statusToneService:{bg:"#ede9fe",color:"#6d28d9"},
        statusToneOutside:{bg:"#fce7f3",color:"#be185d"},
        statusToneWork:{bg:"#ffedd5",color:"#c2410c"},
        statusToneCheck:{bg:"#dbeafe",color:"#1d4ed8"},
        statusToneDetecting:{bg:"#e0e7ff",color:"#4338ca"},
        statusToneInvestigation:{bg:"#f3e8ff",color:"#7e22ce"},
        statusToneDefault:{bg:"#f1f5f9",color:"#334155"}
      };
      return colors[tone]||colors.statusToneDefault;
    };
    const table=(tableHeaders:string[],bodyRows:string)=>'<table><thead><tr>'+tableHeaders.map(h=>'<th>'+escapeHtml(h)+'</th>').join("")+'</tr></thead><tbody>'+bodyRows+'</tbody></table>';
    const reportedRows=[...reportedInRange].sort((a,b)=>reportDateOf(b).localeCompare(reportDateOf(a)));
    const incidentTable=table(["Reported Date & Time","Vehicle ID","Vehicle / Equipment","Site","Breakdown Reason","Current Status","Completed Date & Time","Repair Duration","Parts Order Date","Parts Received Date","Parts Waiting Duration"],reportedRows.map(row=>{
      const tone=statusColors(label(row));
      return '<tr><td>'+escapeHtml(reportedDateTimeLabel(row))+'</td><td><b>'+escapeHtml(row.ptc_id||"—")+'</b></td><td>'+escapeHtml(row.vehicle_type||"—")+'</td><td>'+escapeHtml(row.source_site||"—")+'</td><td>'+escapeHtml(issue(row))+'</td><td><span class="status" style="background:'+tone.bg+';color:'+tone.color+'">'+escapeHtml(label(row))+'</span></td><td>'+escapeHtml(isCompleted(row)?completionDateTimeLabel(row):"—")+'</td><td><b>'+escapeHtml(breakdownRepairDuration(row,clockNow))+'</b>'+(isCompleted(row)?"":'<br><small>Live elapsed</small>')+'</td><td>'+escapeHtml(row.parts_ordered_at?formatDateTime(row.parts_ordered_at):"—")+'</td><td>'+escapeHtml(row.parts_received_at?formatDateTime(row.parts_received_at):"—")+'</td><td>'+escapeHtml(breakdownPartsWaitingDuration(row,clockNow))+'</td></tr>';
    }).join(""));
    const completionTable=table(["PTC ID","Vehicle / Equipment","Site","Breakdown Reason","Reported Date & Time","Completed Date & Time","Repair Duration","Parts Order Date","Parts Received Date","Parts Waiting Duration"],additionalCompletedIncidentRows.map(row=>'<tr><td><b>'+escapeHtml(row.ptc_id||"—")+'</b></td><td>'+escapeHtml(row.vehicle_type||"—")+'</td><td>'+escapeHtml(row.source_site||"—")+'</td><td>'+escapeHtml(issue(row))+'</td><td>'+escapeHtml(reportedDateTimeLabel(row))+'</td><td><b>'+escapeHtml(completionDateTimeLabel(row))+'</b></td><td><b>'+escapeHtml(breakdownRepairDuration(row,clockNow))+'</b></td><td>'+escapeHtml(row.parts_ordered_at?formatDateTime(row.parts_ordered_at):"—")+'</td><td>'+escapeHtml(row.parts_received_at?formatDateTime(row.parts_received_at):"—")+'</td><td>'+escapeHtml(breakdownPartsWaitingDuration(row,clockNow))+'</td></tr>').join(""));
    const dailyTable=reportMode==="monthly"?table(["Date","New Breakdowns","Repaired","Still Pending","Total Completed That Day"],dailyReportRows.map(day=>'<tr><td><b>'+escapeHtml(formatDate(day.date))+'</b></td><td>'+day.reported+'</td><td>'+day.closedFromReports+'</td><td style="background:'+(day.pending?"#fef3c7":"#dcfce7")+';color:'+(day.pending?"#92400e":"#166534")+'"><b>'+day.pending+'</b></td><td>'+day.closedOnDate+'</td></tr>').join("")):"";
    const stats=[
      ["BREAKDOWNS REPORTED",reportedInRange.length,"Vehicles reported in "+(reportMode==="daily"?"this date":"this month")],
      ["REPAIRED",reportedInRange.filter(isCompleted).length,"Reported incidents now completed"],
      ["STILL PENDING",reportedInRange.filter(row=>!isCompleted(row)).length,"Reported incidents not completed yet"],
      ["TOTAL REPAIRS COMPLETED",closedInRange.length,"All completions in this period, including older reports"]
    ];
    const title=reportMode==="daily"?"Daily Breakdown Result":"Monthly Breakdown Result";
    const filePeriod=reportMode==="daily"?reportDate:reportMonth;
    const docTitle="PTC Garage — Breakdown Performance Report";
    const html='<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+docTitle+'</title><style>'+
      'body{font-family:Arial,sans-serif;color:#172b43;margin:24px;font-size:10pt}h1{font-size:22pt;color:#123b5d;margin:0 0 5px}h2{font-size:14pt;color:#123b5d;margin:24px 0 8px}p{color:#64748b;margin:4px 0 14px}.banner{background:#123b5d;color:#fff;padding:14px 18px;border-radius:8px;margin:18px 0}.banner strong{font-size:15pt}.banner span{float:right;font-weight:bold}.stats{width:100%;border-collapse:separate;border-spacing:8px 0;margin:14px 0 20px}.stats td{width:25%;padding:12px;background:#edf4fa;border:1px solid #d5e2ee;border-radius:7px}.stats small{display:block;color:#526b80;font-size:8pt;font-weight:bold}.stats b{display:block;font-size:22pt;color:#123b5d;margin:5px 0}.stats span{font-size:8pt;color:#64748b}table{width:100%;border-collapse:collapse;margin:8px 0 18px;table-layout:auto}th{background:#123b5d;color:#fff;font-weight:bold;text-align:left;padding:9px 7px;border:1px solid #d6e0e8}td{padding:8px 7px;border:1px solid #d6e0e8;vertical-align:top}tbody tr:nth-child(even){background:#f4f8fb}.status{display:inline-block;padding:4px 7px;border-radius:12px;font-weight:bold;font-size:8pt}small{color:#64748b}.note{background:#f1f5f9;border-left:4px solid #0d9488;padding:10px 12px;margin-top:18px;color:#475569}.subtitle{color:#64748b;font-size:9pt}.footer{margin-top:20px;color:#64748b;font-size:8pt;border-top:1px solid #d6e0e8;padding-top:8px}@page{size:landscape;margin:12mm}</style></head><body>'+
      '<h1>PTC GARAGE</h1><p class="subtitle">BREAKDOWN MANAGEMENT · MANAGEMENT OVERVIEW</p><div class="banner"><strong>'+title+'</strong><span>'+escapeHtml(reportPeriodLabel)+'</span></div>'+
      '<table class="stats"><tr>'+stats.map(x=>'<td><small>'+x[0]+'</small><b>'+x[1]+'</b><span>'+escapeHtml(x[2])+'</span></td>').join("")+'</tr></table>'+
      (reportMode==="monthly"?'<h2>Day-by-Day Performance</h2><p>Daily results for '+escapeHtml(reportPeriodLabel)+'.</p>'+dailyTable:"")+
      '<h2>Vehicle-wise Incident Details</h2><p>Every incident first reported in the selected period.</p>'+incidentTable+
      '<h2>Additional Repairs Completed (Earlier Reported)</h2><p>Only incidents reported before the selected period and completed during it. Same-period reports are already listed above.</p>'+completionTable+
      '<div class="note"><b>How to read this report:</b> Repaired and Still Pending refer to incidents first reported during the selected date or month. Total Repairs Completed includes all incidents completed during the selected period. The additional repairs register lists only earlier-reported incidents, so same-period completions are not repeated.</div>'+ 
      '<div class="footer">Generated from PTC Garage Management · '+escapeHtml(new Date().toLocaleString("en-GB"))+'</div></body></html>';
    const mime=format==="word"?"application/msword;charset=utf-8":"application/vnd.ms-excel;charset=utf-8";
    const extension=format==="word"?"doc":"xls";
    const filename="PTC-Breakdown-Report-"+filePeriod+"."+extension;
    const blob=new Blob(["\ufeff",html],{type:mime});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1500);
  };


  const exportSummaryCard=async(card:any,format:"word"|"excel")=>{
    const escapeHtml=(value:any)=>String(value??"—").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
    const rows=[...card.rows].sort((a:any,b:any)=>reportDateOf(b).localeCompare(reportDateOf(a)));
    const headers=["PTC ID","Vehicle / Equipment","Site","Category","Breakdown Reason","Status","Priority","Assigned To","Reported Date & Time","Completed Date & Time","Repair Duration","Parts Order Date","Parts Received Date","Waiting Days","Remarks"];
    const title=card.label==="OPEN CASES"?"Open Breakdown Cases":card.label==="ACTIVE BREAKDOWNS"?"Active Breakdown Cases":card.label;
    const getValues=(row:any)=>[row.ptc_id,row.vehicle_type,row.source_site||siteName(row.site_id),row.problem_category,issue(row),label(row),row.priority,row.assigned_to,reportedDateTimeLabel(row),isCompleted(row)?completionDateTimeLabel(row):"—",breakdownRepairDuration(row,clockNow),row.parts_ordered_at?formatDateTime(row.parts_ordered_at):"—",row.parts_received_at?formatDateTime(row.parts_received_at):"—",breakdownPartsWaitingDuration(row,clockNow),row.remarks];
    const data=rows.map(getValues);
    const slug=card.key==="open"?"Open-Cases":"Active-Breakdowns";
    const filename="PTC-"+slug+"-"+new Date().toISOString().slice(0,10);
    if(format==="excel"){
      const XLSX=await import("xlsx");
      const sheet=XLSX.utils.aoa_to_sheet([headers,...data]);
      sheet["!cols"]=[{wch:13},{wch:20},{wch:16},{wch:16},{wch:38},{wch:19},{wch:12},{wch:20},{wch:21},{wch:21},{wch:18},{wch:19},{wch:19},{wch:14},{wch:38}];
      sheet["!rows"]=[{hpt:30},...data.map((values:any[])=>({hpt:Math.min(120,Math.max(24,...values.map(v=>String(v??"").length/5)))}))];
      sheet["!autofilter"]={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:Math.max(0,data.length),c:headers.length-1}})};
      const workbook=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook,sheet,"Breakdown Cases");
      workbook.Props={Title:title,Subject:"PTC Garage Breakdown Report",Author:"PTC Garage"};
      XLSX.writeFile(workbook,filename+".xlsx",{compression:true});
      return;
    }
    // Preserve the original spreadsheet-like report table in Word; use a wide page,
    // explicit column sizing and wrapping so long text expands the row instead of clipping.
    const widths=[4,7,5,5,12,6,4,6,8,8,7,7,7,5,9];
    const colgroup="<colgroup>"+widths.map(w=>'<col style="width:'+w+'%">').join("")+"</colgroup>";
    const wordRows=data.map((values:any[])=>"<tr>"+values.map((value:any,index:number)=>'<td class="'+(index===5?"status":"")+'">'+escapeHtml(value)+'</td>').join("")+"</tr>").join("");
    const table='<table class="report">'+colgroup+'<thead><tr>'+headers.map(h=>"<th>"+escapeHtml(h)+"</th>").join("")+"</tr></thead><tbody>"+wordRows+"</tbody></table>";
    const html='<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+escapeHtml(title)+'</title><style>'+
      'html,body{font-family:Arial,sans-serif;color:#172b43;margin:0;padding:0;font-size:7pt}h1{font-size:18pt;color:#123b5d;margin:0 0 3px}.sub{font-size:8pt;color:#64748b;margin:0 0 10px}.banner{background:#123b5d;color:#fff;padding:8px 12px;margin:10px 0}.count{font-size:12pt;font-weight:bold;color:#123b5d;margin:10px 0}'+
      '.report{width:100%;border-collapse:collapse;table-layout:fixed;mso-table-layout-alt:fixed}.report thead{display:table-header-group}.report tr{page-break-inside:avoid;break-inside:avoid}.report th,.report td{border:1px solid #cbd5e1;padding:4px 3px;text-align:left;vertical-align:top;white-space:normal;word-wrap:break-word;overflow-wrap:anywhere;word-break:break-word;line-height:1.2}.report th{background:#123b5d;color:#fff;font-weight:bold}.report tbody tr:nth-child(even){background:#f1f6fa}.report td.status{font-weight:bold;color:#14532d}.footer{font-size:7pt;color:#64748b;border-top:1px solid #cbd5e1;margin-top:10px;padding-top:6px}'+
      '@page{size:A3 landscape;margin:9mm}table{mso-table-lspace:0pt;mso-table-rspace:0pt}'+
      '</style></head><body><h1>PTC GARAGE</h1><p class="sub">BREAKDOWN MANAGEMENT · '+escapeHtml(title.toUpperCase())+'</p><div class="banner"><b>'+escapeHtml(title)+'</b></div><div class="count">Total Records: '+rows.length+'</div>'+table+'<div class="footer">Generated from PTC Garage Management · '+escapeHtml(new Date().toLocaleString("en-GB"))+'</div></body></html>';
    const blob=new Blob(["\\ufeff",html],{type:"application/msword;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");link.href=url;link.download=filename+".doc";document.body.appendChild(link);link.click();link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),5000);
  };

  return <div className="breakdownBoard">
    <div className="breakdownBoardIntro"><div><span className="breakdownBoardEyebrow">WORKSHOP CONTROL</span><p>Track each reported incident from initial check through repair completion.</p></div><div className="breakdownBoardLive"><i/> Breakdown register</div></div>
    <div className="breakdownBoardModeTabs" role="tablist" aria-label="Breakdown workspace views">
      <button type="button" role="tab" aria-selected={boardView==="register"} className={boardView==="register"?"active":""} onClick={()=>setBoardView("register")}>Breakdown Register</button>
      <button type="button" role="tab" aria-selected={boardView==="date-report"} className={boardView==="date-report"?"active":""} onClick={()=>setBoardView("date-report")}>Date-wise Report</button>
    </div>
    {boardView==="date-report"?<section className="breakdownDailyReport">
      <div className="breakdownDailyReportHeading">
        <div><span className="breakdownBoardEyebrow">MANAGEMENT OVERVIEW</span><h3>Breakdown Performance Report</h3><p>See how many vehicles reported breakdowns, how many are repaired and how many still need attention.</p></div>
        <div className="breakdownDailyReportControls">
          <div className="breakdownReportModeSwitch" role="group" aria-label="Report period">
            <button type="button" className={reportMode==="daily"?"active":""} aria-pressed={reportMode==="daily"} onClick={()=>setReportMode("daily")}>Daily</button>
            <button type="button" className={reportMode==="monthly"?"active":""} aria-pressed={reportMode==="monthly"} onClick={()=>setReportMode("monthly")}>Monthly</button>
          </div>
          <div className="breakdownDailyReportFilters">
            {reportMode==="daily"?<label>Choose date<input type="date" value={reportDate} onChange={e=>setReportDate(e.target.value||breakdownDateInputValue())}/></label>:<label>Choose month<input type="month" value={reportMonth} onChange={e=>setReportMonth(e.target.value||breakdownDateInputValue().slice(0,7))}/></label>}
          </div>
        </div>
      </div>
      <div className="breakdownReportPeriodBanner"><strong>{reportMode==="daily"?"Daily Breakdown Result":"Monthly Breakdown Result"}</strong><span>{reportPeriodLabel}</span></div>
      <div className="breakdownReportExportActions" style={{display:"flex",justifyContent:"flex-end",gap:9,flexWrap:"wrap",margin:"0 0 14px"}}>
        <button type="button" className="secondaryBtn" onClick={()=>exportBreakdownReport("word")}>⬇ Export Word</button>
        <button type="button" className="primaryBtn" onClick={()=>exportBreakdownReport("excel")}>⬇ Export Excel</button>
      </div>
      <div className="breakdownDailyReportStats">
        <article className="breakdownDailyReportStat"><small>BREAKDOWNS REPORTED</small><strong>{reportedInRange.length}</strong><span>Vehicles reported in {reportMode==="daily"?"this date":"this month"}</span></article>
        <article className="breakdownDailyReportStat"><small>REPAIRED</small><strong>{reportedInRange.filter(isCompleted).length}</strong><span>These reported breakdowns are now completed</span></article>
        <article className="breakdownDailyReportStat"><small>STILL PENDING</small><strong>{reportedInRange.filter(row=>!isCompleted(row)).length}</strong><span>These reported breakdowns are not completed yet</span></article>
        <article className="breakdownDailyReportStat"><small>TOTAL REPAIRS COMPLETED</small><strong>{closedInRange.length}</strong><span>All breakdowns completed in this period, including older reports</span></article>
      </div>
      {reportMode==="monthly"&&<div className="breakdownMonthlyDailySection">
        <div className="breakdownReportDetailsHeading"><div><span className="breakdownBoardEyebrow">DAY-BY-DAY PERFORMANCE</span><h4>Daily Results — {reportPeriodLabel}</h4><p>Each date shows new breakdowns reported and their current repair status.</p></div></div>
        <div className="breakdownDailyReportTableWrap"><table><thead><tr><th>Date</th><th>New Breakdowns</th><th>Repaired</th><th>Still Pending</th><th>Total Completed That Day</th></tr></thead><tbody>{dailyReportRows.map(day=><tr key={day.date}><td><strong>{formatDate(day.date)}</strong></td><td>{day.reported}</td><td>{day.closedFromReports}</td><td><span className={day.pending?"breakdownDailyPending":"breakdownDailyZero"}>{day.pending}</span></td><td>{day.closedOnDate}</td></tr>)}</tbody></table></div>
      </div>}
      <div className="breakdownReportDetails">
        <div className="breakdownReportDetailsHeading"><div><span className="breakdownBoardEyebrow">VEHICLE-WISE INCIDENT DETAILS</span><h4>{reportMode==="daily"?"Breakdowns Reported on "+reportPeriodLabel:"Breakdown Register — "+reportPeriodLabel}</h4><p>Every incident is listed with its vehicle, site, recorded Problem / Open Reason and current repair status.</p></div><span className="breakdownReportDetailsCount">{reportedInRange.length} records</span></div>
        {reportedInRange.length?<div className="breakdownReportDetailsTableWrap"><table><thead><tr><th>Reported Date &amp; Time</th><th>Vehicle ID</th><th>Vehicle / Equipment</th><th>Site</th><th>Breakdown Reason</th><th>Current Status</th><th>Completed Date &amp; Time</th><th>Repair Duration</th><th>Parts Order Date</th><th>Parts Received Date</th><th>Parts Waiting Duration</th></tr></thead><tbody>{[...reportedInRange].sort((a,b)=>reportDateOf(b).localeCompare(reportDateOf(a))).map((row:any)=><tr key={row.id}><td><strong>{reportedDateTimeLabel(row)}</strong></td><td><span className="ptcIdTag">{row.ptc_id||"—"}</span></td><td>{row.vehicle_type||"—"}</td><td>{row.source_site||"—"}</td><td className="breakdownReportReason">{issue(row)}</td><td><span className={"breakdownReportStatus "+statusTone(label(row))}>{label(row)}</span></td><td>{isCompleted(row)?completionDateTimeLabel(row):"—"}</td><td><strong>{breakdownRepairDuration(row,clockNow)}</strong>{!isCompleted(row)&&<small style={{display:"block",color:"#64748b"}}>Live elapsed</small>}</td><td>{row.parts_ordered_at?formatDateTime(row.parts_ordered_at):"—"}</td><td>{row.parts_received_at?formatDateTime(row.parts_received_at):"—"}</td><td>{breakdownPartsWaitingDuration(row,clockNow)}</td></tr>)}</tbody></table></div>:<div className="breakdownDailyReportEmpty">No breakdowns were reported during this selected period.</div>}
      </div>
      <div className="breakdownReportDetails">
        <div className="breakdownReportDetailsHeading"><div><span className="breakdownBoardEyebrow">ADDITIONAL REPAIRS COMPLETED</span><h4>Earlier Reported — Completed {reportMode==="daily"?"on "+reportPeriodLabel:"in "+reportPeriodLabel}</h4><p>Only breakdowns reported before the selected period and completed during it. Same-period reports are already shown in the incident details above.</p></div><span className="breakdownReportDetailsCount">{additionalCompletedIncidentRows.length} completed</span></div>
        {additionalCompletedIncidentRows.length?<div className="breakdownReportDetailsTableWrap"><table><thead><tr><th>PTC ID</th><th>Vehicle / Equipment</th><th>Site</th><th>Breakdown Reason</th><th>Reported Date &amp; Time</th><th>Completed Date &amp; Time</th><th>Repair Duration</th><th>Parts Order Date</th><th>Parts Received Date</th><th>Parts Waiting Duration</th></tr></thead><tbody>{additionalCompletedIncidentRows.map((row:any)=><tr key={"additional-completed-"+row.id}><td><span className="ptcIdTag">{row.ptc_id||"—"}</span></td><td>{row.vehicle_type||"—"}</td><td>{row.source_site||"—"}</td><td className="breakdownReportReason">{issue(row)}</td><td>{reportedDateTimeLabel(row)}</td><td><strong>{completionDateTimeLabel(row)}</strong></td><td><strong>{breakdownRepairDuration(row,clockNow)}</strong></td><td>{row.parts_ordered_at?formatDateTime(row.parts_ordered_at):"—"}</td><td>{row.parts_received_at?formatDateTime(row.parts_received_at):"—"}</td><td>{breakdownPartsWaitingDuration(row,clockNow)}</td></tr>)}</tbody></table></div>:<div className="breakdownDailyReportEmpty">No earlier-reported breakdowns were completed during this selected period.</div>}
      </div>
      <p className="breakdownDailyReportNote"><b>How to read this report:</b> Repaired and Still Pending refer to incidents first reported during the selected date or month. Total Repairs Completed also includes older incidents completed during the selected period. Site selection above filters every figure and record.</p></section>:<>
    <section className="breakdownSummaryPanel">
      <div className="breakdownSummaryHeading"><div><h3>Breakdown Summary</h3><p>Select a card to see matching breakdown records.</p></div>{selectedSummaryCard&&<button type="button" onClick={()=>setSelectedSummary("")}>Clear selection</button>}</div>
      <div className="breakdownSummaryCards">
        {summaryCards.map((card,index)=><button type="button" key={card.key} className="breakdownSummaryCard" data-tone={index%9} aria-pressed={selectedSummary===card.key} onClick={()=>setSelectedSummary(selectedSummary===card.key?"":card.key)}>
          <span className="breakdownSummaryCardLabel"><card.icon size={19} strokeWidth={2.1} aria-hidden="true" />{card.label}</span><strong>{card.rows.length}</strong><small>View matching records</small>
        </button>)}
      </div>
      {selectedSummaryCard&&<div className="breakdownSummaryResults"><div className="breakdownSummaryHeading"><h4>{selectedSummaryCard.label} — Matching Records ({selectedSummaryCard.rows.length})</h4>{["open","breakdowns"].includes(selectedSummaryCard.key)&&<div className="breakdownReportExportActions" style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" className="secondaryBtn" onClick={()=>exportSummaryCard(selectedSummaryCard,"word")}>⬇ Export Word</button><button type="button" className="primaryBtn" onClick={()=>exportSummaryCard(selectedSummaryCard,"excel")}>⬇ Export Excel</button></div>}</div>
        {selectedSummaryCard.rows.length?<div className="breakdownSummaryTableWrap"><table><thead><tr><th>PTC ID</th><th>Site</th><th>Category</th><th>Problem</th><th>Status</th><th>Priority</th><th>Assigned To</th><th>Reported Date</th><th>Remarks</th></tr></thead><tbody>{selectedSummaryCard.rows.map((r:any)=><tr key={r.id}><td>{r.ptc_id||"—"}</td><td>{r.source_site||siteName(r.site_id)}</td><td>{r.problem_category||"—"}</td><td>{issue(r)}</td><td>{r.status||"—"}</td><td>{r.priority||"—"}</td><td>{r.assigned_to||"—"}</td><td>{r.reported_date||r.created_at?.slice(0,10)||"—"}</td><td>{r.remarks||"—"}</td></tr>)}</tbody></table></div>:<p className="breakdownSummaryEmpty">No records match this card.</p>}
      </div>}
    </section>
    <div className="breakdownBoardToolbar">
      <div className="breakdownBoardTabs" role="tablist" aria-label="Breakdown records">
        <button type="button" role="tab" aria-selected={recordView==="active"} className={recordView==="active"?"active":""} onClick={()=>setRecordView("active")}>Active Breakdowns <b>{active}</b></button>
        <button type="button" role="tab" aria-selected={recordView==="history"} className={recordView==="history"?"active":""} onClick={()=>setRecordView("history")}>Breakdown History <b>{completed}</b></button>
      </div>
      <input aria-label="Search breakdown details" placeholder="Search PTC ID, vehicle, site or problem..." value={search} onChange={e=>setSearch(e.target.value)}/>
      <select aria-label="Filter breakdown details" value={statusFilter} onChange={e=>{const next=e.target.value;setStatusFilter(next);if(/^(completed|done)$/i.test(next))setRecordView("history");else if(next!=="all")setRecordView("active");}}>
        <option value="all">All breakdowns</option><option value="open">Active jobs</option>{Array.from(new Set(rows.map(r=>String(r.status||"").trim()).filter(Boolean))).sort().map(v=><option key={v} value={v}>{v}</option>)}
      </select>
      <div className="breakdownViewToggle" role="group" aria-label="Breakdown record layout">
        <button type="button" className={layoutView==="cards"?"active":""} aria-pressed={layoutView==="cards"} title="Card view" onClick={()=>setLayoutView("cards")}><LayoutGrid size={16}/> <span>Cards</span></button>
        <button type="button" className={layoutView==="compact"?"active":""} aria-pressed={layoutView==="compact"} title="Compact list view" onClick={()=>setLayoutView("compact")}><List size={16}/> <span>List</span></button>
        <button type="button" className={layoutView==="table"?"active":""} aria-pressed={layoutView==="table"} title="Table view" onClick={()=>setLayoutView("table")}><Table2 size={16}/> <span>Table</span></button>
      </div>
      <span>{visibleFiltered.length} {recordView==="history"?"completed record":"active breakdown"}{visibleFiltered.length===1?"":"s"} shown</span>
    </div>
    {loading?<div className="breakdownEmpty">Loading breakdown jobs...</div>:visibleFiltered.length===0?<div className="breakdownEmpty"><b>{recordView==="history"?"No completed breakdowns yet":rows.length?"No active breakdowns match your search":"No breakdown details yet"}</b><span>{recordView==="history"?"Completed breakdowns will appear here automatically.":rows.length?"Try another search or status filter.":"Add a breakdown here when a WhatsApp group update is received."}</span></div>:layoutView==="table"?
      <div className="breakdownTableWrap"><table className="breakdownRecordsTable"><thead><tr><th>PTC ID</th><th>Site</th><th>Vehicle / Equipment</th><th>Category</th><th>Problem</th><th>Priority</th><th>Status</th><th>Reported Date</th><th>Entry time</th><th>Completed Time</th><th>Repair Time</th><th>Parts order Date</th><th>Parts Received Date</th><th>Waiting Day for parts</th><th>Assigned To</th><th>Remarks</th><th>Actions</th></tr></thead><tbody>{visibleFiltered.map(row=>{const timeline=statusHistory[row.id]?.length?statusHistory[row.id]:[{id:"current-"+row.id,status:label(row),changed_at:row.updated_at||row.created_at||""}];return <tr key={row.id}><td><strong>{row.ptc_id||"—"}</strong></td><td>{row.source_site||siteName(row.site_id)}</td><td>{row.vehicle_type||"Vehicle"}</td><td>{row.problem_category||"Breakdown"}</td><td className="breakdownTableProblem">{issue(row)}</td><td>{row.priority||"—"}</td><td><span className={"breakdownStatus "+statusTone(label(row))}>{label(row)}</span></td><td>{row.reported_date?formatDate(row.reported_date):"—"}</td><td>{metric(row,"entry_time","Entry time",row.started_at?formatDateTime(row.started_at):(row.entry_time_text?formatDateTime(row.entry_time_text):"—"))}</td><td>{metric(row,"completed_time","Completed Time",row.completed_at?formatDateTime(row.completed_at):(row.completed_time_text?formatDateTime(row.completed_time_text):"—"))}</td><td>{metric(row,"repair_time","Repair Time",breakdownRepairDuration(row))}</td><td>{metric(row,"parts_order_date","Parts order Date",row.parts_ordered_at?formatDateTime(row.parts_ordered_at):(row.parts_order_date_text||"—"))}</td><td>{metric(row,"parts_received_date","Parts Received Date",row.parts_received_at?formatDateTime(row.parts_received_at):(row.parts_received_date_text||"—"))}</td><td>{metric(row,"waiting_duration","Waiting Day for parts",breakdownPartsWaitingDuration(row,clockNow))}</td><td>{metric(row,"assigned_to","Assigned to",row.assigned_to||"—")}</td><td className="breakdownTableProblem">{row.remarks||"—"}</td><td><div className="breakdownTableActions">{canManage&&<><select className={"breakdownStatusSelect "+statusTone(pendingStatuses[row.id]??label(row))} aria-label={"Vehicle status for "+(row.ptc_id||"breakdown job")} value={pendingStatuses[row.id]??label(row)} onChange={e=>setPendingStatuses(p=>({...p,[row.id]:e.target.value}))}>{statusOptions.map(v=><option className={statusTone(v)} key={v}>{v}</option>)}</select><button type="button" disabled={statusSaving||((pendingStatuses[row.id]??label(row))===label(row))} onClick={()=>onStatusUpdate(row,pendingStatuses[row.id]??label(row))}>Save</button><button type="button" onClick={()=>onEdit(row)}>Edit</button>{isAdmin&&<button type="button" onClick={()=>onDelete(row)}>Delete</button>}</>}</div></td></tr>})}</tbody></table></div>:
      <div className={"breakdownJobList"+(layoutView==="compact"?" compact":"")}>{visibleFiltered.map(row=>{const timeline=statusHistory[row.id]?.length?statusHistory[row.id]:[{id:"current-"+row.id,status:label(row),changed_at:row.updated_at||row.created_at||""}];const linked=Boolean(row.source_vehicle_visit_id);const done=/completed|done/i.test(label(row));return <article className="breakdownJob" key={row.id}>
        <div className="breakdownJobTop"><div className="breakdownVehicleIdentity"><div className="breakdownAssetHeading">{(()=>{const rawId=String(row.ptc_id||"PTC ID not recorded").trim();const fleet=String(row.source_row?.["Asset Fleet Category"]||row.source_row?.["Asset Type"]||"").toUpperCase();const fallback=String(row.vehicle_type||"").replace(/^(HEAVY VEHICLE|LIGHT VEHICLE|MACHINE|TRAILER|TRUCK)\s*[·-]\s*/i,"").trim();const type=(fleet||fallback).replace(/\bHEAVY VEHICLE\b|\bLIGHT VEHICLE\b|\bHEAVY\b|\bLIGHT\b|\bMACHINE\b/g,"").replace(/\bFORLAND CRAIN\b/g,"FORLAND CRANE").replace(/\bTRAILER, TRUCK\b/g,"TRUCK / TRAILER").trim();const suffix=/\bTRUCK\b/.test(type)&&!/TRAILER/.test(type)?"-TR":/\bTRAILER\b/.test(type)&&!/TRUCK/.test(type)?"-TP":"";const displayId=suffix&&!/(?:-TR|-TP)$/i.test(rawId)?rawId+suffix:rawId;const displayType=type?type.split(/[,/]/).map((v:string)=>v.trim().toLowerCase().replace(/\b\w/g,(c:string)=>c.toUpperCase())).join(" / "):"Vehicle";const location=String(row.source_site||siteName(row.site_id)||"Site not recorded").trim().toUpperCase();return <><span className="breakdownPtc">{displayId}</span><h3>{displayType}</h3><span className="breakdownLocation">{location}</span></>;})()}</div><small>{[row.reported_date?formatDate(row.reported_date):"",row.problem_category||"Breakdown",row.priority?row.priority+" priority":""].filter(Boolean).join(" · ")}</small></div><span className={"breakdownStatus "+statusTone(label(row))}>{label(row)}</span></div>
        <div className="breakdownIssue"><span>REPORTED PROBLEM</span><p>{issue(row)}</p></div>
        {row.remarks&&<div className="breakdownIssue"><span>REMARKS</span><p>{row.remarks}</p></div>}
        <div className="breakdownProgress" aria-label="Status history timeline">{timeline.map((item,i)=><div className={"breakdownProgressStep reached"+(i===timeline.length-1?" current":"")} key={item.id}><i>{i+1}</i><span>{item.status}</span><small>{i===0?(row.reported_date?formatDate(row.reported_date):""):(item.changed_at?formatDateTime(item.changed_at):"")}</small></div>)}</div>
        <div className="breakdownJobFoot"><div className="breakdownJobMeta">{metric(row,"entry_time","Entry time",row.started_at?formatDateTime(row.started_at):(row.entry_time_text?formatDateTime(row.entry_time_text):"—"))}{metric(row,"completed_time","Completed Time",row.completed_at?formatDateTime(row.completed_at):(row.completed_time_text?formatDateTime(row.completed_time_text):"—"))}{metric(row,"repair_time","Repair Time",breakdownRepairDuration(row))}{metric(row,"parts_order_date","Parts order Date",row.parts_ordered_at?formatDateTime(row.parts_ordered_at):(row.parts_order_date_text||"—"))}{metric(row,"parts_received_date","Parts Received Date",row.parts_received_at?formatDateTime(row.parts_received_at):(row.parts_received_date_text||"—"))}{metric(row,"waiting_duration","Waiting Day for parts",breakdownPartsWaitingDuration(row,clockNow))}{metric(row,"assigned_to","Assigned to",row.assigned_to||"—")}</div>
          {canManage?<div className="breakdownAdminActions"><label className="breakdownStatusControl"><span>Vehicle Status</span><select className={"breakdownStatusSelect "+statusTone(pendingStatuses[row.id]??label(row))} aria-label={"Vehicle status for "+(row.ptc_id||"breakdown job")} value={pendingStatuses[row.id]??label(row)} onChange={e=>setPendingStatuses(p=>({...p,[row.id]:e.target.value}))}>{statusOptions.map(v=><option className={statusTone(v)} key={v}>{v}</option>)}</select></label><button type="button" className="breakdownUpdateBtn" disabled={statusSaving||((pendingStatuses[row.id]??label(row))===label(row))} onClick={()=>onStatusUpdate(row,pendingStatuses[row.id]??label(row))}>{statusSaving?"Saving...":"Save vehicle status"}</button><button type="button" className="breakdownUpdateBtn secondary" title="Enter a custom vehicle status" aria-label="Edit custom vehicle status" onClick={()=>{setCustomStatusOpen(p=>({...p,[row.id]:!p[row.id]}));setCustomStatusDraft(p=>({...p,[row.id]:p[row.id]??label(row)}));}}>✏️</button>{customStatusOpen[row.id]&&<label className="breakdownStatusControl"><span>Custom status</span><input aria-label="Custom vehicle status" value={customStatusDraft[row.id]??""} onChange={e=>setCustomStatusDraft(p=>({...p,[row.id]:e.target.value}))} placeholder="Enter another status"/></label>}{customStatusOpen[row.id]&&<button type="button" className="breakdownUpdateBtn" disabled={statusSaving||!(customStatusDraft[row.id]||"").trim()} onClick={()=>{const value=(customStatusDraft[row.id]||"").trim();onStatusUpdate(row,value);setPendingStatuses(p=>({...p,[row.id]:value}));setCustomStatusOpen(p=>({...p,[row.id]:false}));}}>Save custom status</button>}<button type="button" className="breakdownUpdateBtn secondary" onClick={()=>onEdit(row)}>Edit details</button>{isAdmin&&canDelete&&<button type="button" className="breakdownUpdateBtn secondary" onClick={()=>onDelete(row)}>Delete record</button>}</div>:<span className="breakdownReadOnly">Update from WhatsApp information</span>}
        </div>
      </article>})}</div>}
    {hasMore&&<div className="breakdownLoadMore"><button type="button" onClick={onLoadMore} disabled={loadingMore}>{loadingMore?"Loading...":"Load more records"}</button><span>Showing {rows.length} records. Older records load when requested.</span></div>}
    <div className="breakdownWorkflowNote"><b>Simple workflow</b><span>Update the breakdown here using the existing process. When Vehicle Status is set to Completed, the record automatically moves from Active Breakdowns to Breakdown History. The history keeps the reported date, Entry Time, Completed Time and remarks. Vehicle OUT remains a separate step; related repair jobs can also be recorded individually in Daily Maintenance.</span></div>
    </>}
  </div>;
}

export default function ModuleWorkspace({ section, profile, sites, onNavigate, permissions }: { section: string; profile: Profile; sites: Site[]; onNavigate: (section:string)=>void; permissions?: {can_view:boolean;can_add:boolean;can_edit:boolean;can_delete:boolean} }) {
  const config = configs[section];
  const [rows,setRows] = useState<any[]>([]);
  const [breakdownSummaryRows,setBreakdownSummaryRows] = useState<any[]>([]);
  const [legacyRows,setLegacyRows] = useState<any[]>([]);
  const [loading,setLoading] = useState(false);
  const [hasMoreBreakdowns,setHasMoreBreakdowns] = useState(false);
  const [loadingMoreBreakdowns,setLoadingMoreBreakdowns] = useState(false);
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState("");
  const [formOpen,setFormOpen] = useState(false);
  const [editing,setEditing] = useState<any|null>(null);
  const [form,setForm] = useState<Record<string,string>>({});
  const [assetImageFile,setAssetImageFile] = useState<File|null>(null);
  const [breakdownMode,setBreakdownMode] = useState<"easy"|"advanced">("easy");
  const [breakdownSummary,setBreakdownSummary] = useState("");
  const [breakdownFaultType,setBreakdownFaultType] = useState("Mechanical");
  const [breakdownNewStatus,setBreakdownNewStatus] = useState("");
  const [siteId,setSiteId] = useState(profile.site_id || "");
  const [search,setSearch] = useState("");
  const [statusFilter,setStatusFilter] = useState("all");
  const [categoryFilter,setCategoryFilter] = useState("all");
  const [viewMode,setViewMode] = useState<"cards"|"compact"|"table">("cards");
  const [sortKey,setSortKey] = useState("created_at");
  const [sortDirection,setSortDirection] = useState<"asc"|"desc">("desc");
  const [visibleColumns,setVisibleColumns] = useState<string[]>([]);
  const [columnsOpen,setColumnsOpen] = useState(false);
  const [chatText,setChatText] = useState("");
  const [chatFile,setChatFile] = useState<File|null>(null);
  const [recipientId,setRecipientId] = useState("");
  const [chatUsers,setChatUsers] = useState<any[]>([]);
  const [chatRows,setChatRows] = useState<any[]>([]);
  const [settingName,setSettingName] = useState("PTC Garage Management");
  const [settingColor,setSettingColor] = useState("#087a46");
  const [settingLanguage,setSettingLanguage] = useState("English");
  const [settingNotice,setSettingNotice] = useState("");
  const [notificationFilter,setNotificationFilter] = useState<"all"|"unread"|"read">("all");
  const [notificationSearch,setNotificationSearch] = useState("");
  const [isPreview,setIsPreview] = useState(false);

  const isAdmin = profile.role === "admin";
  const isProjectManager = profile.role === "project_manager";
  const canEditAssets = (isAdmin || isProjectManager) && (isAdmin || permissions?.can_edit !== false);
  const canAddModule = isAdmin || permissions?.can_add !== false;
  const canEditModule = isAdmin || permissions?.can_edit !== false;
  const canDeleteModule = isAdmin || permissions?.can_delete !== false;
  const adminSections = ["roles-permissions","settings","audit-history","master-data","historical-imports","system-health","ask-ptc-data"];
  const siteName = (id:string|null) => sites.find(s=>s.id===id)?.name || "—";

  async function load() {
    if (!supabase || !config) return;
    setLoading(true); setMessage("");
    if (section === "breakdowns") {
      // Resolve the selected site from the database as well as component state. This avoids a race
      // when a newly-added site is selected before the parent site list has finished loading.
      let selectedSite:any = sites.find(site => site.id === siteId) || null;
      if (siteId && !selectedSite) {
        const { data:siteRow, error:siteError } = await supabase.from("sites").select("id,name,code").eq("id",siteId).maybeSingle();
        if (siteError) { setMessage("Could not load selected site: " + siteError.message); setLoading(false); return; }
        selectedSite = siteRow;
      }
      const allRows:any[] = [];
      let offset = 0;
      while (true) {
        const { data:batch, error } = await supabase.from(config.table).select("*").order("created_at",{ascending:false}).range(offset,offset+999);
        if (error) { setMessage("Unable to load breakdown records: " + error.message); setLoading(false); return; }
        allRows.push(...(batch||[]));
        if (!batch || batch.length < 1000) break;
        offset += 1000;
      }
      const normalizeSite = (value:any) => String(value||"").trim().toLowerCase().replace(/[^a-z0-9]/g,"");
      const siteAliases = [selectedSite?.name, selectedSite?.code].map(normalizeSite).filter(Boolean);
      const matchingRows = allRows.filter((row:any) => !siteId || (row.site_id ? row.site_id === siteId : siteAliases.includes(normalizeSite(row.source_site))));
      setBreakdownSummaryRows(matchingRows);
      setRows(matchingRows.slice(0,100));
      setHasMoreBreakdowns(matchingRows.length > 100);
    } else {
      const pageSize = 1000;
      let q = supabase.from(config.table).select("*").order("created_at",{ascending:false}).range(0,pageSize-1);
      if (profile.role === "admin" && siteId && config.table !== "tasks_projects") q = q.eq("site_id",siteId);
      const {data,error} = await q;
      if (error) setMessage("Unable to load records: " + error.message);
      else setRows(data||[]);
    }
    setLoading(false);
  }
  async function loadMoreBreakdowns() {
    if (section !== "breakdowns" || loadingMoreBreakdowns) return;
    setLoadingMoreBreakdowns(true);
    const next = breakdownSummaryRows.slice(rows.length, rows.length + 100);
    setRows(current => [...current, ...next]);
    setHasMoreBreakdowns(rows.length + next.length < breakdownSummaryRows.length);
    setLoadingMoreBreakdowns(false);
  }
  async function logAction(action:string, module:string, id:string|null, details:any={}) {
    if (!supabase) return;
    await supabase.from("audit_logs").insert({user_id:profile.user_id,action,module,record_id:id,details});
  }
  useEffect(()=>{ if(profile.role!=="admin") setSiteId(profile.site_id||""); },[section,profile.user_id,profile.role,profile.site_id]);
  useEffect(()=>{ setIsPreview(!["ptc-garage.vercel.app","ptc-garage.rehanimam095.workers.dev"].includes(window.location.hostname)); },[]);
  useEffect(()=>{ if(config) void load(); },[section,profile.user_id,siteId]);
  useEffect(()=>{ if(section==="private-chat"){void loadChatUsers();void loadChat();} if(section==="notifications") void loadNotifications(); if(section==="settings") void loadSettings(); if(section==="maintenance") void loadLegacyVisits(); },[section]);
  useEffect(()=>{if(section==="private-chat")void loadChat();},[recipientId,section]);
  async function loadLegacyVisits(){if(!supabase)return;const {data,error}=await supabase.from("vehicle_visits").select("*").order("in_at",{ascending:false}).limit(1000);if(error){setMessage("Could not load historical vehicle visits: "+error.message);return;}const key=section==="breakdowns"?"breakdown":"maintenance";setLegacyRows((data||[]).filter((v:any)=>String(v.purpose_of_visit||"").toLowerCase().includes(key)));}
  async function loadChatUsers(){if(!supabase)return;const {data}=await supabase.from("profiles").select("user_id,username,full_name,role,is_active").eq("is_active",true).order("full_name");setChatUsers((data||[]).filter((u:any)=>u.user_id!==profile.user_id));}
  async function loadSettings(){if(!supabase)return;const {data}=await supabase.from("app_settings").select("setting_key,setting_value");(data||[]).forEach((r:any)=>{const v=r.setting_value?.value;if(r.setting_key==="app_name"&&v)setSettingName(v);if(r.setting_key==="primary_color"&&v)setSettingColor(v);if(r.setting_key==="language"&&v)setSettingLanguage(v);});}
  async function loadChat() {
    if(!supabase)return;
    if(!recipientId){setChatRows([]);return;}
    const me=profile.user_id;
    const peer=recipientId;
    const {data,error}=await supabase.from("private_messages").select("*")
      .or(`and(sender_id.eq.${me},recipient_id.eq.${peer}),and(sender_id.eq.${peer},recipient_id.eq.${me})`)
      .order("created_at",{ascending:true}).limit(200);
    if(error){setMessage("Could not load messages: "+error.message);return;}
    const rows = await Promise.all((data||[]).map(async (item:any)=>{
      if(!item.attachment_path)return item;
      const {data:signed}=await supabase!.storage.from("chat-attachments").createSignedUrl(item.attachment_path,3600);
      return {...item,attachment_url:signed?.signedUrl||null};
    }));
    setChatRows(rows);
  }
  async function sendChat(e:React.FormEvent) {
    e.preventDefault();
    if(!canAddModule){setMessage("You do not have Add permission for Private Chat.");return;}
    if(!supabase||!recipientId||(!chatText.trim()&&!chatFile)){if(!recipientId)setMessage("Please select the person who should receive this message.");return;}
    let attachmentPath:string|null=null;
    if(chatFile){
      if(chatFile.size>25*1024*1024){setMessage("Please choose a file smaller than 25 MB.");return;}
      const safeName=chatFile.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120)||"attachment";
      attachmentPath=profile.user_id+"/"+crypto.randomUUID()+"-"+safeName;
      const {error:uploadError}=await supabase.storage.from("chat-attachments").upload(attachmentPath,chatFile,{contentType:chatFile.type||"application/octet-stream",upsert:false});
      if(uploadError){setMessage("Attachment upload failed: "+uploadError.message);return;}
    }
    const {error}=await supabase.from("private_messages").insert({
      sender_id:profile.user_id,recipient_id:recipientId||null,
      message:chatText.trim()||chatFile?.name||"Attachment",
      attachment_path:attachmentPath,attachment_name:chatFile?.name||null,attachment_type:chatFile?.type||null
    });
    if(error){
      if(attachmentPath)await supabase.storage.from("chat-attachments").remove([attachmentPath]);
      setMessage("Could not send message: "+error.message);
    } else {setChatText("");setChatFile(null);await loadChat();}
  }
  async function deleteChatMessage(row:any){
    if(!canDeleteModule||!supabase||row.sender_id!==profile.user_id)return;
    if(row.attachment_path){
      const {error:attachmentError}=await supabase.storage.from("chat-attachments").remove([row.attachment_path]);
      if(attachmentError){setMessage("Could not remove the attachment: "+attachmentError.message);return;}
    }
    const {error}=await supabase.from("private_messages").delete().eq("id",row.id);
    if(error){setMessage("Could not delete message: "+error.message);return;}
    setChatRows(current=>current.filter(item=>item.id!==row.id));
  }
  async function loadNotifications(){
    if(!supabase)return;
    // Show only notifications created during the current UAE (Dubai) calendar day.
    const dubaiDate = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Dubai",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    const dayStart = new Date(`${dubaiDate}T00:00:00+04:00`).toISOString();
    const {data,error}=await supabase.from("notifications").select("*").eq("user_id",profile.user_id).gte("created_at",dayStart).order("created_at",{ascending:false}).limit(200);
    if(error)setMessage("Could not load notifications: "+error.message);else setRows(data||[]);
  }
  function startAdd(){if(!config||!canAddModule)return;setBreakdownNewStatus("");setEditing(null);setAssetImageFile(null);if(isAdmin&&config.table==="ptc_assets")setSiteId("");setForm({...empty(config.fields),...(section==="breakdowns"?{status:"Check in Progress"}:{})});setBreakdownMode("easy");setBreakdownSummary("");setBreakdownFaultType("Mechanical");setFormOpen(true);setMessage("");}
  function startEdit(row:any){if(!config||!canEditModule)return;setBreakdownNewStatus("");setAssetImageFile(null);setEditing(row);if(isAdmin||isProjectManager){const sourceSiteMatch=section==="breakdowns"?sites.find(site=>String(site.name||"").trim().toLowerCase()===String(row.source_site||"").trim().toLowerCase()):null;const matchedSite=sourceSiteMatch||sites.find(site=>site.id===row.site_id)||sites.find(site=>String(site.name||"").trim().toLowerCase()===String(row.source_site||"").trim().toLowerCase());setSiteId(matchedSite?.id||row.site_id||"");}const values=Object.fromEntries(config.fields.map(f=>{const raw=row[f.key];if(raw==null)return [f.key,""];if(f.type==="datetime-local"){const d=new Date(raw);return [f.key,Number.isNaN(d.getTime())?"":new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)];}return [f.key,String(raw).slice(0,f.type==="date"?10:undefined)];})) as Record<string,string>;if(section==="breakdowns"){const raw=String(row.complaint||"");const summary=raw.match(/^Summary:\s*(.*)$/m)?.[1]||"";const fault=raw.match(/^Fault type:\s*(.*)$/m)?.[1]||"Mechanical";const description=raw.replace(/^Summary:\s*.*\n?/m,"").replace(/^Fault type:\s*.*\n?/m,"").trim();values.complaint=description;values.problem_category=row.problem_category||"Breakdown";setBreakdownSummary(summary);setBreakdownFaultType(fault);}setForm(values);setBreakdownMode("advanced");setFormOpen(true);setMessage("");}
  async function updateBreakdownStatus(row:any,status:string){
    if(!(isAdmin||profile.role==="supervisor")||!canEditModule||!supabase)return;
    if(isPreview){setMessage("Preview is read-only. Open the live PTC Garage address to update breakdown status.");return;}
    setSaving(true);setMessage("");
    const isComplete=/^(completed|complete|done|closed)$/i.test(String(status||"").trim());
    let visitId=row.source_vehicle_visit_id||row.vehicle_visit_id||null;
    if(!visitId&&row.ptc_id&&row.site_id){
      const {data:matches,error:lookupError}=await supabase.from("vehicle_visits").select("id,in_at,vehicle_type")
        .eq("ptc_id",row.ptc_id).eq("site_id",row.site_id).eq("status","IN")
        .ilike("purpose_of_visit","%breakdown%").order("in_at",{ascending:false}).limit(2);
      if(lookupError){setMessage("Could not find the linked Vehicle IN record: "+lookupError.message);setSaving(false);return;}
      const candidates=matches||[];
      const exactType=candidates.filter((v:any)=>String(v.vehicle_type||"").trim().toLowerCase()===String(row.vehicle_type||"").trim().toLowerCase());
      const eligible=exactType.length?exactType:candidates;
      if(eligible.length>1){setMessage("More than one active Vehicle IN record matches this breakdown. Please ask Admin to verify the visit link; no vehicle status was changed.");setSaving(false);return;}
      if(eligible.length===1)visitId=eligible[0].id;
    }
    const now=new Date().toISOString();
    const previousStatus=String(row.status||"").trim().toLowerCase();
    const nextStatus=String(status||"").trim().toLowerCase();
    const jobUpdate:any={status};
    if(isComplete)jobUpdate.completed_at=row.completed_at||now;
    else jobUpdate.completed_at=null;
    if(nextStatus==="waiting for parts"&&previousStatus!=="waiting for parts")jobUpdate.parts_ordered_at=now;
    if(nextStatus==="parts received"&&previousStatus!=="parts received")jobUpdate.parts_received_at=now;
    if(visitId){jobUpdate.vehicle_visit_id=visitId;jobUpdate.source_vehicle_visit_id=visitId;}
    const {error:jobError}=await supabase.from("breakdown_jobs").update(jobUpdate).eq("id",row.id);
    if(jobError){setMessage("Could not update breakdown status: "+jobError.message);setSaving(false);return;}
    if(visitId){
      const visitUpdate:any={vehicle_status:status,vehicle_status_updated_at:now};
      if(isComplete)visitUpdate.repair_completed_at=now;
      else visitUpdate.repair_completed_at=null;
      const {error:visitError}=await supabase.from("vehicle_visits").update(visitUpdate).eq("id",visitId).eq("status","IN");
      if(visitError){setMessage("Breakdown status saved, but linked Vehicle IN status could not be updated: "+visitError.message);setSaving(false);await load();return;}
    }else if(isComplete){
      setMessage("Breakdown completed, but no matching active Vehicle IN record was found. The breakdown record was saved; Vehicle OUT will be available after the correct visit is linked.");
      setSaving(false);await load();return;
    }
    setMessage("Breakdown status updated successfully"+(visitId?"; linked Vehicle IN status synchronized.":"."));
    await load();
    setSaving(false);
  }
  async function save(e:React.FormEvent){
    e.preventDefault(); if(editing?!canEditModule:!canAddModule){setMessage("You do not have permission to "+(editing?"edit":"add")+" records in this module.");return;} if(section==="breakdowns"&&isPreview){setMessage("Preview is read-only. No live records have been changed.");return;} if(!supabase||!config)return;
    const sourceSiteId = sites.find(s=>String(s.name||"").trim().toLowerCase()===String(form.source_site||editing?.source_site||"").trim().toLowerCase())?.id || "";
    // On edits, preserve the record's own site first; only new supervisor records inherit the assigned site.
    // Admin edits must use the newly selected site, not the record's previous site.
    // Supervisors remain restricted to their assigned site.
    const actualSite = editing
      ? ((isAdmin||isProjectManager) ? (siteId || editing.site_id || sourceSiteId || "") : (profile.site_id || editing.site_id || sourceSiteId || ""))
      : ((isAdmin||isProjectManager) ? (siteId || sourceSiteId || "") : (profile.site_id || sourceSiteId || ""));
    // Existing records keep their saved site while editing; site is mandatory only for new records.
    const siteRequired = !editing && config.table !== "tasks_projects" && !(config.table === "ptc_assets" && (isAdmin||isProjectManager)) && !(section==="breakdowns" && Boolean(form.source_site?.trim()));
    if(siteRequired && !actualSite){setMessage("Select a site to continue. If no site is available, contact your administrator.");return;}
    const payload:any={};
    config.fields.forEach(f=>{const v=form[f.key]?.trim()||null;payload[f.key]=f.type==="number"?(v===null?null:Number(v)):f.type==="datetime-local"?(v===null?null:new Date(v).toISOString()):v;});
    if(section==="breakdowns"){
       if(form.status==="__add_new_status__"){if(!breakdownNewStatus.trim()){setMessage("Enter the new vehicle status before saving.");return;}payload.status=breakdownNewStatus.trim();}
       const now=new Date().toISOString();
        const nextStatus=String(payload.status||"").trim().toLowerCase();
        const previousStatus=String(editing?.status||"").trim().toLowerCase();
        if(!editing)payload.started_at=now;
        if(["completed","complete","done","closed"].includes(nextStatus))payload.completed_at=editing?.completed_at||now;
        else if(editing)payload.completed_at=null;
        if(nextStatus==="waiting for parts"&&previousStatus!=="waiting for parts")payload.parts_ordered_at=now;
        if(nextStatus==="parts received"&&previousStatus!=="parts received")payload.parts_received_at=now;
        payload.vehicle_type=payload.vehicle_type||"Vehicle";
      const description=form.complaint?.trim()||"";
      payload.complaint=[breakdownSummary.trim()?`Summary: ${breakdownSummary.trim()}`:"",breakdownFaultType!=="Mechanical"?`Fault type: ${breakdownFaultType}`:"",description].filter(Boolean).join("\n\n");
    }
    if(config.table==="ptc_assets" && assetImageFile){
      const ext=(assetImageFile.name.split(".").pop()||"jpg").toLowerCase();
      const imagePath=crypto.randomUUID()+"."+ext;
      const {error:uploadError}=await supabase.storage.from("ptc-asset-images").upload(imagePath,assetImageFile,{contentType:assetImageFile.type,upsert:false});
      if(uploadError){setMessage("Image upload failed: "+uploadError.message);setSaving(false);return;}
      payload.image_url=supabase.storage.from("ptc-asset-images").getPublicUrl(imagePath).data.publicUrl;
    }
    // Keep an existing site's foreign key when the edit form does not expose a site selector.
    payload.site_id=actualSite || null;
    if(section==="breakdowns") {
      // Keep the display label and foreign key synchronized so the record cannot appear under two sites.
      const savedSite = sites.find(s => s.id === payload.site_id);
      payload.source_site = String(savedSite?.name || form.source_site || editing?.source_site || "").trim() || null;
    }
    if(!editing)payload.created_by=profile.user_id;
    setSaving(true);setMessage("");
    const result=editing?await supabase.from(config.table).update(payload).eq("id",editing.id):await supabase.from(config.table).insert(payload).select("id").single();
    if(result.error)setMessage("Could not save: "+result.error.message);
    else{setMessage(editing?"Record updated.":"Record added.");setFormOpen(false);setEditing(null);await load();}
    setSaving(false);
  }
  async function remove(row:any){
     if(section==="breakdowns"&&isPreview){setMessage("Preview is read-only. No live records have been changed.");return;}
     if(!supabase||!config||!canDeleteModule||!(isAdmin||(isProjectManager&&section==="tasks-projects")||(profile.role==="supervisor"&&section==="general-stores")))return;
    if(!window.confirm("Delete this record? This action cannot be undone."))return;
    const {error}=await supabase.from(config.table).delete().eq("id",row.id);
    if(error)setMessage("Could not delete: "+error.message);else{await load();}
  }
  const statusKey = useMemo(()=>config?.fields.find(f=>/^(status|order_status|employment_status|priority)$/i.test(f.key))?.key || "",[config]);
  const statusOptions = useMemo(()=>Array.from(new Set(rows.map(r=>String(statusKey ? r[statusKey] || "" : "").trim()).filter(Boolean))).sort(),[rows,statusKey]);
  const categoryFields = useMemo(()=>config?.fields.filter(f=>/category/i.test(f.key)) || [],[config]);
  const categoryOptions = useMemo(()=>Array.from(new Set(rows.flatMap(r=>categoryFields.map(f=>String(r[f.key]||"").trim()).filter(Boolean)))).sort((a,b)=>a.localeCompare(b)),[rows,categoryFields]);
  const filtered = useMemo(()=>rows.filter(r=>{
    const searchable = Object.fromEntries([...(config?.fields || []).map(field => [field.key, r[field.key]]), ["site", siteName(r.site_id)]]);
    const matchesSearch = JSON.stringify(searchable).toLowerCase().includes(search.toLowerCase());
    const status = String(statusKey ? r[statusKey] || "" : "").toLowerCase();
    const matchesStatus = statusFilter==="all" || (statusFilter==="open" ? !/complete|closed|cancelled|inactive|disposed|paused/i.test(status) : status.replace(/\s+/g," ").trim()===statusFilter.toLowerCase().replace(/\s+/g," ").trim());
    const matchesCategory = categoryFilter==="all" || categoryFields.some(field=>String(r[field.key]||"").trim()===categoryFilter);
    return matchesSearch && matchesStatus && matchesCategory;
  }),[rows,search,statusFilter,statusKey,categoryFilter,categoryFields]);
  const tableColumns = useMemo(()=>Array.from(new Set([...(config?.fields||[]).map(f=>f.key),"site_id","created_at","updated_at"])),[config]);
  const sortedFiltered = useMemo(()=>[...filtered].sort((a,b)=>{const av=a[sortKey]??(sortKey==="site_id"?siteName(a.site_id):"");const bv=b[sortKey]??(sortKey==="site_id"?siteName(b.site_id):"");const an=Number(av),bn=Number(bv);const cmp=av!==""&&bv!==""&&Number.isFinite(an)&&Number.isFinite(bn)?an-bn:String(av).localeCompare(String(bv),undefined,{numeric:true,sensitivity:"base"});return sortDirection==="asc"?cmp:-cmp;}),[filtered,sortKey,sortDirection,sites]);
  const activeColumns = visibleColumns.length?tableColumns.filter(k=>visibleColumns.includes(k)):tableColumns;
  function toggleColumn(key:string){setVisibleColumns(current=>{const base=current.length?current:tableColumns;return base.includes(key)?base.filter(k=>k!==key):[...base,key];});}
  function displayCell(row:any,key:string){if(key==="site_id")return siteName(row.site_id);const field=config?.fields.find(f=>f.key===key);const value=row[key];if(value===null||value===undefined||value==="")return "—";if(field?.type==="date"||/(^|_)date$/i.test(key))return formatDate(String(value));if(/(^|_)(at|time)$/i.test(key))return formatDateTime(String(value));if(typeof value==="object")return JSON.stringify(value);return String(value);}
  function exportRecords(){
    if(!config || !filtered.length)return;
    const keys=Array.from(new Set([...config.fields.map(f=>f.key),"created_at","updated_at"]));
    const csv=[keys,...filtered.map(row=>keys.map(key=>key==="created_at"||key==="updated_at"?(row[key]?formatDateTime(row[key]):""):displayCell(row,key)))].map(line=>line.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8;"}));
    const link=document.createElement("a");link.href=url;link.download=section.replace(/[^a-z0-9-]/gi,"_")+"_records.csv";link.click();URL.revokeObjectURL(url);
  }

  if(config){
    if ((!isAdmin && permissions?.can_view === false) || (adminSections.includes(section) && !isAdmin) || (config.adminOnly && !isAdmin)) return <Denied/>;
    
    return <section className="sitePage modulePage">
      {section==="ptc-assets"&&<style jsx global>{`.fleetAssetTitle{display:flex;align-items:center;gap:12px;min-width:0}.fleetAssetTitle h3{margin:0}.recordCard{position:relative;overflow:visible!important}.recordCard:focus-within,.recordCard:hover{z-index:20}.recordCard:has(.fleetAssetPreviewWrap:hover),.recordCard:has(.fleetAssetPreviewWrap:focus-within){z-index:9999!important;position:relative!important}.fleetAssetPreviewWrap{position:relative;display:inline-flex;flex:0 0 auto;z-index:21}.fleetAssetPreviewWrap:hover,.fleetAssetPreviewWrap:focus-within{z-index:10000!important}.fleetAssetThumb{width:96px!important;height:72px!important;min-width:96px!important;max-width:96px!important;overflow:hidden;border-radius:10px;background-color:#f4f7fa;background-size:400% 300%;background-repeat:no-repeat;border:1px solid #e2e8ef;display:inline-flex;align-items:center;justify-content:center;cursor:zoom-in;transition:transform .22s ease,box-shadow .22s ease,border-color .22s ease}.fleetAssetThumb:hover{transform:translateY(-3px) scale(1.035);box-shadow:0 9px 18px rgba(15,35,55,.18);border-color:#a9c8b8}.fleetAssetStandalone{background-size:contain!important;background-position:center!important;background-repeat:no-repeat!important;background-color:#fff!important}.fleetAssetThumb img,.fleetAssetPreviewPhoto img{display:block;width:100%;height:100%;object-fit:contain;object-position:center;background:#fff}.fleetAssetThumb:focus-visible{outline:2px solid #087a46;outline-offset:2px}.fleetAssetPreview{position:absolute!important;left:calc(100% + 16px)!important;top:50%!important;width:430px!important;min-width:430px!important;max-width:430px!important;height:auto!important;max-height:250px!important;z-index:10001!important;box-sizing:border-box!important;padding:16px!important;background:#fff!important;border:1px solid #dce4ed!important;border-radius:14px!important;box-shadow:0 16px 38px rgba(15,23,42,.2)!important;display:grid!important;grid-template-columns:120px minmax(0,1fr)!important;gap:16px!important;align-items:start!important;opacity:0;visibility:hidden;pointer-events:none;transform:translate(8px,-50%) scale(.98);transform-origin:left center;transition:opacity .18s ease,transform .18s ease,visibility .18s}.fleetAssetPreviewWrap:hover .fleetAssetPreview,.fleetAssetPreviewWrap:focus-within .fleetAssetPreview{opacity:1;visibility:visible;transform:translate(0,-50%) scale(1)}.fleetAssetPreviewPhoto{width:120px!important;height:106px!important;min-width:120px!important;max-width:120px!important;border-radius:10px;background-color:#f7f9fb;background-size:400% 300%;background-repeat:no-repeat;overflow:hidden;box-shadow:0 7px 16px rgba(15,35,55,.12);border:1px solid #e5ebf0}.fleetAssetPreviewInfo{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px;align-content:start;min-width:0}.fleetAssetPreviewInfo div{min-width:0}.fleetAssetPreviewInfo small{display:block;color:#718096;font-size:12px;margin-bottom:4px}.fleetAssetPreviewInfo strong{display:block;color:#1e293b;font-size:14px;font-weight:500;overflow-wrap:anywhere}.fleetAssetPreviewInfo .wide{grid-column:1/-1}.fleetAssetPreviewInfo .identity{grid-column:1/-1;color:#087a46;font-weight:500;margin-top:2px}@media(min-width:701px){.recordCard:nth-child(even) .fleetAssetPreview{left:auto!important;right:calc(100% + 16px)!important;transform:translate(-8px,-50%) scale(.98);transform-origin:right center}.recordCard:nth-child(even) .fleetAssetPreviewWrap:hover .fleetAssetPreview,.recordCard:nth-child(even) .fleetAssetPreviewWrap:focus-within .fleetAssetPreview{transform:translate(0,-50%) scale(1)}}@media(max-width:700px){.fleetAssetPreview{left:0!important;top:calc(100% + 12px)!important;right:auto!important;width:calc(100vw - 48px)!important;min-width:0!important;max-width:360px!important;max-height:none!important;grid-template-columns:110px minmax(0,1fr)!important;transform:translateY(8px) scale(.98)}.fleetAssetPreviewWrap:hover .fleetAssetPreview,.fleetAssetPreviewWrap:focus-within .fleetAssetPreview{transform:translateY(0) scale(1)}.fleetAssetPreviewPhoto{width:110px!important;height:83px!important;min-width:110px!important;max-width:110px!important}}@media(prefers-reduced-motion:reduce){.fleetAssetPreview{transition:none}}`}</style>}
      <div className="siteIntro"><div><span className="eyebrow dark">PTC GARAGE WORKSPACE</span><h1>{config.title}</h1><p>{config.description}</p></div><div className="moduleHeaderActions">{isAdmin&&<select aria-label="Filter by site" value={siteId} onChange={e=>setSiteId(e.target.value)}><option value="">All sites</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>}<button className="refreshBtn" onClick={load}>Refresh</button>{(section==="breakdowns"?(isAdmin||profile.role==="supervisor"):section==="ptc-assets"?(isAdmin||isProjectManager):section==="general-stores"?(isAdmin||profile.role==="supervisor"):(isAdmin||isProjectManager||profile.role==="supervisor"))&&canAddModule&&<button className="primaryBtn siteSave" onClick={startAdd}>{section==="breakdowns"?"+ Add Breakdown":"+ Add record"}</button>}</div></div>
      {section==="breakdowns"&&isPreview&&<div className="siteFootnote" style={{marginBottom:14}}>PREVIEW MODE — read-only. Open the live PTC Garage address to add or update breakdown records.</div>}
       {message&&<div className={message.includes("successfully")?"siteSuccess":"siteError"}>{message}</div>}
      {formOpen&&<div className="siteFormCard"><div className="siteFormTitle"><div className="siteIcon">＋</div><div><h3>{editing?"Update record":"Add new record"}</h3><p>Fields marked required must be completed.</p></div></div>
        <form className="siteForm" onSubmit={save}>
          {(isAdmin||isProjectManager)&&<div className="siteFields"><label>{config.table==="ptc_assets"?"Site (optional — assign later)":"Site"}<select required={config.table!=="ptc_assets"} value={siteId} onChange={e=>{const next=e.target.value;setSiteId(next);if(section==="breakdowns")setForm(p=>({...p,source_site:sites.find(s=>s.id===next)?.name||""}));}}><option value="">{config.table==="ptc_assets"?"Unassigned":"Select site"}</option>{sites.filter(s=>s.is_active||s.id===siteId).map(s=><option key={s.id} value={s.id}>{s.name}{s.is_active?"":" (Inactive — existing record)"}</option>)}</select></label></div>}
          {section==="breakdowns"?<div className="breakdownReportForm">
            {!isAdmin&&<div className="siteFields"><label>Site / Location<input value={String(editing?.source_site||form.source_site||"").trim()||((siteName(editing?.site_id||profile.site_id)!=="—")?siteName(editing?.site_id||profile.site_id):"Site not assigned")} readOnly/></label></div>}
            <div className="breakdownModeTabs" role="tablist" aria-label="Breakdown form mode">
              <button type="button" className={breakdownMode==="easy"?"active":""} onClick={()=>setBreakdownMode("easy")}>Quick entry <small>Basic details</small></button>
              <button type="button" className={breakdownMode==="advanced"?"active":""} onClick={()=>setBreakdownMode("advanced")}>Detailed entry <small>Additional job details</small></button>
            </div>
            <div className="siteFields"><label>Vehicle Status<select value={form.status||"Check in Progress"} onChange={e=>setForm(p=>({...p,status:e.target.value}))}>{Array.from(new Set([...(config.fields.find(f=>f.key==="status")?.options||[]),...(editing?.status?[editing.status]:[]),...rows.map(r=>String(r.status||"").trim()).filter(Boolean)] )).map(v=><option key={v}>{v}</option>)}</select></label></div>
            <div className="breakdownFormGrid">
              <section className="breakdownFormPanel">
                <div className="breakdownPanelHeading"><span className="breakdownStep">01</span><div><h4>Select vehicle or equipment</h4><p>Choose the vehicle or equipment requiring attention.</p></div></div>
                <div className="siteFields">
                  <label>PTC ID<input value={form.ptc_id||""} required placeholder="Enter the PTC ID" onChange={e=>setForm(p=>({...p,ptc_id:e.target.value}))}/></label>
                  <label>Vehicle / equipment<input value={form.vehicle_type||""} placeholder="Optional — e.g. Pickup, bus or generator" onChange={e=>setForm(p=>({...p,vehicle_type:e.target.value}))}/></label>
                </div>
              </section>
              <section className="breakdownFormPanel">
                <div className="breakdownPanelHeading"><span className="breakdownStep">02</span><div><h4>Describe the issue</h4><p>Provide a clear summary of the problem for the workshop team.</p></div></div>
                <div className="siteFields">
                  <label>Problem summary<input value={breakdownSummary} required={!editing} placeholder="Enter a brief problem summary" onChange={e=>setBreakdownSummary(e.target.value)}/></label>
                  <label>Fault type<select value={breakdownFaultType} onChange={e=>setBreakdownFaultType(e.target.value)}>{["Mechanical","Electrical","Tyre / wheel","Hydraulic","Engine","Body / exterior","Other"].map(x=><option key={x}>{x}</option>)}</select></label>
                  <label className="breakdownDescriptionField">Additional problem details<textarea value={form.complaint||""} placeholder="Describe the symptoms, when they started and any warning signs." onChange={e=>setForm(p=>({...p,complaint:e.target.value}))}/></label>
                </div>
              </section>
            </div>
            {breakdownMode==="advanced"&&<section className="breakdownFormPanel breakdownAdvancedPanel"><div className="breakdownPanelHeading"><span className="breakdownStep">03</span><div><h4>Job details</h4><p>Set the priority, assignee and repair tracking details.</p></div></div><div className="siteFields moduleFields">{config.fields.filter(f=>!["ptc_id","vehicle_type","complaint","status"].includes(f.key)).map(f=><label key={f.key}>{f.label}{section==="breakdowns"&&f.key==="source_site"?(isAdmin?<select value={form.source_site||""} required onChange={e=>{const next=e.target.value;setForm(p=>({...p,source_site:next}));const match=sites.find(s=>s.name===next);if(match)setSiteId(match.id);}}><option value="">Select site</option>{sites.filter(s=>s.is_active||s.name===form.source_site).map(s=><option key={s.id} value={s.name}>{s.name}</option>)}</select>:<input value={siteName(profile.site_id)} readOnly/>):f.type==="textarea"?<textarea value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}/>:f.type==="select"?<>{/* Custom breakdown statuses can be added while editing a job. */}<select value={f.key==="status"&&section==="breakdowns"&&form.status==="__add_new_status__"?"__add_new_status__":form[f.key]||""} required={f.required} onChange={e=>{if(f.key==="status"&&section==="breakdowns"){setBreakdownNewStatus("");setForm(p=>({...p,status:e.target.value}));}else setForm(p=>({...p,[f.key]:e.target.value}));}}>{Array.from(new Set([...(f.options||[]),...(f.key==="status"&&section==="breakdowns"?rows.map(r=>String(r.status||"").trim()).filter(Boolean):[])] )).map(o=><option key={o}>{o}</option>)}{f.key==="status"&&section==="breakdowns"&&<><option value="__add_new_status__">＋ Add new status…</option>{form.status&&!f.options?.includes(form.status)&&form.status!=="__add_new_status__"&&<option value={form.status}>{form.status}</option>}</>}</select>{f.key==="status"&&section==="breakdowns"&&form.status==="__add_new_status__"&&<input type="text" value={breakdownNewStatus} placeholder="Enter new vehicle status" required onChange={e=>setBreakdownNewStatus(e.target.value)}/>}</>:<>{f.type==="date"?<DateInput value={form[f.key]||""} required={f.required} onChange={value=>setForm(p=>({...p,[f.key]:value}))}/>:<input type={f.type==="number"?"number":f.type==="datetime-local"?"datetime-local":"text"} value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}/>}</>}</label>)}</div></section>}
          </div>:<><div className="siteFields moduleFields">{config.fields.map(f=><label key={f.key}>{f.label}{f.type==="textarea"?<textarea value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}/>:f.type==="select"?<select value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}>{f.options?.map(o=><option key={o}>{o}</option>)}</select>:<>{f.type==="date"?<DateInput value={form[f.key]||""} required={f.required} onChange={value=>setForm(p=>({...p,[f.key]:value}))}/>:<input type={f.type==="number"?"number":"text"} min={f.type==="number"?(f.key==="repeat_interval"?"0.01":"0"):undefined} placeholder={/category/i.test(f.key)?"Enter existing or new category":undefined} value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}/>}</>}</label>)}</div>{section==="ptc-assets"&&<div className="siteFields moduleFields"><label>Vehicle / Equipment Image (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setAssetImageFile(e.target.files?.[0]||null)}/><small>Upload JPG, PNG or WEBP image (max 5 MB). This image will be used on the asset card and hover preview. {editing?.image_url&&!assetImageFile?"Current custom image is saved; choose a new file to replace it.":""}</small></label>{assetImageFile&&<p>Selected image: {assetImageFile.name}</p>}</div>}</>}
          <div className="siteFormActions"><button type="button" className="secondaryBtn" onClick={()=>setFormOpen(false)}>Cancel</button><button className="primaryBtn siteSave" disabled={saving}>{saving?"Saving...":editing?"Save changes":"Save record"}</button></div>
        </form>
      </div>}
      {section==="breakdowns"?<BreakdownBoard rows={rows} summaryRows={breakdownSummaryRows.length?breakdownSummaryRows:rows} filtered={filtered} loading={loading} search={search} setSearch={setSearch} statusFilter={statusFilter} setStatusFilter={setStatusFilter} canManage={(isAdmin||profile.role==="supervisor")&&canEditModule} canDelete={canDeleteModule} isAdmin={isAdmin} siteName={siteName} onEdit={startEdit} onStatusUpdate={updateBreakdownStatus} onDelete={remove} statusSaving={saving} hasMore={hasMoreBreakdowns} loadingMore={loadingMoreBreakdowns} onLoadMore={loadMoreBreakdowns} onTimelineUpdated={load} profileUserId={profile.user_id}/>:<>
      <div className="moduleToolbar moduleToolbarAdvanced">
        <input aria-label="Search records" placeholder="Search by PTC ID, name, description or summary" value={search} onChange={e=>setSearch(e.target.value)}/>
        <select aria-label="Filter records" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
          <option value="all">All records</option><option value="open">Open / active</option>{statusOptions.map(option=><option key={option} value={option}>{option}</option>)}
        </select>
        {section==="ptc-assets"&&<select aria-label="Filter by fleet category" value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="all">All categories</option>{categoryOptions.map(option=><option key={option} value={option}>{option}</option>)}</select>}
        <button type="button" className={statusFilter==="all"?"toolbarChip active":"toolbarChip"} onClick={()=>setStatusFilter("all")}>All records</button>
        <button type="button" className={statusFilter==="open"?"toolbarChip active":"toolbarChip"} onClick={()=>setStatusFilter("open")}>Open</button>
        <button type="button" className="toolbarIconButton" title="Card view" aria-label="Card view" aria-pressed={viewMode==="cards"} onClick={()=>setViewMode("cards")}>▦</button>
        <button type="button" className="toolbarIconButton" title="Compact list view" aria-label="Compact list view" aria-pressed={viewMode==="compact"} onClick={()=>setViewMode("compact")}>☷</button>
        <button type="button" className="toolbarIconButton" title="Excel-style table view" aria-label="Excel-style table view" aria-pressed={viewMode==="table"} onClick={()=>setViewMode("table")}>▤</button>
        <button type="button" className="toolbarIconButton" title="Choose table columns" onClick={()=>setColumnsOpen(v=>!v)}>⚙</button>
        <button type="button" className="toolbarIconButton" title="Export filtered records" onClick={exportRecords} disabled={!filtered.length}>↓</button>
        <span>{filtered.length} records</span>
      </div>
      {columnsOpen&&<div className="tableColumnPicker"><div><b>Show / hide columns</b><button type="button" className="iconAction" onClick={()=>setColumnsOpen(false)}>Done</button></div>{tableColumns.map(key=><label key={key}><input type="checkbox" checked={activeColumns.includes(key)} onChange={()=>toggleColumn(key)}/>{config.fields.find(f=>f.key===key)?.label||key.replace(/_/g," ")}</label>)}</div>}
      {loading?<div className="siteEmpty">Loading records...</div>:filtered.length===0?<div className="siteEmpty">{section==="breakdowns"?"No breakdown records yet. Vehicles marked Breakdown at Vehicle IN will appear here automatically.":"No matching records found. Select Add record to create a new entry."}</div>:viewMode==="table"?<div className="moduleExcelTableWrap"><table className="moduleExcelTable"><thead><tr>{activeColumns.map(key=><th key={key}><button type="button" onClick={()=>{setSortDirection(sortKey===key&&sortDirection==="asc"?"desc":"asc");setSortKey(key);}}>{config.fields.find(f=>f.key===key)?.label||key.replace(/_/g," ")} {sortKey===key?(sortDirection==="asc"?"↑":"↓"):"↕"}</button></th>)}<th>Actions</th></tr></thead><tbody>{sortedFiltered.map(row=><tr key={row.id}>{activeColumns.map(key=><td key={key} title={displayCell(row,key)}>{displayCell(row,key)}</td>)}<td className="moduleTableActions">{section!=="general-stores"&& (section!=="breakdowns"||!row.source_vehicle_visit_id||isAdmin||profile.role==="supervisor")&&(section!=="ptc-assets"||canEditAssets)&&canEditModule&&<button className="iconAction" onClick={()=>startEdit(row)}>Edit</button>}{section==="general-stores"?profile.role==="supervisor"&&<>{canEditModule&&<button className="iconAction" onClick={()=>startEdit(row)}>Edit</button>}{canDeleteModule&&<button className="iconAction deactivate" onClick={()=>remove(row)}>Delete</button>}</>:(isAdmin||(isProjectManager&&section==="tasks-projects"))&&canDeleteModule&&<button className="iconAction deactivate" onClick={()=>remove(row)}>Delete</button>}</td></tr>)}</tbody></table></div>:<div className={viewMode==="cards"?"recordCardGrid":"recordCardGrid recordCardGridCompact"}>
        {filtered.map(row=>{const titleField=config.fields.find(f=>/ptc_id|part_name|asset_name|maintenance_work|vehicle_type|item_name|name|title/i.test(f.key));const title=titleField&&row[titleField.key]?String(row[titleField.key]):config.title+" record";const fleetCategory=String(row.fleet_category||"").toLowerCase();const assetLabel=String(row.asset_name||"");const isTruckCategory=fleetCategory.includes("truck");const isTrailerCategory=fleetCategory.includes("trailer")||fleetCategory.includes("lowbed");const fleetPhotoStandalone=Boolean(row.image_url)||isTruckCategory||isTrailerCategory;const fleetPhotoUrl=row.image_url||(isTruckCategory?"/fleet-categories/truck-white.jpg":isTrailerCategory?"/fleet-categories/trailer-green.jpg":"/fleet-categories/fleet-vehicles.webp");const fleetPhotoPosition=isTrailerCategory?"33.333% 0%":isTruckCategory?"0% 0%":fleetCategory.includes("water tanker")?"66.667% 0%":fleetCategory.includes("shovel")||fleetCategory.includes("bobcat")?"100% 0%":fleetCategory.includes("excavator")?"0% 50%":fleetCategory.includes("roller")||fleetCategory.includes("ptr")?"33.333% 50%":fleetCategory.includes("grader")?"66.667% 50%":fleetCategory.includes("dozer")?"100% 50%":fleetCategory.includes("bus")||fleetCategory.includes("pick")?"0% 100%":fleetCategory.includes("6 wheels")||fleetCategory.includes("recovery")||fleetCategory.includes("mc tanker")?"33.333% 100%":fleetCategory.includes("cr car")?"100% 100%":fleetCategory.includes("car")?"66.667% 100%":"0% 0%";const fleetModel=assetLabel.replace(String(row.manufacturer||""),"").trim()||assetLabel||"—";const statusField=config.fields.find(f=>f.key==="status")||config.fields.find(f=>/status|priority/i.test(f.key));const highlights=config.fields.filter(f=>f.key!==titleField?.key&&row[f.key]!==null&&row[f.key]!==undefined&&row[f.key]!=="").slice(0,4);return <article className="recordCard" key={row.id}>
          <div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{siteName(row.site_id)}</span><div className="fleetAssetTitle">{section==="ptc-assets"&&<span className="fleetAssetPreviewWrap"><span className={`fleetAssetThumb${fleetPhotoStandalone?" fleetAssetStandalone":""}`} tabIndex={0} aria-label={`Preview ${row.ptc_id||"vehicle"}`}>{fleetPhotoStandalone?<img src={fleetPhotoUrl} alt={`${row.fleet_category||"Fleet"} vehicle`} loading="lazy" decoding="async"/>:<span className="fleetAssetSprite" style={{backgroundImage:`url(${fleetPhotoUrl})`,backgroundPosition:fleetPhotoPosition}}/>}</span><span className="fleetAssetPreview" role="tooltip"><span className={`fleetAssetPreviewPhoto${fleetPhotoStandalone?" fleetAssetStandalone":""}`}>{fleetPhotoStandalone?<img src={fleetPhotoUrl} alt={`${row.fleet_category||"Fleet"} vehicle preview`} loading="lazy" decoding="async"/>:<span className="fleetAssetSprite" style={{backgroundImage:`url(${fleetPhotoUrl})`,backgroundPosition:fleetPhotoPosition}}/>}</span><span className="fleetAssetPreviewInfo"><div><small>Site</small><strong>{siteName(row.site_id)}</strong></div><div><small>Category</small><strong>{row.fleet_category||"—"}</strong></div><div><small>PTC ID</small><strong>{row.ptc_id||"—"}</strong></div><div className="wide"><small>Operational status</small><strong>{row.status||"—"}</strong></div><div><small>Make</small><strong>{row.manufacturer||"—"}</strong></div><div><small>Model</small><strong>{fleetModel}</strong></div><div className="wide"><small>Registration number</small><strong>{row.registration_number||"Not recorded"}</strong></div><strong className="identity">Vehicle identity</strong></span></span></span>}<h3>{title}</h3></div></div>{statusField&&row[statusField.key]&&<span className="recordStatus">{String(row[statusField.key])}</span>}</div>
          <div className="recordCardFields">{highlights.map(f=><div className="recordCardField" key={f.key}><small>{f.label}</small><b>{f.type==="date"?formatDate(String(row[f.key])):String(row[f.key])}</b></div>)}</div>
          <div className="recordCardFoot"><small>Updated {row.updated_at?formatDate(row.updated_at):row.created_at?formatDate(row.created_at):"—"}</small><div className="siteActions">{section!=="general-stores"&&(section!=="breakdowns"||!row.source_vehicle_visit_id||isAdmin||profile.role==="supervisor")&&(section!=="ptc-assets"||canEditAssets)&&canEditModule&&<button className="iconAction" onClick={()=>startEdit(row)}>Edit</button>}{section==="general-stores"?profile.role==="supervisor"&&<>{canEditModule&&<button className="iconAction" onClick={()=>startEdit(row)}>Edit</button>}{canDeleteModule&&<button className="iconAction deactivate" onClick={()=>remove(row)}>Delete</button>}</>:(isAdmin||(isProjectManager&&section==="tasks-projects"))&&!(section==="breakdowns"&&row.source_vehicle_visit_id)&&canDeleteModule&&<button className="iconAction deactivate" onClick={()=>remove(row)}>Delete</button>}</div></div>
          <details className="recordCardDetails"><summary>View record details <span>→</span></summary><div className="recordCardFields expanded">{config.fields.map(f=><div className="recordCardField" key={f.key}><small>{f.label}</small><b>{row[f.key]===null||row[f.key]===undefined||row[f.key]===""?"—":f.type==="date"?formatDate(String(row[f.key])):String(row[f.key])}</b></div>)}<div className="recordCardField"><small>Created</small><b>{row.created_at?formatDateTime(row.created_at):"—"}</b></div></div></details>
        </article>;})}
      </div>}
      </>}
      {section==="maintenance"&&<><div className="siteListHeader"><div><h3>Previous maintenance visit records</h3><p>Records from the previous Vehicle IN / OUT process are available here.</p></div><span className="siteCount">{legacyRows.length} Records</span></div>{legacyRows.length===0?<div className="siteEmpty">No previous records were found for this category.</div>:<div className="recordCardGrid">{legacyRows.map(v=><article className="recordCard" key={v.id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{v.ptc_id||"No PTC ID"}</span><h3>{v.vehicle_type||"Vehicle visit"}</h3><small>{v.purpose_of_visit||"—"}</small></div><span className="recordStatus">{v.status||"—"}</span></div><div className="recordCardFields">{[{label:"Problem / work",value:v.complaint},{label:"IN date",value:v.in_at?formatDateTime(v.in_at):"—"},{label:"OUT date",value:v.out_at?formatDateTime(v.out_at):"—"}].map(x=><div className="recordCardField" key={x.label}><small>{x.label}</small><b>{x.value||"—"}</b></div>)}</div><details className="recordCardDetails"><summary>View record details <span>→</span></summary><div className="recordCardFields expanded">{Object.entries(v).filter(([key,value])=>!["id","site_id","created_by","user_id"].includes(key)&&value!==null&&value!==undefined&&value!=="").map(([key,value])=><div className="recordCardField" key={key}><small>{key.replace(/_/g," ")}</small><b>{/(^|_)(at|date|time)$/.test(key)&&!Number.isNaN(Date.parse(String(value)))?formatDateTime(String(value)):String(value)}</b></div>)}</div></details></article>)}</div>}</>}
      {section === "general-stores" && <GeneralStoreHistory profile={profile} sites={sites}/>}
      <div className="siteFootnote">Access is controlled by role and site permissions. Supervisors can access their assigned sites, while Supervisors manage parts receiving and General Stores for their assigned site.</div>
    </section>;
  }

  if(section==="private-chat")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">COLLABORATION</span><h1>Team Messages</h1><p>Private one-to-one messages. Only you and the selected recipient can see a conversation.</p></div><button className="refreshBtn" onClick={loadChat}>Refresh</button></div>
    {message&&<div className="siteError">{message}</div>}<div className="chatPanel"><div className="chatMessages">{chatRows.map(m=><div className={m.sender_id===profile.user_id?"chatBubble mine":"chatBubble"} key={m.id}><p>{m.message}</p>{m.attachment_url&&String(m.attachment_type||"").startsWith("image/")&&<a href={m.attachment_url} target="_blank" rel="noreferrer"><img src={m.attachment_url} alt={m.attachment_name||"Chat image"} style={{display:"block",maxWidth:"min(100%,360px)",maxHeight:280,objectFit:"contain",borderRadius:10,marginTop:8}}/></a>}{m.attachment_url&&!String(m.attachment_type||"").startsWith("image/")&&<a href={m.attachment_url} target="_blank" rel="noreferrer" download={m.attachment_name||undefined}>📎 {m.attachment_name||"Download attachment"}</a>}{m.attachment_path&&!m.attachment_url&&<small>Attachment unavailable</small>}<small>{formatDateTime(m.created_at)}</small>{m.sender_id===profile.user_id&&canDeleteModule&&<button type="button" className="iconAction deactivate" onClick={()=>void deleteChatMessage(m)}>Delete for everyone</button>}</div>)}{chatRows.length===0&&<p className="muted">No private messages yet. Select a person below to start a conversation.</p>}</div>{canAddModule&&<form onSubmit={sendChat} className="chatComposer"><select aria-label="Message recipient" required value={recipientId} onChange={e=>setRecipientId(e.target.value)}><option value="">Select recipient</option>{chatUsers.map(u=><option key={u.user_id} value={u.user_id}>{u.full_name} · {u.username||u.role}</option>)}</select><textarea value={chatText} onChange={e=>setChatText(e.target.value)} placeholder="Write a private message..." maxLength={4000}/><label>Attach image or file<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt" onChange={e=>setChatFile(e.target.files?.[0]||null)}/></label>{chatFile&&<small>Selected: {chatFile.name} · {(chatFile.size/1024/1024).toFixed(1)} MB (max 25 MB)</small>}<button className="primaryBtn siteSave" disabled={!recipientId||(!chatText.trim()&&!chatFile)}>Send private message</button></form>}</div>
  </section>;

  if(section==="notifications")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">OVERVIEW</span><h1>Notifications</h1><p>Updates about activity in the modules available to your role.</p></div><div className="moduleHeaderActions"><button className="refreshBtn" onClick={loadNotifications}>Refresh</button>{canEditModule&&<button className="secondaryBtn" onClick={async()=>{await supabase?.from("notifications").update({is_read:true}).eq("user_id",profile.user_id).eq("is_read",false);await loadNotifications();}}>Mark all read</button>}</div></div><div className="moduleToolbar"><input aria-label="Search notifications" placeholder="Search notifications..." value={notificationSearch} onChange={e=>setNotificationSearch(e.target.value)}/><select aria-label="Notification status" value={notificationFilter} onChange={e=>setNotificationFilter(e.target.value as "all"|"unread"|"read")}><option value="all">All notifications</option><option value="unread">Unread</option><option value="read">Read</option></select></div><div className="recordCardGrid">{rows.filter(n=>(notificationFilter==="all"||(notificationFilter==="unread"?!n.is_read:n.is_read))&&(!notificationSearch||[n.title,n.message,n.category,n.module].join(" ").toLowerCase().includes(notificationSearch.toLowerCase()))).map(n=><article className="recordCard" key={n.id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{[n.category,n.module?.replace(/_/g," ")].filter(Boolean).join(" · ")||"WORKSPACE UPDATE"} · {formatDateTime(n.created_at)}</span><h3>{n.title}</h3><small>{n.is_read?"Read":"Unread"}</small></div><span className={n.is_read?"statusInactive":"statusActive"}>{n.is_read?"Read":"Unread"}</span></div><p className="recordCardNote">{n.message}</p><div className="recordCardFoot">{n.module&&<button className="iconAction" onClick={()=>onNavigate(({breakdown_jobs:"breakdowns",preventive_maintenance:"maintenance",tasks_projects:"tasks-projects",parts_orders:"orders",parts_receipts:"receipts",vehicle_visits:"vehicle-in-history",general_store_items:"general-stores",ptc_assets:"ptc-assets"} as Record<string,string>)[n.module]||"home")}>Open module</button>}{!n.is_read&&canEditModule&&<button className="iconAction" onClick={async()=>{await supabase?.from("notifications").update({is_read:true}).eq("id",n.id);await loadNotifications();}}>Mark read</button>}</div></article>)}</div>{rows.filter(n=>(notificationFilter==="all"||(notificationFilter==="unread"?!n.is_read:n.is_read))&&(!notificationSearch||[n.title,n.message,n.category,n.module].join(" ").toLowerCase().includes(notificationSearch.toLowerCase()))).length===0&&<div className="siteEmpty">No notifications match this filter.</div>}</section>;

  if(section==="my-profile")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">ACCOUNT</span><h1>My Profile</h1><p>View your account details, role and assigned site.</p></div></div><div className="profileSummary"><div><small>FULL NAME</small><b>{profile.full_name}</b></div><div><small>USER ID</small><b>{profile.username||"—"}</b></div><div><small>ROLE</small><b>{profile.role}</b></div><div><small>ASSIGNED SITE</small><b>{profile.role==="admin"?"All sites":siteName(profile.site_id)}</b></div></div></section>;

  if(section==="home"||section==="my-actions")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">OVERVIEW</span><h1>{section==="home"?"Workspace home":"My actions"}</h1><p>{section==="home"?"Quick access to the main garage operations.":"Tasks and records that require your attention."}</p></div></div><div className="moduleQuickLinks"><button onClick={()=>onNavigate("vehicle-in")}>Vehicle IN</button><button onClick={()=>onNavigate("parts-order")}>Parts Orders</button><button onClick={()=>onNavigate("breakdowns")}>Breakdowns</button><button onClick={()=>onNavigate("maintenance")}>Preventive Maintenance</button></div><p className="siteFootnote">Use the sidebar to open a module. Assigned-site and role permissions remain active.</p></section>;

  if(section==="roles-permissions")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Roles and permissions</h1><p>Core role boundaries are protected at database level.</p></div></div><div className="recordCardGrid"><article className="recordCard"><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">SYSTEM ROLE</span><h3>Admin</h3><small>All sites</small></div><span className="recordStatus">Full access</span></div><p className="recordCardNote">All modules and administration.</p><details className="recordCardDetails"><summary>View record details <span>→</span></summary><div className="recordCardFields expanded"><div className="recordCardField"><small>Security</small><b>Full access</b></div></div></details></article><article className="recordCard"><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">SYSTEM ROLE</span><h3>Supervisor</h3><small>Assigned site only</small></div><span className="recordStatus">RLS enforced</span></div><p className="recordCardNote">Vehicles, breakdowns, maintenance, parts and tasks.</p></article><article className="recordCard"><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">SYSTEM ROLE</span><h3>Manager</h3><small>All sites; reports only</small></div><span className="recordStatus">Read only</span></div><p className="recordCardNote">Daily dashboard, date-range reports, vehicle and breakdown performance, parts, purchases, costs and maintenance. Excel/PDF export; no create, edit or delete access.</p></article></div><div className="siteFootnote">Changing core role access requires a reviewed database policy migration. Supervisors are limited to their assigned site. Admin handles Request Number, Request Date and invoice details in the parts workflow.</div></section>;

  if(section==="settings")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Settings</h1><p>Workspace branding and general preferences.</p></div></div><div className="siteFormCard"><form className="siteForm" onSubmit={async e=>{e.preventDefault();if(!supabase)return;setSettingNotice("");const values=[["app_name",settingName],["primary_color",settingColor],["language",settingLanguage]];for(const [k,v] of values){const {error}=await supabase.from("app_settings").upsert({setting_key:k,setting_value:{value:v},updated_by:profile.user_id});if(error){setSettingNotice(error.message);return;}}setSettingNotice("Settings saved successfully.");await logAction("update","settings",null,{app_name:settingName,primary_color:settingColor,language:settingLanguage});}}><div className="siteFields"><label>Application name<input value={settingName} onChange={e=>setSettingName(e.target.value)}/></label><label>Primary colour<input type="color" value={settingColor} onChange={e=>setSettingColor(e.target.value)}/></label><label>Language<select value={settingLanguage} onChange={e=>setSettingLanguage(e.target.value)}><option>English</option><option>Arabic</option></select></label></div><div className="siteFormActions"><button className="primaryBtn siteSave">Save settings</button></div>{settingNotice&&<div className={settingNotice.includes("successfully")?"siteSuccess":"siteError"}>{settingNotice}</div>}</form></div><div className="siteFootnote">AI integrations, external messaging and advanced feature switches are not enabled by this build; no external API keys are stored in the browser.</div></section>;

  if(section==="audit-history")return <AuditHistory profile={profile}/>;
  if(section==="system-health")return <SystemHealth sites={sites}/>;
  if(section==="master-data")return <MasterData profile={profile}/>;
  if(section==="historical-imports")return <HistoricalImports profile={profile}/>;
  if(section==="ask-ptc-data")return <AskData/>;
  if(section==="centralized-reports")return <CentralReports profile={profile} sites={sites}/>;
  if(section==="parts-purchasing")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">PARTS AND SERVICES</span><h1>Parts and purchasing</h1><p>New Supervisor orders appear in Admin New Request. Admin enters Request Number and Request Date; the request then moves automatically to Parts and purchasing for invoice details. Supervisors handle physical receipts and assigned-site General Stores.</p></div></div><p className="siteFootnote">Admin records Request Number, Request Date and invoice details. Supervisors handle their own site’s orders, physical receipts and General Stores.</p></section>;
  if(section==="help-guide") {
    const guideByRole:Record<Profile["role"],{title:string;description:string}[]> = {
      admin: [
        {title:"Dashboard and daily workspace",description:"Use Dashboard to review operational summaries, breakdown activity, maintenance indicators and vehicle visits. My actions shows pending work. Home is the general workspace. Notifications shows system updates, and My profile contains your account and preferences."},
        {title:"Vehicle IN",description:"Register each vehicle arriving at the garage. Select the site and vehicle, choose the purpose of visit, enter the complaint or problem and add work description or remarks. Save to create the IN record. Available purposes include Vehicle Breakdown, Maintenance, Preventive Maintenance, General Maintenance, Inspection, Tyre Change / Repair, Battery Issue, Accident Repair, Electrical Work, Washing / Cleaning and Other."},
        {title:"Vehicle OUT, movement history and PTC assets",description:"When work is finished, open Vehicle OUT, select the vehicle currently in the garage, record completed work, work team and remarks, then confirm release. IN History and OUT History show previous movements. PTC assets provides the vehicle and equipment asset register."},
        {title:"Breakdown dashboard and jobs",description:"Every Vehicle IN marked as Breakdown appears automatically in Breakdowns and jobs. Admin and Supervisor can add breakdown reports received from WhatsApp and update the vehicle status to Detecting the issue, Check in Progress, Work in Progress, Waiting for Parts, Parts Received, service center / outside garage, Under Investigation or Completed. Entry, completion, repair and parts waiting times are recorded automatically. When a breakdown is marked Completed, it moves automatically from Active Breakdowns to Breakdown History with its reported date, completion date, repair time and parts order / receipt timeline. Record repair work and the mechanic separately in Daily Maintenance; Vehicle OUT remains a separate step."},
        {title:"Preventive maintenance and Maintenance History",description:"Create recurring maintenance schedules, set work and intervals, record current meter values, due dates and responsible persons. Update status as work progresses. Maintenance History lets you review previous maintenance records."},
        {title:"Parts request, purchasing and receiving workflow",description:"Supervisor creates parts requests for the assigned site. They appear in Admin New Request. Admin enters Request Number and Request Date; the system automatically moves the order to Parts and purchasing. Admin then enters Supplier Company, Invoice Number, Invoice Date and Total Cost. Supervisors record each physical delivery, including partial deliveries, and manage their site’s General Stores stock."},
        {title:"General Stores and purchasing administration",description:"Supervisors manage General Stores stock, quantities and reorder points for their assigned site. Every quantity or detail change is saved in the history. Admin can review all sites and enter Request Number and invoice details."},
        {title:"Tasks and projects, Private chat",description:"Use Tasks and projects to review assigned work, due dates, priority and progress. Use Private chat for work-related coordination. Do not share passwords or confidential access details in chat."},
        {title:"Report Creation and Centralized reports",description:"Use Report Creation to prepare and export operational reports with the available filters and date range. Centralized reports shows totals across available modules. Data visibility remains subject to account permissions."},
        {title:"Administration",description:"Employee directory manages employee information. Users lets you create Supervisor and Manager accounts, assign Supervisor sites and activate or deactivate accounts. Roles and permissions, Master data, Site Management, Audit history, Settings, Historical imports, System health and Ask PTC data support administration and oversight."},
        {title:"Notifications, My profile and Help",description:"Review notifications relevant to your account, maintain your profile and preferences, and use this guide to understand module workflows."},
        {title:"Good practice",description:"Choose the correct site and vehicle before saving. Check PTC ID, quantity, Request Number, supplier and invoice details. Update records promptly and use history pages to verify earlier entries. Dates display as DD-MM-YY. Never use another person's account."}
      ],
      supervisor: [
        {title:"Vehicle IN",description:"Register each vehicle arriving at your assigned site. Select the vehicle, choose the purpose of visit, enter the complaint or problem and add work description or remarks. If you choose Breakdown, the system automatically sends the record to Admin in Breakdowns and jobs. Available purposes include Vehicle Breakdown, Maintenance, Preventive Maintenance, General Maintenance, Inspection, Tyre Change / Repair, Battery Issue, Accident Repair, Electrical Work, Washing / Cleaning and Other."},
        {title:"Vehicle OUT",description:"For Breakdown visits, select the vehicle only after Admin marks its status Completed. Enter the mechanic or technician name, work carried out and parts used, add optional OUT remarks, then confirm Vehicle OUT. Non-breakdown visits can be released through the normal Vehicle OUT process."},
        {title:"IN History and OUT History",description:"Use IN History to review saved vehicle arrivals and OUT History to review released vehicles. Check dates, status, work details and remarks when verifying previous movements."},
        {title:"PTC assets",description:"Use PTC assets to view the asset information available to your assigned site. Check the correct asset details before creating related operational records."},
        {title:"New Parts Request",description:"Create a parts request for your assigned site. Add the required part name or number, quantity, priority and notes, then submit it. The request appears in Admin New Request for Request Number and Date registration."},
        {title:"Parts Order and Received History",description:"Open Parts Order to review purchased and outstanding requests. When parts physically arrive, record the quantity received and remarks. You can record partial deliveries more than once; the order stays open until the full quantity is received. Fully received orders move to Received History."},
        {title:"General Stores",description:"Review and update general-store stock for your assigned site. Enter accurate item details, available quantity, reorder point and remarks. Every saved change is recorded in the General Stores history so previous and updated values can be reviewed."},
        {title:"Good practice",description:"Always work under the correct assigned site. Verify vehicle, part and quantity details before saving. Use IN/OUT and parts histories to check earlier records. Dates display as DD-MM-YY. Contact Admin if a required module or site is missing."}
      ],
      manager: [
        {title:"Manager Dashboard",description:"Review all-site daily activity or choose any date range. The dashboard summarizes vehicle visits, breakdowns, repairs, parts requests, receipts, purchase invoices and costs, site performance and maintenance history. Use Export Excel or Export PDF to download the filtered report. Manager access is view-only; records cannot be created, edited or deleted."},
        {title:"Notifications and My profile",description:"Review account notifications and your Manager profile. Contact Admin if your account or access needs to change."}
      ],
      project_manager: [
        {title:"Breakdown Management Dashboard",description:"Review breakdown records, status and repair timeline. This dashboard is view-only; you cannot add, edit, delete or change breakdown status."},
        {title:"PTC Assets",description:"View the PTC asset register, add new assets, edit asset details and upload asset photos. Deleting asset records is not permitted."},
        {title:"Private Chat",description:"Send and receive private or team messages, including images and common office documents."},
        {title:"Tasks & Projects",description:"Create, edit, assign, update, complete and delete tasks and projects."}
      ],
    };
    const guide = guideByRole[profile.role];
    const roleTitle = profile.role === "admin" ? "Admin user guide" : profile.role === "supervisor" ? "Supervisor user guide" : "Manager user guide";
    return <section className="sitePage">
      <div className="siteIntro"><div><span className="eyebrow dark">SUPPORT · USER MANUAL</span><h1>{roleTitle}</h1><p>This guide shows only the modules available to your signed-in role.</p></div></div>
      <div className="helpGrid">{guide.map((item,index)=><article key={item.title}><h3>{index+1}. {item.title}</h3><p>{item.description}</p></article>)}</div>
    </section>;
  }

  return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">PTC GARAGE</span><h1>Module unavailable</h1><p>This module is not available for the current role.</p></div></div></section>;
}

function Denied(){return <section className="sitePage"><div className="siteError">You do not have permission to access this module.</div></section>;}
function AuditHistory({profile}:{profile:Profile}){
 const [rows,setRows]=useState<any[]>([]);const [people,setPeople]=useState<Record<string,string>>({});const [error,setError]=useState("");
 useEffect(()=>{void(async()=>{const [{data,error},{data:profiles}]=await Promise.all([supabase!.from("audit_logs").select("*").order("created_at",{ascending:false}).limit(500),supabase!.from("profiles").select("user_id,full_name,username")]);if(error)setError(error.message);else setRows(data||[]);setPeople(Object.fromEntries((profiles||[]).map((p:any)=>[p.user_id,p.full_name||p.username||"Team member"])));})();},[]);
 return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Audit history</h1><p>System-recorded changes across operational modules.</p></div></div>{error&&<div className="siteError">{error}</div>}<div className="recordCardGrid">{rows.map(r=><article className="recordCard" key={r.id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{formatDateTime(r.created_at)}</span><h3>{r.action} · {String(r.module||"").replace(/_/g," ")}</h3><small>{people[r.user_id]||"System / service account"}</small></div><span className="recordStatus">Audit</span></div><div className="recordCardFields"><div className="recordCardField"><small>Module</small><b>{String(r.module||"").replace(/_/g," ")}</b></div><div className="recordCardField"><small>Changed fields</small><b>{Array.isArray(r.details?.changed_fields)?r.details.changed_fields.join(", "):Object.keys(r.details||{}).filter(k=>!["site_id","record_id"].includes(k)).join(", ")||"Record activity"}</b></div></div></article>)}{rows.length===0&&<div className="siteEmpty">No audit records found.</div>}</div></section>;
}
function formatStorageSize(value:number){
 const bytes=Math.max(0,Number(value)||0);
 if(bytes<1024)return bytes+" B";
 const units=["KB","MB","GB","TB"];let size=bytes/1024;let unit=0;
 while(size>=1024&&unit<units.length-1){size/=1024;unit++;}
 return size.toFixed(2)+" "+units[unit];
}
function SystemHealth({sites}:{sites:Site[]}){
 const [health,setHealth]=useState<any[]>([]);
 const [usage,setUsage]=useState<any|null>(null);
 const [checked,setChecked]=useState(false);
 const [refreshing,setRefreshing]=useState(false);
 const [storageError,setStorageError]=useState("");
 async function refresh(){
  setRefreshing(true);setStorageError("");
  const tables=["sites","profiles","vehicle_visits","parts_orders","parts_receipts","breakdown_jobs","preventive_maintenance","maintenance_history","maintenance_import_batches","maintenance_import_staging","ptc_assets","general_store_items","tasks_projects"];
  const [checks,storage]=await Promise.all([
   Promise.all(tables.map(async t=>{const {count,error}=await supabase!.from(t).select("*",{count:"exact",head:true});return {table:t,ok:!error,count:count||0,error:error?.message};})),
   supabase!.rpc("get_system_storage_usage")
  ]);
  setHealth(checks);
  if(storage.error){setStorageError(storage.error.message);setUsage(null);}
  else setUsage(storage.data);
  setChecked(true);setRefreshing(false);
 }
 useEffect(()=>{void refresh();},[]);
 const buckets=Array.isArray(usage?.buckets)?usage.buckets:[];
 const databaseQuota=500*1024*1024;
 const fileQuota=1024*1024*1024;
 const databaseUsed=Number(usage?.database_bytes||0);
 const fileUsed=Number(usage?.storage_bytes||0);
 const databaseRemaining=Math.max(0,databaseQuota-databaseUsed);
 const fileRemaining=Math.max(0,fileQuota-fileUsed);
 const databasePercent=databaseQuota?Math.min(100,databaseUsed/databaseQuota*100):0;
 const filePercent=fileQuota?Math.min(100,fileUsed/fileQuota*100):0;
 return <section className="sitePage">
  <div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>System health</h1><p>Database connectivity, database size and Supabase file storage usage.</p></div><div style={{display:"flex",alignItems:"center",gap:12}}><span className="statusActive">{sites.length} sites loaded</span><button className="primaryBtn" type="button" onClick={()=>void refresh()} disabled={refreshing}>{refreshing?"Checking…":"Refresh usage"}</button></div></div>
  <div className="recordCardGrid">
   <article className="recordCard"><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">DATABASE STORAGE</span><h3>Postgres database</h3><small>Actual database size reported by PostgreSQL</small></div><span className={usage?"statusActive":"statusInactive"}>{usage?"Available":"Unavailable"}</span></div><div className="recordCardFields"><div className="recordCardField"><small>Used storage</small><b>{usage?formatStorageSize(databaseUsed):"—"}</b></div><div className="recordCardField"><small>Plan allowance</small><b>{usage?formatStorageSize(databaseQuota):"—"}</b></div><div className="recordCardField"><small>Remaining</small><b>{usage?formatStorageSize(databaseRemaining):"—"}</b></div></div>{usage&&<div style={{height:9,background:"var(--surface-muted,#e8edf0)",borderRadius:99,overflow:"hidden",marginTop:14}}><div style={{height:"100%",width:databasePercent+"%",background:databasePercent>=85?"#dc6b32":"#168653",borderRadius:99}}/></div>}<small>{usage?databasePercent.toFixed(1)+"% of 500 MB database quota used":""}</small></article>
   <article className="recordCard"><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">FILE STORAGE</span><h3>Supabase Storage</h3><small>Total size of stored objects across buckets</small></div><span className={usage?"statusActive":"statusInactive"}>{usage?"Available":"Unavailable"}</span></div><div className="recordCardFields"><div className="recordCardField"><small>Used storage</small><b>{usage?formatStorageSize(fileUsed):"—"}</b></div><div className="recordCardField"><small>Plan allowance</small><b>{usage?formatStorageSize(fileQuota):"—"}</b></div><div className="recordCardField"><small>Remaining</small><b>{usage?formatStorageSize(fileRemaining):"—"}</b></div></div>{usage&&<div style={{height:9,background:"var(--surface-muted,#e8edf0)",borderRadius:99,overflow:"hidden",marginTop:14}}><div style={{height:"100%",width:filePercent+"%",background:filePercent>=85?"#dc6b32":"#168653",borderRadius:99}}/></div>}<small>{usage?filePercent.toFixed(1)+"% of 1 GB file storage quota used":""}</small><div className="recordCardField"><small>Active buckets</small><b>{buckets.length}</b></div></article>
  </div>
  {storageError&&<div className="siteError">Storage usage could not be loaded: {storageError}</div>}
  <div className="siteSectionHeading"><div><h2>Storage by bucket</h2><p>Usage is calculated from the stored file objects in each bucket.</p></div></div>
  <div className="recordCardGrid">{buckets.map((b:any)=><article className="recordCard" key={b.bucket_id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">STORAGE BUCKET</span><h3>{b.bucket_id}</h3><small>{b.public?"Public bucket":"Private bucket"}</small></div><span className="recordStatus">{formatStorageSize(b.used_bytes)}</span></div><div className="recordCardFields"><div className="recordCardField"><small>Used storage</small><b>{formatStorageSize(b.used_bytes)}</b></div><div className="recordCardField"><small>Per-file upload limit</small><b>{b.file_size_limit?formatStorageSize(b.file_size_limit):"Not set"}</b></div></div></article>)}</div>
  {usage?.checked_at&&<p className="siteFootnote">Last checked: {new Date(usage.checked_at).toLocaleString()} · Refresh to fetch the latest figures.</p>}
  <p className="siteFootnote">Quota shown for this organization’s Free plan: 500 MB database size per project and 1 GB file storage across the organization. File-storage remaining is an estimate based on this project’s buckets only; if other projects in the same organization store files, their usage also consumes the shared 1 GB allowance. Per-file upload limits are not the bucket quota.</p>
  {usage&&(databasePercent>=85||filePercent>=85)&&<div className="siteError">Storage warning: {databasePercent>=85?"Database usage is at "+databasePercent.toFixed(1)+"%. ":""}{filePercent>=85?"File storage usage for this project is at "+filePercent.toFixed(1)+"%.":""}Consider reviewing storage before it reaches the limit.</div>}
  <div className="siteSectionHeading"><div><h2>Database connectivity checks</h2><p>Record counts and query status for key application tables.</p></div></div>
  <div className="recordCardGrid">{health.map(h=><article className="recordCard" key={h.table}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">DATABASE COMPONENT</span><h3>{h.table.replace(/_/g," ")}</h3><small>{h.error||"Query successful"}</small></div><span className={h.ok?"statusActive":"statusInactive"}>{h.ok?"Connected":"Error"}</span></div><div className="recordCardFields"><div className="recordCardField"><small>Visible records</small><b>{h.count}</b></div><div className="recordCardField"><small>Check status</small><b>{h.ok?"Passed":"Failed"}</b></div></div><details className="recordCardDetails"><summary>View record details <span>→</span></summary><div className="recordCardFields expanded"><div className="recordCardField"><small>Component</small><b>{h.table.replace(/_/g," ")}</b></div><div className="recordCardField"><small>Diagnostic</small><b>{h.error||"Query successful"}</b></div></div></details></article>)}</div>
  {checked&&<p className="siteFootnote">Checks completed. Table counts are subject to Row Level Security visibility; storage totals are returned only to Admin accounts.</p>}
 </section>;
}
function MasterData({profile}:{profile:Profile}){
 const [rows,setRows]=useState<any[]>([]);const [category,setCategory]=useState("Vehicle Type");const [code,setCode]=useState("");const [label,setLabel]=useState("");const [notice,setNotice]=useState("");
 async function load(){const {data,error}=await supabase!.from("master_data").select("*").order("category").order("label");if(error)setNotice(error.message);else setRows(data||[]);}
 useEffect(()=>{void load();},[]);
 async function add(e:React.FormEvent){e.preventDefault();const {error}=await supabase!.from("master_data").insert({category,code,label});setNotice(error?error.message:"Master data added.");if(!error){setCode("");setLabel("");await load();}}
 return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Master data</h1><p>Maintain reusable dropdown values and classifications.</p></div></div><div className="siteFormCard"><form className="siteForm" onSubmit={add}><div className="siteFields"><label>Category<input value={category} onChange={e=>setCategory(e.target.value)}/></label><label>Code<input value={code} onChange={e=>setCode(e.target.value)} required/></label><label>Label<input value={label} onChange={e=>setLabel(e.target.value)} required/></label></div><div className="siteFormActions"><button className="primaryBtn siteSave">Add value</button></div>{notice&&<div className="siteSuccess">{notice}</div>}</form></div><div className="recordCardGrid">{rows.map(r=><article className="recordCard" key={r.id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{r.category}</span><h3>{r.label}</h3><small>{r.code}</small></div><span className={r.is_active?"statusActive":"statusInactive"}>{r.is_active?"Active":"Inactive"}</span></div><details className="recordCardDetails"><summary>View record details <span>→</span></summary><div className="recordCardFields expanded"><div className="recordCardField"><small>Category</small><b>{r.category}</b></div><div className="recordCardField"><small>Code</small><b>{r.code}</b></div><div className="recordCardField"><small>Label</small><b>{r.label}</b></div></div></details></article>)}{rows.length===0&&<div className="siteEmpty">No master data values found.</div>}</div></section>;
}
function parseCsvRows(input:string):Record<string,any>[] {
 const lines=input.replace(/^\uFEFF/,"").split(/\r?\n/).filter(line=>line.trim().length>0);
 if(lines.length<2) throw new Error("CSV must include a header row and at least one data row.");
 const parseLine=(line:string)=>{
   const cells:string[]=[];let cell="";let quoted=false;
   for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quoted&&line[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(ch===","&&!quoted){cells.push(cell.trim());cell="";}else cell+=ch;}
   if(quoted)throw new Error("CSV contains an unfinished quoted value.");
   cells.push(cell.trim());return cells;
 };
 const headers=parseLine(lines[0]).map(h=>h.replace(/^\uFEFF/,"").trim().toLowerCase().replace(/[\s-]+/g,"_"));
 if(headers.some(h=>!h))throw new Error("CSV header row contains an empty column name.");
 if(new Set(headers).size!==headers.length)throw new Error("CSV has duplicate column names. Please make each header unique.");
 return lines.slice(1).map((line,index)=>{const cells=parseLine(line);if(cells.length>headers.length)throw new Error("CSV row "+(index+2)+" has more values than the header row.");const row:Record<string,any>={};headers.forEach((h,i)=>{const v=cells[i]??"";if(v!=="")row[h]=v;});if(!Object.keys(row).length)throw new Error("CSV row "+(index+2)+" is empty.");return row;});
}
function HistoricalImports({profile}:{profile:Profile}){
 const [raw,setRaw]=useState("");const [notice,setNotice]=useState("");const [table,setTable]=useState("ptc_assets");const [previewCount,setPreviewCount]=useState(0);const [busy,setBusy]=useState(false);const [fileName,setFileName]=useState("");
 const tables=[{value:"ptc_assets",label:"PTC assets"},{value:"general_store_items",label:"General Stores"},{value:"preventive_maintenance",label:"Preventive maintenance"}];
 function normalizeRows(parsed:any):Record<string,any>[] {
   if(!Array.isArray(parsed)&&parsed&&typeof parsed==="object"){const wrapped=parsed.records??parsed.rows??parsed.data??parsed.items;parsed=Array.isArray(wrapped)?wrapped:[parsed];}
   if(!Array.isArray(parsed)||parsed.length===0)throw new Error("No records found. Check that the selected file contains data rows.");
   if(parsed.some((row:any)=>!row||typeof row!=="object"||Array.isArray(row)))throw new Error("Every imported record must be an object with column names.");
   return parsed as Record<string,any>[];
 }
 function parseInput(){
   const input=raw.trim();if(!input)throw new Error("Choose an Excel/CSV/JSON file or paste your historical data first.");
   let parsed:any;
   if(input.startsWith("[")||input.startsWith("{")){try{parsed=JSON.parse(input);}catch{throw new Error("Invalid JSON. Check commas, quotation marks and brackets.");}}
   else parsed=parseCsvRows(input);
   return normalizeRows(parsed);
 }
 async function handleFile(file?:File){
   if(!file)return;
   setNotice("");setPreviewCount(0);setFileName(file.name);
   try{
     const lower=file.name.toLowerCase();let rows:Record<string,any>[]=[];
     if(lower.endsWith(".json")){const parsed=JSON.parse(await file.text());rows=normalizeRows(parsed);}
     else if(lower.endsWith(".csv")){rows=parseCsvRows(await file.text());}
     else if(lower.endsWith(".xlsx")||lower.endsWith(".xls")){
       const XLSX=await import("xlsx");const buffer=await file.arrayBuffer();const workbook=XLSX.read(buffer,{type:"array",cellDates:true});
       const sheet=workbook.Sheets[workbook.SheetNames[0]];
       if(!sheet)throw new Error("The workbook does not contain a worksheet.");
       rows=normalizeRows(XLSX.utils.sheet_to_json(sheet,{defval:null,raw:false}));
     }else throw new Error("Unsupported file. Please select .xlsx, .xls, .csv or .json.");
     if(rows.length>50000)throw new Error("This file contains more than 50,000 rows. Split it into smaller files.");
     setRaw(JSON.stringify(rows));setPreviewCount(rows.length);setNotice(file.name+": "+rows.length+" record(s) loaded. Review the selected destination, then import.");
   }catch(error){setRaw("");setPreviewCount(0);setNotice(error instanceof Error?error.message:"Could not read this file.");}
 }
 function validate(){
   try{const rows=parseInput();if(rows.length>50000)throw new Error("Maximum 50,000 records per import. Split the file into smaller files.");setPreviewCount(rows.length);setNotice(rows.length+" record(s) ready. Data will be imported in batches of 100.");}
   catch(error){setPreviewCount(0);setNotice(error instanceof Error?error.message:"Could not validate the data.");}
 }
 async function importRows(e:React.FormEvent){
   e.preventDefault();if(!supabase||busy)return;
   let rows:Record<string,any>[];
   try{rows=parseInput();if(rows.length>50000)throw new Error("Maximum 50,000 records per import. Split the file into smaller files.");}
   catch(error){setPreviewCount(0);setNotice(error instanceof Error?error.message:"Could not read the data.");return;}
   setBusy(true);let imported=0;setNotice("Importing "+rows.length+" record(s) in batches of 100...");
   const payload=rows.map(row=>{const {id:_internalId,created_by:_createdBy,...fields}=row;return {...fields,created_by:profile.user_id,site_id:fields.site_id||profile.site_id};});
   for(let offset=0;offset<payload.length;offset+=100){
     const batch=payload.slice(offset,offset+100);
     const {error}=await supabase.from(table).insert(batch);
     if(error){setNotice("Import stopped after "+imported+" of "+rows.length+" records. Batch "+(Math.floor(offset/100)+1)+" failed: "+error.message+" Upload the remaining rows separately after correcting the issue.");setPreviewCount(rows.length-imported);setBusy(false);return;}
     imported+=batch.length;setNotice("Imported "+imported+" of "+rows.length+" records...");
   }
   setNotice("Successfully imported all "+imported+" historical record(s) into "+tables.find(x=>x.value===table)?.label+". Existing records were not changed.");
   setRaw("");setFileName("");setPreviewCount(0);setBusy(false);
 }
 return <section className="sitePage">
   <div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Historical imports</h1><p>Import older asset, stores or maintenance records without replacing existing data.</p></div></div>
   <div className="siteFormCard"><form className="siteForm" onSubmit={importRows}>
     <div className="siteFields"><label>Import into<select value={table} onChange={e=>{setTable(e.target.value);setNotice("");setPreviewCount(0);}}>{tables.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></label></div>
     <label>Upload Excel, CSV or JSON file<input type="file" accept=".xlsx,.xls,.csv,.json" disabled={busy} onChange={e=>{void handleFile(e.target.files?.[0]);e.currentTarget.value="";}} /></label>
     {fileName&&<div className="siteFootnote">Selected file: {fileName}</div>}
     <label>Or paste JSON array, JSON object, or CSV<textarea rows={10} value={raw} onChange={e=>{setRaw(e.target.value);setFileName("");setNotice("");setPreviewCount(0);}} placeholder={'CSV example:\nasset_name,asset_type,serial_number\nGenerator,Equipment,GEN-001\n\nJSON example:\n[{"asset_name":"Generator","asset_type":"Equipment"}]'}/></label>
     <div className="siteFormActions"><button type="button" className="secondaryBtn" onClick={validate} disabled={busy}>Validate data</button><button className="primaryBtn siteSave" disabled={busy||!raw.trim()}>{busy?"Importing...":"Import records"}</button></div>
     {previewCount>0&&<div className="siteSuccess">{previewCount.toLocaleString()} record(s) loaded and ready to import in batches of 100.</div>}
     {notice&&<div className={notice.toLowerCase().includes("failed")||notice.toLowerCase().includes("invalid")||notice.toLowerCase().includes("error")||notice.toLowerCase().includes("unsupported")||notice.toLowerCase().includes("stopped")?"siteError":"siteSuccess"}>{notice}</div>}
   </form></div>
   <div className="siteFootnote">Supported: Excel (.xlsx/.xls), CSV and JSON files, plus pasted CSV/JSON. Up to 50,000 records per import, uploaded in batches of 100. The first worksheet is used for Excel files. Use exact database column names in the first row. Imports are additive; existing records are not deleted or overwritten. For site-specific records, include a site_id column or import while signed in to the correct site account.</div>
 </section>;
}
function AskData(){
 const [q,setQ]=useState("");
 const [result,setResult]=useState<any[]>([]);
 const [busy,setBusy]=useState(false);
 const [searched,setSearched]=useState(false);
 const [error,setError]=useState("");
 const sourceNames:Record<string,string>={vehicle_visits:"Vehicle IN / OUT",parts_orders:"Parts orders",breakdown_jobs:"Breakdown jobs",preventive_maintenance:"Preventive maintenance",ptc_assets:"PTC assets"};
 const labels:Record<string,string>={ptc_id:"PTC ID",vehicle_type:"Vehicle / Equipment",purpose_of_visit:"Visit purpose",complaint:"Problem / Complaint",work_description:"Work description",status:"Status",in_at:"Vehicle IN",out_at:"Vehicle OUT",in_remark:"IN remarks",out_remark:"OUT remarks",part_name:"Part name",part_number:"Part number",quantity:"Quantity",order_status:"Order status",request_number:"Request number",invoice_number:"Invoice number",maintenance_work:"Maintenance work",expected_due_date:"Due date",repeat_by:"Schedule type",repeat_interval:"Repeat interval",asset_name:"Asset name",asset_type:"Asset type",serial_number:"Serial number",make_model:"Make / Model",priority:"Priority",assigned_to:"Assigned to",started_at:"Work started",completed_at:"Completed",remarks:"Remarks",created_at:"Created",updated_at:"Last updated",};
 const important=["ptc_id","vehicle_type","asset_name","part_name","part_number","maintenance_work","complaint","work_description","purpose_of_visit","status","order_status","priority","request_number","invoice_number","quantity","in_at","out_at","expected_due_date","created_at"];
 const label=(key:string)=>labels[key]||key.replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase());
 const value=(key:string,v:any)=>{
   if(v===null||v===undefined||v==="")return "—";
   if(typeof v==="boolean")return v?"Yes":"No";
   if(Array.isArray(v))return v.length?v.map((item:any)=>typeof item==="object"?Object.entries(item).map(([k,x])=>label(k)+": "+String(x??"—")).join(" · "):String(item)).join(" | "):"—";
   if(typeof v==="object")return Object.entries(v).map(([k,x])=>label(k)+": "+String(x??"—")).join(" · ")||"—";
   if(/date|(^|_)(at|time)$/i.test(key)&&!Number.isNaN(Date.parse(String(v))))return formatDateTime(v);
   return String(v);
 };
 const cardStyle:React.CSSProperties={background:"#fff",border:"1px solid #e4e9ee",borderRadius:14,padding:18,boxShadow:"0 3px 12px rgba(16,24,40,.04)"};
 const fieldStyle:React.CSSProperties={background:"#f7f9fb",borderRadius:10,padding:"10px 12px",minWidth:0};
 async function search(e:React.FormEvent){
   e.preventDefault();const db=supabase;if(!q.trim()||!db)return;
   setBusy(true);setError("");setSearched(true);
   const terms=q.trim();
   const tables=["vehicle_visits","parts_orders","breakdown_jobs","preventive_maintenance","ptc_assets"];
   const responses=await Promise.all(tables.map(async table=>{
     const {data,error}=await db.from(table).select("*").limit(500);
     if(error)return {table,error:error.message,rows:[] as any[]};
     return {table,error:"",rows:(data||[]).filter((r:any)=>JSON.stringify(r).toLowerCase().includes(terms.toLowerCase()))};
   }));
   const failures=responses.filter(x=>x.error);
   const found=responses.flatMap(x=>x.rows.map((r:any)=>({table:x.table,...r})));
   setResult(found.slice(0,100));
   if(failures.length===tables.length)setError("Could not search records. Please check your database connection and access permissions.");
   else if(failures.length)setError("Some record categories could not be searched. Results below may be incomplete.");
   setBusy(false);
 }
 return <section className="sitePage">
   <div className="siteIntro"><div><span className="eyebrow dark">PTC DATA ASSISTANT</span><h1>Ask PTC Data</h1><p>Search vehicle, breakdown, maintenance, parts and asset records using a PTC ID or keyword.</p></div></div>
   <form onSubmit={search} style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center",background:"#fff",border:"1px solid #e4e9ee",borderRadius:14,padding:14,marginBottom:18}}>
     <input style={{flex:"1 1 260px",minWidth:0}} value={q} onChange={e=>setQ(e.target.value)} placeholder="Search PTC ID, vehicle, part, complaint or request number..." required/>
     <button className="primaryBtn siteSave" disabled={busy}>{busy?"Searching...":"Search records"}</button>
     <button type="button" className="secondaryBtn" disabled={busy||!q} onClick={()=>{setQ("");setResult([]);setSearched(false);setError("");}}>Clear</button>
   </form>
   {error&&<div className="siteError" style={{marginBottom:14}}>{error}</div>}
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,margin:"8px 0 14px",flexWrap:"wrap"}}>
     <div><h3 style={{margin:0,fontSize:18,color:"#172b3a"}}>{searched?"Search results":"Ready to search"}</h3><p style={{margin:"4px 0 0",color:"#718096",fontSize:13}}>{busy?"Searching available records...":searched?(result.length+" record"+(result.length===1?"":"s")+" found"+(result.length===100?" (showing first 100)":"")):"Enter a PTC ID or keyword to find matching records."}</p></div>
     {result.length>0&&<span className="siteCount">{result.length} Results</span>}
   </div>
   {busy?<div className="siteEmpty">Searching records...</div>:result.length===0&&searched?<div className="siteEmpty">No matching records found. Try another PTC ID or keyword.</div>:<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,420px),1fr))",gap:14}}>
     {result.map((r,i)=>{
       const id=String(r.id||r.table+"-"+i);
       const headline=r.ptc_id||r.part_name||r.asset_name||r.maintenance_work||r.request_number||r.complaint||("Record "+(i+1));
       const mainKeys=important.filter(k=>r[k]!==null&&r[k]!==undefined&&r[k]!==""&&k!=="created_at"&&k!=="site_id");
       const shown=mainKeys.slice(0,6);
       return <article key={r.table+"-"+id} style={cardStyle}>
         <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12,marginBottom:13}}>
           <div style={{minWidth:0}}><span style={{fontSize:11,fontWeight:700,letterSpacing:".07em",color:"#087a46",textTransform:"uppercase"}}>{sourceNames[r.table]||r.table.replace(/_/g," ")}</span><h3 style={{margin:"5px 0 0",fontSize:19,color:"#172b3a",overflowWrap:"anywhere"}}>{String(headline)}</h3></div>
           <span style={{fontSize:11,fontWeight:700,background:/complete|received|out|active/i.test(String(r.status||r.order_status||""))?"#e7f6ed":"#eef3f8",color:/complete|received|out|active/i.test(String(r.status||r.order_status||""))?"#187044":"#425466",borderRadius:20,padding:"6px 10px",whiteSpace:"nowrap"}}>{String(r.status||r.order_status||"Record")}</span>
         </div>
         <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(135px,1fr))",gap:8}}>
           {shown.map(k=><div key={k} style={fieldStyle}><div style={{fontSize:10,fontWeight:700,color:"#718096",textTransform:"uppercase",marginBottom:4}}>{label(k)}</div><div style={{fontSize:13,color:"#243746",overflowWrap:"anywhere",fontWeight:600}}>{value(k,r[k])}</div></div>)}
         </div>
         <details style={{marginTop:13,borderTop:"1px solid #edf0f3",paddingTop:10}}>
           <summary style={{cursor:"pointer",fontWeight:700,fontSize:13,color:"#087a46",outline:"none"}}>View complete record details</summary>
           <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:8,marginTop:12}}>
             {Object.entries(r).filter(([k,v])=>!["id","site_id","created_by","user_id","linked_user_id","sender_id","recipient_id"].includes(k)&&v!==null&&v!==undefined&&v!=="").map(([k,v])=><div key={k} style={fieldStyle}><div style={{fontSize:10,fontWeight:700,color:"#718096",textTransform:"uppercase",marginBottom:4}}>{label(k)}</div><div style={{fontSize:13,color:"#243746",overflowWrap:"anywhere",whiteSpace:"pre-wrap"}}>{value(k,v)}</div></div>)}
           </div>
         </details>
       </article>;
     })}
   </div>}
   <div className="siteFootnote" style={{marginTop:18}}>Search results show only records permitted by your signed-in account and Supabase access policies. This screen does not edit or delete any records.</div>
 </section>;
}
function CentralReports({profile,sites}:{profile:Profile;sites:Site[]}){
 const [summary,setSummary]=useState<any[]>([]);
 useEffect(()=>{void(async()=>{const tables=false?["parts_orders","parts_receipts","general_store_items"]:["vehicle_visits","parts_orders","parts_receipts","breakdown_jobs","preventive_maintenance","maintenance_history","ptc_assets","general_store_items","tasks_projects"];const rows=await Promise.all(tables.map(async t=>{const {count}=await supabase!.from(t).select("*",{count:"exact",head:true});return {name:t,count:count||0};}));setSummary(rows);})();},[]);
 return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">INSIGHTS</span><h1>Centralized reports</h1><p>Live record totals across available operational modules.</p></div></div><div className="moduleStats">{summary.map(x=><article key={x.name}><small>{x.name.replace(/_/g," ")}</small><b>{x.count}</b></article>)}</div><p className="siteFootnote">Counts reflect the signed-in role&apos;s permitted data. For date-range vehicle exports, use Report Creation.</p></section>;
}