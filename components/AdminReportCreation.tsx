"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/date-format";
import DateInput from "@/components/DateInput";
import { CalendarDays, FileSpreadsheet, FileText, RefreshCw, CarFront, AlertTriangle, Wrench, CheckCircle2, Clock3 } from "lucide-react";

type Site = { id: string; name: string };
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0,10); };
async function fetchAll(query: any) {
  const rows: any[] = [];
  for (let offset=0;;offset+=1000) {
    const {data,error}=await query.range(offset,offset+999);
    if(error) throw error;
    const page=data||[]; rows.push(...page);
    if(page.length<1000) break;
  }
  return rows;
}
const closed = (status: any) => /^(completed|done|closed)$/i.test(String(status||"").trim());
const cell = (value:any) => String(value??"—");

export default function AdminReportCreation() {
  const [from,setFrom]=useState(today);
  const [to,setTo]=useState(today);
  const [siteId,setSiteId]=useState("all");
  const [kind,setKind]=useState("all");
  const [sites,setSites]=useState<Site[]>([]);
  const [breakdowns,setBreakdowns]=useState<any[]>([]);
  const [maintenance,setMaintenance]=useState<any[]>([]);
  const [preventive,setPreventive]=useState<any[]>([]);
  const [loading,setLoading]=useState(false);
  const [generated,setGenerated]=useState(false);
  const [error,setError]=useState("");
  const [updated,setUpdated]=useState("");

  function applyPreset(value:string){
    const now=new Date();
    const asISO=(d:Date)=>{const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,10);};
    const start=new Date(now); const end=new Date(now);
    if(value==="week"){
      const day=(now.getDay()+6)%7; start.setDate(now.getDate()-day);
    } else if(value==="last7"){
      start.setDate(now.getDate()-6);
    } else if(value==="month"){
      start.setDate(1);
    } else if(value==="lastmonth"){
      start.setDate(1); start.setMonth(start.getMonth()-1); end.setDate(0);
    }
    setFrom(asISO(start)); setTo(asISO(end));
  }

  const generate=useCallback(async()=>{
    if(!supabase||!from||!to||from>to){setError("Please select a valid date range.");return;}
    setLoading(true);setError("");setGenerated(false);
    try {
      const start=new Date(from+"T00:00:00").toISOString();
      const end=new Date(to+"T23:59:59.999").toISOString();
      const applySite=(q:any)=>siteId==="all"?q:q.eq("site_id",siteId);
      const [siteRows,bRows,mRows,pRows]=await Promise.all([
        fetchAll(supabase.from("sites").select("id,name").order("name")),
        fetchAll(applySite(supabase.from("breakdown_jobs").select("*").gte("created_at",start).lte("created_at",end).order("created_at",{ascending:false}))),
        fetchAll(applySite(supabase.from("maintenance_history").select("*").gte("maintenance_date",from).lte("maintenance_date",to).order("maintenance_date",{ascending:false}))),
        fetchAll(applySite(supabase.from("preventive_maintenance").select("*").gte("expected_due_date",from).lte("expected_due_date",to).order("expected_due_date",{ascending:false})))
      ]);
      setSites(siteRows||[]);
      setBreakdowns((bRows||[]).filter((r:any)=>kind==="all"||kind==="breakdown"));
      setMaintenance((mRows||[]).filter((r:any)=>String(r.source_sheet||"").toLowerCase()==="daily maintenance" && (kind==="all"||kind==="general")));
      setPreventive((pRows||[]).filter((r:any)=>kind==="all"||kind==="preventive"));
      setUpdated(formatDateTime(new Date().toISOString()));
      setGenerated(true);
    } catch(e:any) { setError("Could not generate report: "+(e?.message||"Unknown error")); }
    finally { setLoading(false); }
  },[from,to,siteId,kind]);

  useEffect(()=>{void generate();},[generate]);

  const siteName=(id:string)=>sites.find(s=>s.id===id)?.name||"—";
  const breakdownRows=useMemo(()=>breakdowns.map(r=>({
    "Date":r.reported_date?formatDate(r.reported_date):r.created_at?formatDate(r.created_at):"—",
    "PTC ID":r.ptc_id||"—","Site":r.source_site||siteName(r.site_id),"Category":r.problem_category||"—",
    "Problem":r.complaint||"—","Status":r.status||"—","Priority":r.priority||"—","Assigned To":r.assigned_to||"—","Remarks":r.remarks||"—"
  })),[breakdowns,sites]);
  const maintenanceRows=useMemo(()=>maintenance.map(r=>({
    "Date":r.maintenance_date?formatDate(r.maintenance_date):"—","PTC ID":r.ptc_id||"—",
    "Site":r.source_site||siteName(r.site_id),"Work / Spare Parts":r.work_spare_parts||"",
    "Work Description":r.work_description||"","Quantity":r.quantity??"","Unit":r.unit||"",
    "Mechanic":r.mechanic_name||"","Reference":r.work_reference||r.ref_number||"","Remarks":r.remark||r.remarks||""
  })),[maintenance,sites]);
  const preventiveRows=useMemo(()=>preventive.map(r=>({
    "Due Date":r.expected_due_date?formatDate(r.expected_due_date):"—","PTC ID":r.ptc_id||"—",
    "Site":siteName(r.site_id),"Vehicle":r.vehicle_type||"—","Maintenance Work":r.maintenance_work||"—",
    "Responsible Person":r.responsible_person||"—","Status":r.status||"—"
  })),[preventive,sites]);
  const uniqueIds=new Set([...breakdowns,...maintenance,...preventive].map(r=>String(r.ptc_id||"").trim()).filter(Boolean));
  const closedCount=breakdowns.filter(r=>closed(r.status)).length;
  const openCount=breakdowns.length-closedCount;
  const totalEvents=breakdowns.length+maintenance.length;
  const summary=[
    {"Metric":"Unique PTC IDs","Count":uniqueIds.size},
    {"Metric":"Total Breakdown + General Maintenance Jobs","Count":totalEvents},
    {"Metric":"Breakdown Events","Count":breakdowns.length},
    {"Metric":"Breakdowns Open","Count":openCount},
    {"Metric":"Breakdowns Closed","Count":closedCount},
    {"Metric":"General Maintenance Jobs","Count":maintenance.length},
    {"Metric":"Preventive Maintenance Schedules","Count":preventive.length}
  ];
  const allRows=[...breakdownRows.map(r=>({...r,"Record Type":"Breakdown"})),...maintenanceRows.map(r=>({...r,"Record Type":"General Maintenance"})),...preventiveRows.map(r=>({...r,"Record Type":"Preventive Maintenance"}))];

  function downloadExcel(){
    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet([
      {"Report Period":formatDate(from)+" to "+formatDate(to),"Site":siteId==="all"?"All Sites":siteName(siteId),"Report Type":kind==="all"?"All":kind},
      ...summary
    ]),"Summary");
    if(kind==="all"||kind==="breakdown") XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(breakdownRows.length?breakdownRows:[{"No records":"No breakdown records"}]),"Breakdown Details");
    if(kind==="all"||kind==="general") XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(maintenanceRows.length?maintenanceRows:[{"No records":"No daily maintenance jobs"}]),"General Maintenance");
    if(kind==="all"||kind==="preventive") XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(preventiveRows.length?preventiveRows:[{"No records":"No preventive maintenance schedules"}]),"Preventive Maintenance");
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(allRows.length?allRows:[{"No records":"No records in selected period"}]),"All Work Events");
    XLSX.writeFile(wb,"PTC_Garage_Performance_"+from+"_to_"+to+".xlsx");
  }
  function downloadPdf(){
    const w=window.open("","_blank","width=1100,height=800"); if(!w){setError("Please allow pop-ups to create the PDF.");return;}
    const esc=(v:any)=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]||c));
    const table=(title:string,rows:any[])=>{const cols=rows.length?Object.keys(rows[0]):["Information"];return "<h2>"+esc(title)+"</h2><table><thead><tr>"+cols.map(c=>"<th>"+esc(c)+"</th>").join("")+"</tr></thead><tbody>"+(rows.length?rows.map(r=>"<tr>"+cols.map(c=>"<td>"+esc(r[c])+"</td>").join("")+"</tr>").join(""):"<tr><td>No records</td></tr>")+"</tbody></table>";};
    const html="<!doctype html><html><head><meta charset='utf-8'><title>PTC Garage Performance Report</title><style>body{font:12px Arial;color:#172033;padding:24px}h1{font-size:22px}h2{font-size:16px;margin:22px 0 8px}table{width:100%;border-collapse:collapse;margin-bottom:18px;font-size:10px}th,td{border:1px solid #cbd5e1;padding:7px;text-align:left}th{background:#eef2f7}@media print{@page{size:landscape;margin:12mm}}</style></head><body><h1>PTC Garage – Performance Report</h1><p>Period: "+esc(formatDate(from))+" to "+esc(formatDate(to))+" | Site: "+esc(siteId==="all"?"All Sites":siteName(siteId))+"</p>"+table("Summary",summary)+((kind==="all"||kind==="breakdown")?table("Breakdown Details",breakdownRows):"")+((kind==="all"||kind==="general")?table("General Maintenance",maintenanceRows):"")+((kind==="all"||kind==="preventive")?table("Preventive Maintenance",preventiveRows):"")+"</body></html>";
    w.document.open();w.document.write(html);w.document.close();w.focus();w.print();
  }

  const card=(title:string,value:number,Icon:any,sub:string)=><div style={{border:"1px solid #e2e8f0",borderRadius:13,padding:15,background:"#fff",display:"flex",gap:12,alignItems:"center"}}><span style={{padding:10,borderRadius:11,background:"#eff6ff",color:"#1d4ed8"}}><Icon size={20}/></span><div><div style={{fontSize:11,fontWeight:800,color:"#64748b"}}>{title}</div><div style={{fontSize:25,fontWeight:800,color:"#172554"}}>{value.toLocaleString("en-AE")}</div><div style={{fontSize:10,color:"#64748b"}}>{sub}</div></div></div>;
  const table=(title:string,rows:any[])=> <section style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:14,padding:15,marginTop:14}}><h3 style={{margin:"0 0 10px",fontSize:15,color:"#17324d"}}>{title} · {rows.length}</h3>{rows.length?<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:11}}><thead><tr>{Object.keys(rows[0]).map(k=><th key={k} style={{textAlign:"left",padding:8,background:"#f1f5f9",whiteSpace:"nowrap"}}>{k}</th>)}</tr></thead><tbody>{rows.slice(0,100).map((r,i)=><tr key={i}>{Object.keys(rows[0]).map(k=><td key={k} style={{padding:8,borderTop:"1px solid #edf1f5",whiteSpace:"nowrap"}}>{cell(r[k])}</td>)}</tr>)}</tbody></table>{rows.length>100&&<p style={{fontSize:11,color:"#64748b"}}>Showing first 100 rows here. Excel/PDF includes all loaded records.</p>}</div>:<p style={{fontSize:12,color:"#64748b"}}>No records in this date range.</p>}</section>;

  return <main className="sitePage">
    <div className="siteIntro"><div><span className="eyebrow dark">ADMIN REPORT CENTRE</span><h1>Performance Report Creation</h1><p>Generate weekly, monthly or custom date-range reports with repeat breakdowns and maintenance jobs counted as separate events.</p></div></div>
    <section className="siteFormCard"><div className="siteFormTitle"><div className="siteIcon"><CalendarDays size={20}/></div><div><h3>Report Filters</h3><p>PTC IDs are counted once; every breakdown and maintenance job is counted individually.</p></div></div>
      <div className="siteFields">
        <label>Quick Range<select defaultValue="custom" onChange={e=>{if(e.target.value!=="custom")applyPreset(e.target.value);}}><option value="custom">Custom Date Range</option><option value="week">This Week</option><option value="last7">Last 7 Days</option><option value="month">This Month</option><option value="lastmonth">Previous Month</option></select></label>
        <label>From Date<DateInput value={from} max={to} onChange={setFrom} required/></label>
        <label>To Date<DateInput value={to} min={from} onChange={setTo} required/></label>
        <label>Site<select value={siteId} onChange={e=>setSiteId(e.target.value)}><option value="all">All Sites</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>Report Type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="all">All Reports</option><option value="breakdown">Breakdown</option><option value="general">General Maintenance</option><option value="preventive">Preventive Maintenance</option></select></label>
      </div>
      <div className="siteFormActions"><button className="primaryBtn siteSave" type="button" onClick={()=>void generate()} disabled={loading}><RefreshCw size={16}/>{loading?"Generating...":"Generate Report"}</button><button className="secondaryBtn" type="button" onClick={downloadExcel} disabled={!generated||loading}><FileSpreadsheet size={16}/> Excel</button><button className="secondaryBtn" type="button" onClick={downloadPdf} disabled={!generated||loading}><FileText size={16}/> PDF</button></div>
      {error&&<p role="alert" className="siteError">{error}</p>}
      {generated&&<p className="siteSuccess">Report generated · {formatDate(from)} to {formatDate(to)} · Last updated {updated}</p>}
    </section>
    {generated&&<><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:10,marginTop:14}}>
      {card("UNIQUE PTC IDs",uniqueIds.size,CarFront,"Distinct vehicles in selected report")}
      {card("TOTAL WORK EVENTS",totalEvents,ClipboardListIcon,"Breakdown + general maintenance jobs")}
      {card("BREAKDOWN EVENTS",breakdowns.length,AlertTriangle,"Repeated events counted separately")}
      {card("OPEN BREAKDOWNS",openCount,Clock3,"Not completed / done / closed")}
      {card("CLOSED BREAKDOWNS",closedCount,CheckCircle2,"Completed / done / closed")}
      {card("GENERAL MAINTENANCE",maintenance.length,Wrench,"Individual daily work entries")}
    </div>
    {(kind==="all"||kind==="breakdown")&&table("Breakdown Details",breakdownRows)}
    {(kind==="all"||kind==="general")&&table("General Maintenance Details",maintenanceRows)}
    {(kind==="all"||kind==="preventive")&&table("Preventive Maintenance Details",preventiveRows)}
    </>}
  </main>;
}
function ClipboardListIcon(props:any){return <FileSpreadsheet {...props}/>;}
