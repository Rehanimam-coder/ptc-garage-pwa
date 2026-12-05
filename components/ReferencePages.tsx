"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/date-format";
import DateInput from "@/components/DateInput";
import ProfileAvatar from "@/components/ProfileAvatar";
import { Activity, AlertTriangle, CalendarDays, CheckCircle2, Clock3, FileBarChart2, KeyRound, Search, ShieldCheck, UserRound, Wrench, ArrowRight, Bell, Gauge, Camera, Package, PackageCheck, Boxes, ClipboardList } from "lucide-react";

type Profile = { user_id:string; username:string|null; full_name:string; role:"admin"|"supervisor"|"storekeeper"|"manager"; site_id:string|null; is_active:boolean; avatar_url?:string|null };
type Site = { id:string; name:string; is_active:boolean };
type Props = { section:string; profile:Profile; sites:Site[]; onNavigate:(section:string)=>void; language:"en"|"ar"; onLanguageChange:(language:"en"|"ar")=>void; onAvatarChange:(path:string)=>void };

const panel:React.CSSProperties={background:"#fff",border:"1px solid #e1e8f0",borderRadius:18,padding:22,boxShadow:"0 5px 18px rgba(18,38,63,.035)"};
const label:React.CSSProperties={fontSize:12,color:"#64748b",display:"block",marginBottom:6};
const button:React.CSSProperties={border:"1px solid #cbd5e1",background:"#fff",borderRadius:11,padding:"10px 14px",fontWeight:600,cursor:"pointer",color:"#17324d"};
const greenButton:React.CSSProperties={...button,background:"#08683d",borderColor:"#08683d",color:"#fff"};
const field:React.CSSProperties={width:"100%",border:"1px solid #cbd5e1",borderRadius:10,padding:"11px 12px",fontSize:14,background:"#fff",color:"#102033"};
const grid:React.CSSProperties={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,220px),1fr))",gap:14};
const title:React.CSSProperties={fontSize:28,fontWeight:800,color:"#101828",margin:"0 0 6px"};
const muted:React.CSSProperties={color:"#64748b",fontSize:14};

export default function ReferencePages({section,profile,sites,onNavigate,language,onLanguageChange,onAvatarChange}:Props){
 const [breakdowns,setBreakdowns]=useState<any[]>([]);
 const [pm,setPm]=useState<any[]>([]);
 const [tasks,setTasks]=useState<any[]>([]);
 const [visits,setVisits]=useState<any[]>([]);
 const [maintenanceHistory,setMaintenanceHistory]=useState<any[]>([]);
 const [assets,setAssets]=useState<any[]>([]);
 const [partsOrders,setPartsOrders]=useState<any[]>([]);
 const [partsReceipts,setPartsReceipts]=useState<any[]>([]);
 const [storeItems,setStoreItems]=useState<any[]>([]);
 const [storeHistory,setStoreHistory]=useState<any[]>([]);
 const [loadError,setLoadError]=useState("");
 const [loading,setLoading]=useState(false);
 const [search,setSearch]=useState("");
 const [moduleFilter,setModuleFilter]=useState("all");
 const [actionTab,setActionTab]=useState("decisions");
 const [from,setFrom]=useState("");
 const [to,setTo]=useState("");
 const [tab,setTab]=useState("profile");
 const [password,setPassword]=useState("");
 const [confirmPassword,setConfirmPassword]=useState("");
 const [notice,setNotice]=useState("");
 const [saving,setSaving]=useState(false);
 const [preferences,setPreferences]=useState({compact:false,notifications:true});
 const [avatarPath,setAvatarPath]=useState(profile.avatar_url||"");
 const [avatarUploading,setAvatarUploading]=useState(false);
 const [avatarNotice,setAvatarNotice]=useState("");
 useEffect(()=>{setAvatarPath(profile.avatar_url||"");},[profile.avatar_url]);
 async function uploadProfilePhoto(event:React.ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0]; event.target.value=""; if(!file)return;
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)){setAvatarNotice("Choose a JPG, PNG or WebP image.");return;}
  if(file.size>2*1024*1024){setAvatarNotice("Photo must be 2 MB or smaller.");return;}
  const ext=file.type==="image/jpeg"?"jpg":file.type==="image/png"?"png":"webp";
  const path=profile.user_id+"/avatar."+ext;
  setAvatarUploading(true);setAvatarNotice("");
  const {error:uploadError}=await supabase!.storage.from("avatars").upload(path,file,{upsert:true,contentType:file.type,cacheControl:"3600"});
  if(uploadError){setAvatarNotice("Photo upload failed: "+uploadError.message);setAvatarUploading(false);return;}
  const {error:updateError}=await supabase!.from("profiles").update({avatar_url:path,updated_at:new Date().toISOString()}).eq("user_id",profile.user_id);
  if(updateError){setAvatarNotice("Photo uploaded but profile could not be updated: "+updateError.message);}
  else{setAvatarPath(path);onAvatarChange(path);setAvatarNotice("Profile photo updated successfully.");}
  setAvatarUploading(false);
 }

 const siteName=(id:string|null)=>sites.find(s=>s.id===id)?.name||"—";
 const canSeeVehicles=profile.role!=="storekeeper";
 async function load(){
  if(!supabase)return;
  setLoading(true);setLoadError("");
  const fetchAll=async(query:any)=>{const rows:any[]=[];for(let offset=0;;offset+=1000){const result=await query.range(offset,offset+999);if(result.error)throw result.error;const page=result.data||[];rows.push(...page);if(page.length<1000)break;}return rows;};
  try{
   const jobs:any[]=[
    fetchAll(supabase.from("tasks_projects").select("*").order("due_date",{ascending:true})),
    fetchAll(supabase.from("parts_orders").select("*").order("created_at",{ascending:false})),
    fetchAll(supabase.from("parts_receipts").select("*").order("received_at",{ascending:false}))
   ];
   if(canSeeVehicles)jobs.push(
    fetchAll(supabase.from("preventive_maintenance").select("*").order("expected_due_date",{ascending:true})),
    fetchAll(supabase.from("breakdown_jobs").select("*").order("reported_date",{ascending:false})),
    fetchAll(supabase.from("vehicle_visits").select("*").order("in_at",{ascending:false})),
    fetchAll(supabase.from("maintenance_history").select("*").order("maintenance_date",{ascending:false})),
    fetchAll(supabase.from("ptc_assets").select("*").order("ptc_id"))
   );
   if(profile.role==="storekeeper")jobs.push(
    fetchAll(supabase.from("general_store_items").select("*").order("item_name")),
    fetchAll(supabase.from("general_store_item_history").select("*").order("changed_at",{ascending:false}))
   );
   const results=await Promise.all(jobs);
   const [taskRows,orderRows,receiptRows]=results;
   let pmRows:any[]=[],breakdownRows:any[]=[],visitRows:any[]=[],historyRows:any[]=[],assetRows:any[]=[],stockRows:any[]=[],stockHistoryRows:any[]=[];
   let index=3;
   if(canSeeVehicles){pmRows=results[index++];breakdownRows=results[index++];visitRows=results[index++];historyRows=results[index++];assetRows=results[index++];}
   if(profile.role==="storekeeper"){stockRows=results[index++];stockHistoryRows=results[index++];}
   const assignedSite=sites.find(s=>s.id===profile.site_id);
   const siteMatch=(row:any)=>profile.role!=="supervisor"||!profile.site_id||row.site_id===profile.site_id||String(row.source_site||"").trim().toLowerCase()===String(assignedSite?.name||"").trim().toLowerCase();
   setTasks((taskRows||[]).filter(siteMatch));
   const visibleOrders=(orderRows||[]).filter(siteMatch);
   setPartsOrders(visibleOrders);
   const orderIds=new Set(visibleOrders.map((o:any)=>o.id));
   setPartsReceipts((receiptRows||[]).filter((r:any)=>orderIds.has(r.order_id)));
   setPm((pmRows||[]).filter(siteMatch));setBreakdowns((breakdownRows||[]).filter(siteMatch));setVisits((visitRows||[]).filter(siteMatch));
   setMaintenanceHistory((historyRows||[]).filter(siteMatch));setAssets((assetRows||[]).filter(siteMatch));
   setStoreItems(stockRows||[]);setStoreHistory(stockHistoryRows||[]);
  }catch(error:any){setLoadError("Some dashboard data could not be loaded: "+(error?.message||"Unknown error"));}
  setLoading(false);
 }
 useEffect(()=>{void load();},[section,profile.user_id]);
 const actions=useMemo(()=>{
  const today=new Date().toISOString().slice(0,10);
  const taskItems=tasks.filter(x=>!["Completed","Cancelled"].includes(x.status)).map(x=>({id:x.id,module:"Task",reference:"",title:x.title,due:x.due_date,updated:x.updated_at||x.created_at,status:x.due_date&&x.due_date<today?"Overdue":x.status,site:x.site_id,detail:x.description||"Task / project"}));
  const pmItems=pm.filter(x=>x.status==="Active"&&x.expected_due_date).map(x=>({id:x.id,module:"Preventive maintenance",reference:x.ptc_id,title:x.maintenance_work,due:x.expected_due_date,updated:x.updated_at||x.created_at,status:x.expected_due_date<today?"Overdue":"Scheduled",site:x.site_id,detail:x.vehicle_type||x.repeat_by}));
  const breakdownItems=breakdowns.filter(x=>!x.completed_at&&!/^(completed|complete|done|closed|cancelled)$/i.test(String(x.status||"").trim())).map(x=>({id:x.id,module:"Breakdown",reference:x.ptc_id||"",title:x.complaint,due:null,updated:x.reported_date||x.updated_at||x.created_at,status:x.status,site:x.site_id,detail:x.vehicle_type}));
  return [...taskItems,...pmItems,...breakdownItems].sort((a,b)=>(a.due||"9999-12-31").localeCompare(b.due||"9999-12-31")||(a.updated||"").localeCompare(b.updated||""));
 },[tasks,pm,breakdowns]);
 const filteredActions=actions.filter(x=>(moduleFilter==="all"||x.module===moduleFilter)&&(!search||[x.title,x.reference,x.module,x.detail].join(" ").toLowerCase().includes(search.toLowerCase())));
 const activeBreakdowns=breakdowns.filter(x=>!x.completed_at&&!/^(completed|complete|done|closed|cancelled)$/i.test(String(x.status||"").trim()));
 const critical=breakdowns.filter(x=>["High","Urgent"].includes(x.priority)&&!x.completed_at&&!/^(completed|complete|done|closed|cancelled)$/i.test(String(x.status||"").trim()));
 const overduePm=pm.filter(x=>x.status==="Active"&&x.expected_due_date&&x.expected_due_date<new Date().toISOString().slice(0,10));
 const overdueTasks=tasks.filter(x=>x.status!=="Completed"&&x.due_date&&x.due_date<new Date().toISOString().slice(0,10));
 const completedToday=breakdowns.filter(x=>x.status==="Completed"&&x.updated_at?.slice(0,10)===new Date().toISOString().slice(0,10)).length;
 const completionRate=breakdowns.length?Math.round(breakdowns.filter(x=>x.status==="Completed").length/breakdowns.length*1000)/10:0;
 const visibleVisits=visits.filter(v=>(!from||v.in_at?.slice(0,10)>=from)&&(!to||v.in_at?.slice(0,10)<=to));
 const metric=(name:string,value:number,icon:any,desc:string,target:string)=> <button onClick={()=>onNavigate(target)} style={{...panel,textAlign:"left",cursor:"pointer",minHeight:150}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><span style={{background:"#eff6f3",padding:10,borderRadius:12,color:"#08683d"}}>{icon}</span><ArrowRight size={18} color="#94a3b8"/></div><div style={{...muted,marginTop:12}}>{name}</div><div style={{fontSize:32,fontWeight:800,color:"#111827"}}>{value}</div><small style={muted}>{desc}</small></button>;

 if(section==="my-actions")return <section style={{padding:24,display:"grid",gap:20}}>
  <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><h1 style={title}>My actions</h1><p style={muted}>Review tasks and records that require action. Open an item to view its details and next steps.</p></div><span style={{border:"1px solid #087a46",borderRadius:30,padding:"9px 14px",color:"#08683d",background:"#effaf4"}}>{filteredActions.length} actions</span></div>
  <div style={{...panel,display:"grid",gridTemplateColumns:"minmax(240px,2fr) minmax(180px,1fr) auto",gap:14,alignItems:"end"}}>
   <label>Search reference or title<input style={field} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by reference or title"/></label>
   <label>Module<select style={field} value={moduleFilter} onChange={e=>setModuleFilter(e.target.value)}><option value="all">All modules</option><option>Task</option><option>Breakdown</option><option>Preventive maintenance</option></select></label>
   <button style={greenButton} onClick={()=>void load()}><Search size={16}/></button>
   <div style={{gridColumn:"1/-1",...muted}}>Items are ordered by due date, followed by the oldest update. Open a record to review its details.</div>
   <div style={{display:"flex",gap:10,gridColumn:"1/-1"}}><button style={actionTab==="decisions"?greenButton:button} onClick={()=>setActionTab("decisions")}>Pending actions</button><button style={actionTab==="all"?greenButton:button} onClick={()=>setActionTab("all")}>All actions</button></div>
   <p style={{gridColumn:"1/-1",...muted,margin:0}}>Available actions depend on your role and approval permissions. Review each record before taking action.</p>
  </div>
  <div style={{...panel,padding:"8px 22px"}}>
   {loading?<p style={muted}>Loading actions…</p>:filteredActions.length===0?<p style={muted}>No actions require your attention.</p>:filteredActions.map(item=><article key={item.module+item.id} style={{padding:"16px 0",borderBottom:"1px solid #edf1f5",display:"grid",gridTemplateColumns:"1fr auto",gap:12,alignItems:"center"}}>
    <div><div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><small style={{color:"#64748b"}}>{item.module} {item.reference}</small><span style={{border:"1px solid #f59e0b",borderRadius:20,padding:"4px 10px",fontSize:12,color:"#92400e"}}>{item.status}</span></div><h3 style={{fontSize:18,margin:"9px 0",color:"#172033"}}>{item.title}</h3><small style={muted}>Due: {item.due?formatDate(item.due+"T00:00:00"):"—"}　 {item.module==="Breakdown"?"Reported":"Updated"}: {item.updated?formatDate(item.updated):"—"}</small><small style={{display:"block",...muted,marginTop:5}}>{siteName(item.site)} · {item.detail}</small></div>
    <button style={button} onClick={()=>onNavigate(item.module==="Breakdown"?"breakdowns":item.module==="Preventive maintenance"?"maintenance":"tasks-projects")}>Open <ArrowRight size={15}/></button>
   </article>)}
  </div>
 </section>;

 if(section==="overview"||section==="home")return <section style={{padding:24,display:"grid",gap:18}}>
  <div style={{...panel,display:"flex",justifyContent:"space-between",alignItems:"center",gap:20,flexWrap:"wrap"}}><div style={{display:"flex",gap:16,alignItems:"center"}}><span style={{background:"#effaf4",border:"1px solid #a7f3d0",borderRadius:16,padding:17,color:"#08683d"}}><Activity size={26}/></span><div><small style={{letterSpacing:2,color:"#087a46",fontWeight:800}}>OPERATIONS OVERVIEW</small><h1 style={{...title,marginTop:4}}>Dashboard</h1><p style={muted}>Complete operational summary for records available to your role.</p></div></div><div style={{display:"flex",gap:8,alignItems:"end",flexWrap:"wrap"}}><label>From date<DateInput style={field} value={from} onChange={setFrom}/></label><label>To date<DateInput style={field} value={to} onChange={setTo}/></label><button style={greenButton} onClick={()=>void load()} disabled={loading}>{loading?"Refreshing…":"Refresh dashboard"}</button><button style={button} onClick={()=>onNavigate("centralized-reports")}><FileBarChart2 size={16}/> Open reports</button></div></div>
  {loadError&&<div role="alert" style={{...panel,borderColor:"#fecaca",color:"#b42318"}}>{loadError}</div>}
  <div style={panel}><small style={{letterSpacing:2,color:"#087a46",fontWeight:800}}>LIVE DATABASE TOTALS</small><h2 style={{fontSize:20,margin:"5px 0 16px"}}>Operations Overview</h2><div style={grid}>
   {canSeeVehicles&&metric("Fleet assets",assets.length,<Activity size={20}/>,"PTC IDs in Asset Master","ptc-assets")}
   {canSeeVehicles&&metric("Open breakdowns",activeBreakdowns.length,<Wrench size={20}/>,"Open and in-progress jobs","breakdowns")}
   {canSeeVehicles&&metric("Critical jobs",critical.length,<AlertTriangle size={20}/>,"High / urgent priority","breakdowns")}
   {canSeeVehicles&&metric("Daily maintenance",maintenanceHistory.filter(v=>(!from||String(v.maintenance_date||"").slice(0,10)>=from)&&(!to||String(v.maintenance_date||"").slice(0,10)<=to)).length,<CheckCircle2 size={20}/>,"Daily Maintenance entries in selected dates","maintenance-history")}
   {canSeeVehicles&&metric("Vehicle visits",visibleVisits.length,<Gauge size={20}/>,"Vehicle IN/OUT activity in selected dates","vehicle-in")}
   {canSeeVehicles&&metric("Currently in garage",visits.filter(v=>v.status==="IN").length,<Clock3 size={20}/>,"Vehicles with active IN status","vehicle-in")}
   {canSeeVehicles&&metric("Overdue preventive maintenance",overduePm.length,<CalendarDays size={20}/>,"Active PM schedules past due date","maintenance")}
   {metric("Overdue tasks",overdueTasks.length,<Clock3 size={20}/>,"Tasks past due date","my-actions")}
   {metric("Parts requests",partsOrders.length,<Package size={20}/>,"All request lines available to your role","orders")}
   {metric("Pending parts requests",partsOrders.filter(o=>!["received","completed","cancelled","closed"].includes(String(o.status||"").toLowerCase())).length,<PackageCheck size={20}/>,"Not fully received / closed","orders")}
   {profile.role==="storekeeper"&&metric("New requests to register",partsOrders.filter(o=>!o.request_number||!o.request_date).length,<ClipboardList size={20}/>,"Waiting for Request Number and Date","new-requests")}
   {profile.role==="storekeeper"&&metric("Purchasing updates pending",partsOrders.filter(o=>!!o.request_number&&!!o.request_date&&!o.invoice_number).length,<Package size={20}/>,"Registered requests awaiting invoice details","parts-purchasing")}
   {profile.role==="storekeeper"&&metric("Awaiting physical receipt",partsOrders.filter(o=>["purchased","partially_received"].includes(String(o.status||"").toLowerCase())).length,<PackageCheck size={20}/>,"Purchased / partially received orders","orders")}
   {profile.role==="storekeeper"&&metric("Parts receipt entries",partsReceipts.length,<CheckCircle2 size={20}/>,"Recorded receipt transactions","receipts")}
   {profile.role==="storekeeper"&&metric("General Store items",storeItems.length,<Boxes size={20}/>,"Current stock records","general-stores")}
   {profile.role==="storekeeper"&&metric("Low stock items",storeItems.filter(i=>Number(i.quantity_on_hand||0)<=Number(i.reorder_level||0)).length,<AlertTriangle size={20}/>,"At or below reorder level","general-stores")}
   {canSeeVehicles&&<div style={{...panel,background:"#f3fbf7",minHeight:150}}><div style={{...muted}}>Breakdown completion rate</div><div style={{fontSize:32,fontWeight:800}}>{completionRate}%</div><small style={muted}>{breakdowns.filter(x=>x.status==="Completed").length} of {breakdowns.length} loaded breakdown records completed.</small></div>}
  </div></div>
  <div style={{...panel,background:"#fffcf2",borderColor:"#f8df83",display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><div><b>Needs attention</b><p style={muted}>Open work and overdue records are shown below.</p></div><div style={{display:"flex",gap:10,flexWrap:"wrap"}}>{canSeeVehicles&&<button style={button} onClick={()=>onNavigate("maintenance")}><CalendarDays size={16}/> Overdue preventive maintenance <b>{overduePm.length}</b></button>}<button style={button} onClick={()=>onNavigate("my-actions")}><Clock3 size={16}/> Overdue tasks <b>{overdueTasks.length}</b></button>{profile.role==="storekeeper"&&<button style={button} onClick={()=>onNavigate("new-requests")}>New parts requests <b>{partsOrders.filter(o=>!o.request_number||!o.request_date).length}</b></button>}</div></div>
  {canSeeVehicles&&<div style={panel}><small style={{letterSpacing:2,color:"#087a46",fontWeight:800}}>BREAKDOWN MANAGEMENT</small><h2 style={{fontSize:20,margin:"5px 0 14px"}}>Recent Breakdown Records ({breakdowns.length} total)</h2>{breakdowns.length?breakdowns.slice(0,25).map(b=><article key={b.id} style={{padding:"11px 0",borderBottom:"1px solid #edf1f5"}}><b>{b.ptc_id||"No PTC ID"} · {b.vehicle_type||"Vehicle"}</b><p style={muted}>{b.complaint||"No complaint recorded"}</p><small style={muted}>{b.source_site||siteName(b.site_id)} · {b.reported_date?formatDate(b.reported_date):"—"} · {b.status||"—"} · {b.priority||"—"}</small></article>):<p style={muted}>No breakdown records found.</p>}</div>}
  {canSeeVehicles&&<div style={panel}><small style={{letterSpacing:2,color:"#087a46",fontWeight:800}}>DAILY MAINTENANCE</small><h2 style={{fontSize:20,margin:"5px 0 14px"}}>Maintenance History ({maintenanceHistory.length} total)</h2>{maintenanceHistory.length?maintenanceHistory.filter(m=>(!from||String(m.maintenance_date||"").slice(0,10)>=from)&&(!to||String(m.maintenance_date||"").slice(0,10)<=to)).slice(0,30).map(m=><article key={m.id} style={{padding:"11px 0",borderBottom:"1px solid #edf1f5"}}><b>{m.ptc_id||"No PTC ID"} · {m.vehicle_type||m.vehicle_number||"Vehicle"}</b><p style={muted}>{m.work_spare_parts||m.work_description||"Work details not recorded"}</p><small style={muted}>{m.source_site||siteName(m.site_id)} · {m.maintenance_date?formatDate(m.maintenance_date):"—"} · {m.mechanic_name||"Mechanic not recorded"}</small></article>):<p style={muted}>No Daily Maintenance rows in the selected date range.</p>}</div>}
  {canSeeVehicles&&<div style={panel}><small style={{letterSpacing:2,color:"#087a46",fontWeight:800}}>VEHICLE ACTIVITY</small><h2 style={{fontSize:20,margin:"5px 0 14px"}}>Vehicle IN / OUT Activity ({visits.length} total)</h2>{visibleVisits.length?visibleVisits.slice(0,20).map(v=><article key={v.id} style={{padding:"11px 0",borderBottom:"1px solid #edf1f5"}}><b>{v.ptc_id||"Vehicle"} · {v.vehicle_type}</b><p style={muted}>{v.complaint}</p><small style={muted}>{siteName(v.site_id)} · {v.in_at?formatDate(v.in_at):"—"} · {v.status}</small></article>):<p style={muted}>No vehicle visit records in selected date range.</p>}</div>}
  {profile.role==="storekeeper"&&<div style={panel}><small style={{letterSpacing:2,color:"#087a46",fontWeight:800}}>PARTS & PURCHASING</small><h2 style={{fontSize:20,margin:"5px 0 14px"}}>Parts Requests & Receipt Status ({partsOrders.length} total)</h2>{partsOrders.length?partsOrders.slice(0,40).map(o=><article key={o.id} style={{padding:"11px 0",borderBottom:"1px solid #edf1f5"}}><b>{o.part_name} · {o.vehicle_ptc_id||"General request"}</b><p style={muted}>{o.quantity} {o.unit} · {o.status||"New"} · {siteName(o.site_id)}</p><small style={muted}>Request: {o.request_number||"Not registered"} · Supplier: {o.supplier_company_name||"Pending"} · Invoice: {o.invoice_number||"Pending"} · Receipts: {partsReceipts.filter(r=>r.order_id===o.id).length}</small></article>):<p style={muted}>No parts request records are available.</p>}</div>}
  {profile.role==="storekeeper"&&<div style={panel}><small style={{letterSpacing:2,color:"#087a46",fontWeight:800}}>GENERAL STORES</small><h2 style={{fontSize:20,margin:"5px 0 14px"}}>Stock Snapshot & Change History</h2>{storeItems.length?storeItems.slice(0,40).map(item=><article key={item.id} style={{padding:"11px 0",borderBottom:"1px solid #edf1f5"}}><b>{item.item_name} · {item.item_code||"No item code"}</b><p style={muted}>On hand: {item.quantity_on_hand} {item.unit} · Reorder level: {item.reorder_level??"—"} · {siteName(item.site_id)}</p></article>):<p style={muted}>No General Stores stock records are available.</p>}<p style={muted}>Stock change history: {storeHistory.length} entries.</p></div>}
 </section>;

 if(section==="my-profile")return <section style={{padding:24,display:"grid",gap:16}}>
  <div style={{display:"flex",gap:26,borderBottom:"1px solid #dbe3eb",padding:"0 10px"}}>{["profile","preferences","security"].map(t=><button key={t} onClick={()=>setTab(t)} style={{...button,border:0,borderRadius:0,borderBottom:tab===t?"3px solid #087a46":"3px solid transparent",color:tab===t?"#087a46":"#334155"}}>{t==="profile"?"Profile":t==="preferences"?"Preferences":"Security"}</button>)}</div>
  {tab==="profile"&&<><div style={panel}><div style={{display:"flex",gap:18,alignItems:"center",flexWrap:"wrap"}}><ProfileAvatar path={avatarPath} name={profile.full_name} size={92}/><div><h2 style={{fontSize:22,margin:0}}>{profile.full_name}</h2><p style={{margin:"4px 0 12px",color:"#64748b"}}>@{profile.username||"user"}</p><label style={{...greenButton,display:"inline-flex",alignItems:"center",gap:8,cursor:avatarUploading?"wait":"pointer",opacity:avatarUploading?0.6:1}}><Camera size={16}/>{avatarUploading?"Uploading photo…":avatarPath?"Change profile photo":"Add profile photo"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={avatarUploading} onChange={uploadProfilePhoto} style={{display:"none"}}/></label><small style={{...muted,display:"block",marginTop:7}}>JPG, PNG or WebP · Maximum 2 MB · Visible to signed-in PTC Garage users.</small>{avatarNotice&&<small style={{display:"block",marginTop:7,color:avatarNotice.includes("successfully")?"#087a46":"#b42318"}}>{avatarNotice}</small>}</div></div></div><div style={{...panel,...grid}}><div><small style={label}>Full name</small><b>{profile.full_name}</b></div><div><small style={label}>Email address</small><b>Managed securely by sign-in account</b></div><div><small style={label}>Role</small><b>{profile.role==="admin"?"Super Admin":profile.role==="supervisor"?"Supervisor":profile.role==="manager"?"Manager (Read only)":"Store Keeper"}</b></div><div><small style={label}>Assigned sites</small><b>{profile.role==="admin"?"All sites":siteName(profile.site_id)}</b></div><div><small style={label}>Primary department</small><b>Not assigned</b></div></div></>}
  {tab==="preferences"&&<div style={panel}><h2 style={{fontSize:20}}>Preferences</h2><label style={{display:"flex",alignItems:"center",gap:12,padding:"12px 0"}}><input type="checkbox" checked={preferences.notifications} onChange={e=>setPreferences(p=>({...p,notifications:e.target.checked}))}/> Enable in-app notification reminders</label><label style={{display:"flex",alignItems:"center",gap:12,padding:"12px 0"}}><input type="checkbox" checked={preferences.compact} onChange={e=>setPreferences(p=>({...p,compact:e.target.checked}))}/> Compact information density</label><label style={{display:"block",maxWidth:260,marginTop:14}}>Language<select style={field} value={language} onChange={e=>onLanguageChange(e.target.value as "en"|"ar")}><option value="en">English</option><option value="ar">العربية</option></select></label><p style={muted}>Preferences are currently kept for this open session; persistent user preferences require a confirmed settings storage contract.</p></div>}
  {tab==="security"&&<div style={panel}><div style={{display:"flex",gap:10,alignItems:"center"}}><ShieldCheck color="#087a46"/><h2 style={{fontSize:20}}>Account security</h2></div><p style={muted}>Change your sign-in password. Existing role and site permissions are not changed.</p><form onSubmit={async e=>{e.preventDefault();setNotice("");if(password.length<12){setNotice("Use at least 12 characters.");return;}if(password!==confirmPassword){setNotice("Passwords do not match.");return;}setSaving(true);const {error}=await supabase!.auth.updateUser({password});setSaving(false);setNotice(error?error.message:"Password updated successfully.");if(!error){setPassword("");setConfirmPassword("");}}} style={{display:"grid",gap:12,maxWidth:420}}><label>New password<input type="password" style={field} value={password} onChange={e=>setPassword(e.target.value)} minLength={12} autoComplete="new-password"/></label><label>Confirm new password<input type="password" style={field} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} minLength={12} autoComplete="new-password"/></label><button style={greenButton} disabled={saving}>{saving?"Updating…":"Update password"} <KeyRound size={16}/></button></form>{notice&&<p style={muted}>{notice}</p>}</div>}
 </section>;
 return null;
}
