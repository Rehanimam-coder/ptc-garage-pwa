"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/date-format";
import MaintenanceHistory from "@/components/MaintenanceHistory";
import GeneralStoreHistory from "@/components/GeneralStoreHistory";

type Profile = { user_id: string; username: string | null; full_name: string; role: "admin" | "supervisor" | "storekeeper" | "manager"; site_id: string | null };
type Site = { id: string; name: string; is_active: boolean };
type Field = { key: string; label: string; type?: "text" | "number" | "date" | "textarea" | "select"; required?: boolean; options?: string[] };
type Config = { table: string; title: string; description: string; fields: Field[]; adminOnly?: boolean; storeAllowed?: boolean };

const configs: Record<string, Config> = {
  breakdowns: { table: "breakdown_jobs", title: "Breakdown Management", description: "Record workshop issues, assign responsibility and track repair progress.", fields: [
    {key:"ptc_id",label:"PTC ID"},{key:"vehicle_type",label:"Vehicle or equipment",required:true},{key:"complaint",label:"Problem description",type:"textarea",required:true},
    {key:"priority",label:"Priority",type:"select",options:["Low","Normal","High","Urgent"],required:true},{key:"status",label:"Job status",type:"select",options:["Open","In Progress","Waiting for Parts","Completed","Cancelled"],required:true},
    {key:"assigned_to",label:"Assigned to"},{key:"started_at",label:"Work started",type:"date"},{key:"completed_at",label:"Completed date",type:"date"},{key:"remarks",label:"Remarks",type:"textarea"}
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
  "general-stores": { table:"general_store_items", title:"General Stores", description:"Manage stock levels, available quantities and reorder points across assigned sites.", storeAllowed:true, fields:[
    {key:"item_code",label:"Item code"},{key:"item_name",label:"Item name",required:true},{key:"category",label:"Category"},{key:"unit",label:"Unit",type:"select",options:["Pcs","Nos","Box","Litre","Kg","Set","Roll"]},
    {key:"quantity_on_hand",label:"Available quantity",type:"number",required:true},{key:"reorder_level",label:"Reorder point",type:"number"},{key:"remarks",label:"Remarks",type:"textarea"}
  ]},
  "tasks-projects": { table:"tasks_projects", title:"Tasks and projects", description:"Assign workshop and store tasks, set due dates and monitor progress.", fields:[
    {key:"title",label:"Task or project title",required:true},{key:"description",label:"Description",type:"textarea"},{key:"assigned_to",label:"Assigned to"},
    {key:"due_date",label:"Due date",type:"date"},{key:"priority",label:"Priority",type:"select",options:["Low","Normal","High","Urgent"]},{key:"status",label:"Status",type:"select",options:["Open","In Progress","On Hold","Completed","Cancelled"]}
  ]}
};

const empty = (fields: Field[]) => Object.fromEntries(fields.map(f => [f.key, f.type === "select" ? (f.options?.[0] || "") : ""])) as Record<string,string>;

export default function ModuleWorkspace({ section, profile, sites, onNavigate }: { section: string; profile: Profile; sites: Site[]; onNavigate: (section:string)=>void }) {
  const config = configs[section];
  const [rows,setRows] = useState<any[]>([]);
  const [legacyRows,setLegacyRows] = useState<any[]>([]);
  const [loading,setLoading] = useState(false);
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState("");
  const [formOpen,setFormOpen] = useState(false);
  const [editing,setEditing] = useState<any|null>(null);
  const [form,setForm] = useState<Record<string,string>>({});
  const [breakdownMode,setBreakdownMode] = useState<"easy"|"advanced">("easy");
  const [breakdownSummary,setBreakdownSummary] = useState("");
  const [breakdownFaultType,setBreakdownFaultType] = useState("Mechanical");
  const [siteId,setSiteId] = useState(profile.site_id || "");
  const [search,setSearch] = useState("");
  const [statusFilter,setStatusFilter] = useState("all");
  const [categoryFilter,setCategoryFilter] = useState("all");
  const [viewMode,setViewMode] = useState<"cards"|"compact">("cards");
  const [chatText,setChatText] = useState("");
  const [recipientId,setRecipientId] = useState("");
  const [chatUsers,setChatUsers] = useState<any[]>([]);
  const [chatRows,setChatRows] = useState<any[]>([]);
  const [settingName,setSettingName] = useState("PTC Garage Management");
  const [settingColor,setSettingColor] = useState("#087a46");
  const [settingLanguage,setSettingLanguage] = useState("English");
  const [settingNotice,setSettingNotice] = useState("");
  const [notificationFilter,setNotificationFilter] = useState<"all"|"unread"|"read">("all");
  const [notificationSearch,setNotificationSearch] = useState("");

  const isAdmin = profile.role === "admin";
  const adminSections = ["roles-permissions","settings","audit-history","master-data","historical-imports","system-health","ask-ptc-data"];
  if(adminSections.includes(section) && !isAdmin) return <Denied/>;
  const siteName = (id:string|null) => sites.find(s=>s.id===id)?.name || "—";

  async function load() {
    if (!supabase || !config) return;
    setLoading(true); setMessage("");
    let q = supabase.from(config.table).select("*").order("created_at",{ascending:false}).limit(500);
    if ((profile.role === "admin" || profile.role === "storekeeper") && siteId && config.table !== "tasks_projects") q = q.eq("site_id",siteId);
    const {data,error} = await q;
    if (error) setMessage("Unable to load records: " + error.message);
    else setRows(data || []);
    setLoading(false);
  }
  async function logAction(action:string, module:string, id:string|null, details:any={}) {
    if (!supabase) return;
    await supabase.from("audit_logs").insert({user_id:profile.user_id,action,module,record_id:id,details});
  }
  useEffect(()=>{ if(profile.role!=="admin") setSiteId(profile.site_id||""); },[section,profile.user_id,profile.role,profile.site_id]);
  useEffect(()=>{ if(config) void load(); },[section,profile.user_id,siteId]);
  useEffect(()=>{ if(section==="private-chat"){void loadChat();void loadChatUsers();} if(section==="notifications") void loadNotifications(); if(section==="settings") void loadSettings(); if(section==="breakdowns"||section==="maintenance") void loadLegacyVisits(); },[section]);
  async function loadLegacyVisits(){if(!supabase)return;const {data,error}=await supabase.from("vehicle_visits").select("*").order("in_at",{ascending:false}).limit(1000);if(error){setMessage("Could not load historical vehicle visits: "+error.message);return;}const key=section==="breakdowns"?"breakdown":"maintenance";setLegacyRows((data||[]).filter((v:any)=>String(v.purpose_of_visit||"").toLowerCase().includes(key)));}
  async function addVehicleVisitToBreakdownJob(vehicle:any){
    if(!isAdmin){setMessage("Only Admin can add a vehicle visit to Breakdown Jobs.");return;}
    if(window.location.hostname!=="ptc-garage.vercel.app"){setMessage("Preview is read-only. No live records have been changed.");return;}
    if(!supabase)return;
    setSaving(true);setMessage("");
    const {data:existing,error:checkError}=await supabase.from("breakdown_jobs").select("id").eq("source_vehicle_visit_id",vehicle.id).maybeSingle();
    if(checkError){setMessage("Could not check whether this vehicle is already added. Please ensure the latest database migration is applied: "+checkError.message);setSaving(false);return;}
    if(existing){setMessage("This vehicle is already added to Breakdown Jobs.");setSaving(false);return;}
    const {error}=await supabase.from("breakdown_jobs").insert({
      site_id:vehicle.site_id,
      ptc_id:vehicle.ptc_id||null,
      vehicle_type:vehicle.vehicle_type||"Vehicle",
      complaint:vehicle.complaint||"Breakdown reported at garage",
      priority:"Normal",
      status:"Open",
      source_vehicle_visit_id:vehicle.id,
      created_by:profile.user_id,
      remarks:"Imported from Vehicle IN. Garage entry: "+(vehicle.in_at||"")
    });
    if(error)setMessage("Could not add to Breakdown Jobs: "+error.message);
    else{setMessage("Vehicle added to Breakdown Jobs successfully. You can now open the job and update its details.");await load();await loadLegacyVisits();}
    setSaving(false);
  }
  async function loadChatUsers(){if(!supabase)return;const {data}=await supabase.from("profiles").select("user_id,username,full_name,role,is_active").eq("is_active",true).order("full_name");setChatUsers((data||[]).filter((u:any)=>u.user_id!==profile.user_id));}
  async function loadSettings(){if(!supabase)return;const {data}=await supabase.from("app_settings").select("setting_key,setting_value");(data||[]).forEach((r:any)=>{const v=r.setting_value?.value;if(r.setting_key==="app_name"&&v)setSettingName(v);if(r.setting_key==="primary_color"&&v)setSettingColor(v);if(r.setting_key==="language"&&v)setSettingLanguage(v);});}
  async function loadChat() {
    if(!supabase)return;
    const {data,error}=await supabase.from("private_messages").select("*").order("created_at",{ascending:true}).limit(200);
    if(error)setMessage("Could not load messages: "+error.message); else setChatRows(data||[]);
  }
  async function sendChat(e:React.FormEvent) {
    e.preventDefault(); if(!supabase||!chatText.trim())return;
    const {error}=await supabase.from("private_messages").insert({sender_id:profile.user_id,recipient_id:recipientId||null,message:chatText.trim()});
    if(error)setMessage("Could not send message: "+error.message); else {setChatText("");await loadChat();}
  }
  async function loadNotifications(){
    if(!supabase)return;
    const {data,error}=await supabase.from("notifications").select("*").order("created_at",{ascending:false}).limit(200);
    if(error)setMessage("Could not load notifications: "+error.message);else setRows(data||[]);
  }
  function startAdd(){if(!config)return;setEditing(null);if(isAdmin&&config.table==="ptc_assets")setSiteId("");setForm(empty(config.fields));setBreakdownMode("easy");setBreakdownSummary("");setBreakdownFaultType("Mechanical");setFormOpen(true);setMessage("");}
  function startEdit(row:any){if(!config)return;setEditing(row);if(isAdmin)setSiteId(row.site_id||"");const values=Object.fromEntries(config.fields.map(f=>[f.key,row[f.key]==null?"":String(row[f.key]).slice(0,10)])) as Record<string,string>;if(section==="breakdowns"){const raw=String(row.complaint||"");const summary=raw.match(/^Summary:\s*(.*)$/m)?.[1]||"";const fault=raw.match(/^Fault type:\s*(.*)$/m)?.[1]||"Mechanical";const description=raw.replace(/^Summary:\s*.*\n?/m,"").replace(/^Fault type:\s*.*\n?/m,"").trim();values.complaint=description;setBreakdownSummary(summary);setBreakdownFaultType(fault);}setForm(values);setBreakdownMode("advanced");setFormOpen(true);setMessage("");}
  async function save(e:React.FormEvent){
    e.preventDefault(); if(!supabase||!config)return;
    const actualSite = (isAdmin || (profile.role === "storekeeper" && config.table === "general_store_items")) ? siteId : profile.site_id;
    const siteRequired = config.table !== "tasks_projects" && !(config.table === "ptc_assets" && isAdmin);
    if(siteRequired && !actualSite){setMessage("Select a site to continue. If no site is available, contact your administrator.");return;}
    const payload:any={};
    config.fields.forEach(f=>{const v=form[f.key]?.trim()||null;payload[f.key]=f.type==="number"?(v===null?null:Number(v)):v;});
    if(section==="breakdowns"){
      const description=form.complaint?.trim()||"";
      payload.complaint=[`Summary: ${breakdownSummary.trim()}`,`Fault type: ${breakdownFaultType}`,description].filter(Boolean).join("\n\n");
    }
    if(config.table!=="tasks_projects")payload.site_id=actualSite;
    else payload.site_id=actualSite||null;
    if(!editing)payload.created_by=profile.user_id;
    setSaving(true);setMessage("");
    const result=editing?await supabase.from(config.table).update(payload).eq("id",editing.id):await supabase.from(config.table).insert(payload).select("id").single();
    if(result.error)setMessage("Could not save: "+result.error.message);
    else{setMessage(editing?"Record updated.":"Record added.");setFormOpen(false);setEditing(null);await load();}
    setSaving(false);
  }
  async function remove(row:any){
    if(!supabase||!config||!isAdmin)return;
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
    const matchesStatus = statusFilter==="all" || (statusFilter==="open" ? !/complete|closed|cancelled|inactive|disposed|paused/i.test(status) : status===statusFilter.toLowerCase());
    const matchesCategory = categoryFilter==="all" || categoryFields.some(field=>String(r[field.key]||"").trim()===categoryFilter);
    return matchesSearch && matchesStatus && matchesCategory;
  }),[rows,search,statusFilter,statusKey,categoryFilter,categoryFields]);
  function exportRecords(){
    if(!config || !filtered.length)return;
    const keys=Array.from(new Set([...config.fields.map(f=>f.key),"created_at","updated_at"]));
    const csv=[keys,...filtered.map(row=>keys.map(key=>row[key]??""))].map(line=>line.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8;"}));
    const link=document.createElement("a");link.href=url;link.download=section.replace(/[^a-z0-9-]/gi,"_")+"_records.csv";link.click();URL.revokeObjectURL(url);
  }

  if(config){
    if(config.adminOnly && !isAdmin)return <Denied/>;
    if(profile.role==="storekeeper" && !config.storeAllowed)return <Denied/>;
    return <section className="sitePage modulePage">
      {section==="ptc-assets"&&<style jsx>{`.fleetAssetTitle{display:flex;align-items:center;gap:12px;min-width:0}.fleetAssetTitle h3{margin:0}.recordCard{position:relative}.recordCard:focus-within,.recordCard:hover{z-index:5}.fleetAssetPreviewWrap{position:relative;display:inline-flex;flex:0 0 auto;z-index:2}.fleetAssetThumb{width:58px;height:48px;min-width:58px;overflow:hidden;border-radius:10px;background:#f4f7fa;border:1px solid #e2e8ef;display:inline-flex;align-items:center;justify-content:center;cursor:zoom-in}.fleetAssetThumb img{display:block;width:100%;height:100%;object-fit:cover}.fleetAssetThumb:focus-visible{outline:2px solid #087a46;outline-offset:2px}.fleetAssetPreview{position:absolute;left:calc(100% + 16px);top:50%;width:430px;max-width:min(430px,70vw);padding:16px;background:#fff;border:1px solid #dce4ed;border-radius:14px;box-shadow:0 16px 38px rgba(15,23,42,.2);display:grid;grid-template-columns:158px minmax(0,1fr);gap:16px;opacity:0;visibility:hidden;pointer-events:none;transform:translate(8px,-50%) scale(.98);transform-origin:left center;transition:opacity .18s ease,transform .18s ease,visibility .18s}.fleetAssetPreviewWrap:hover .fleetAssetPreview,.fleetAssetPreviewWrap:focus-within .fleetAssetPreview{opacity:1;visibility:visible;transform:translate(0,-50%) scale(1)}.fleetAssetPreviewPhoto{width:158px;height:158px;border-radius:10px;background:#f7f9fb;display:flex;align-items:center;justify-content:center;overflow:hidden}.fleetAssetPreviewPhoto img{width:100%;height:100%;object-fit:contain}.fleetAssetPreviewInfo{display:grid;grid-template-columns:1fr 1fr;gap:12px 16px;align-content:start}.fleetAssetPreviewInfo div{min-width:0}.fleetAssetPreviewInfo small{display:block;color:#718096;font-size:12px;margin-bottom:4px}.fleetAssetPreviewInfo strong{display:block;color:#1e293b;font-size:15px;font-weight:500;overflow-wrap:anywhere}.fleetAssetPreviewInfo .wide{grid-column:1/-1}.fleetAssetPreviewInfo .identity{grid-column:1/-1;color:#087a46;font-weight:500;margin-top:6px}@media(min-width:701px){.recordCard:nth-child(even) .fleetAssetPreview{left:auto;right:calc(100% + 16px);transform:translate(-8px,-50%) scale(.98);transform-origin:right center}.recordCard:nth-child(even) .fleetAssetPreviewWrap:hover .fleetAssetPreview,.recordCard:nth-child(even) .fleetAssetPreviewWrap:focus-within .fleetAssetPreview{transform:translate(0,-50%) scale(1)}}@media(max-width:700px){.fleetAssetPreview{left:0;top:calc(100% + 12px);max-width:calc(100vw - 48px);width:360px;grid-template-columns:110px minmax(0,1fr);transform:translateY(8px) scale(.98)}.fleetAssetPreviewWrap:hover .fleetAssetPreview,.fleetAssetPreviewWrap:focus-within .fleetAssetPreview{transform:translateY(0) scale(1)}.fleetAssetPreviewPhoto{width:110px;height:110px}}@media(prefers-reduced-motion:reduce){.fleetAssetPreview{transition:none}}`}</style>}
      <div className="siteIntro"><div><span className="eyebrow dark">PTC GARAGE WORKSPACE</span><h1>{config.title}</h1><p>{config.description}</p></div><div className="moduleHeaderActions">{(isAdmin||(profile.role==="storekeeper"&&config.table==="general_store_items"))&&<select aria-label="Filter by site" value={siteId} onChange={e=>setSiteId(e.target.value)}><option value="">All sites</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>}<button className="refreshBtn" onClick={load}>Refresh</button><button className="primaryBtn siteSave" onClick={startAdd}>+ Add record</button></div></div>
      {message&&<div className={message.includes("successfully")?"siteSuccess":"siteError"}>{message}</div>}
      {formOpen&&<div className="siteFormCard"><div className="siteFormTitle"><div className="siteIcon">＋</div><div><h3>{editing?"Update record":"Add new record"}</h3><p>Fields marked required must be completed.</p></div></div>
        <form className="siteForm" onSubmit={save}>
          {(isAdmin||(profile.role==="storekeeper"&&config.table==="general_store_items"))&&<div className="siteFields"><label>{config.table==="ptc_assets"?"Site (optional — assign later)":"Site"}<select required={config.table!=="ptc_assets"} value={siteId} onChange={e=>setSiteId(e.target.value)}><option value="">{config.table==="ptc_assets"?"Unassigned":"Select site"}</option>{sites.filter(s=>s.is_active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div>}
          {section==="breakdowns"?<div className="breakdownReportForm">
            <div className="breakdownModeTabs" role="tablist" aria-label="Breakdown form mode">
              <button type="button" className={breakdownMode==="easy"?"active":""} onClick={()=>setBreakdownMode("easy")}>Quick entry <small>Basic details</small></button>
              <button type="button" className={breakdownMode==="advanced"?"active":""} onClick={()=>setBreakdownMode("advanced")}>Detailed entry <small>Additional job details</small></button>
            </div>
            <div className="breakdownFormGrid">
              <section className="breakdownFormPanel">
                <div className="breakdownPanelHeading"><span className="breakdownStep">01</span><div><h4>Select vehicle or equipment</h4><p>Choose the vehicle or equipment requiring attention.</p></div></div>
                <div className="siteFields">
                  <label>PTC ID<input value={form.ptc_id||""} required placeholder="Enter the PTC ID" onChange={e=>setForm(p=>({...p,ptc_id:e.target.value}))}/></label>
                  <label>Vehicle / equipment<input value={form.vehicle_type||""} required placeholder="e.g. Pickup, bus or generator" onChange={e=>setForm(p=>({...p,vehicle_type:e.target.value}))}/></label>
                </div>
              </section>
              <section className="breakdownFormPanel">
                <div className="breakdownPanelHeading"><span className="breakdownStep">02</span><div><h4>Describe the issue</h4><p>Provide a clear summary of the problem for the workshop team.</p></div></div>
                <div className="siteFields">
                  <label>Problem summary<input value={breakdownSummary} required placeholder="Enter a brief problem summary" onChange={e=>setBreakdownSummary(e.target.value)}/></label>
                  <label>Fault type<select value={breakdownFaultType} onChange={e=>setBreakdownFaultType(e.target.value)}>{["Mechanical","Electrical","Tyre / wheel","Hydraulic","Engine","Body / exterior","Other"].map(x=><option key={x}>{x}</option>)}</select></label>
                  <label className="breakdownDescriptionField">Problem description<textarea value={form.complaint||""} required placeholder="Describe the symptoms, when they started and any warning signs." onChange={e=>setForm(p=>({...p,complaint:e.target.value}))}/></label>
                </div>
              </section>
            </div>
            {breakdownMode==="advanced"&&<section className="breakdownFormPanel breakdownAdvancedPanel"><div className="breakdownPanelHeading"><span className="breakdownStep">03</span><div><h4>Job details</h4><p>Set the priority, assignee and repair tracking details.</p></div></div><div className="siteFields moduleFields">{config.fields.filter(f=>!["ptc_id","vehicle_type","complaint"].includes(f.key)).map(f=><label key={f.key}>{f.label}{f.type==="textarea"?<textarea value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}/>:f.type==="select"?<select value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}>{f.options?.map(o=><option key={o}>{o}</option>)}</select>:<input type={f.type==="number"?"number":f.type==="date"?"date":"text"} value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}/>}</label>)}</div></section>}
          </div>:<div className="siteFields moduleFields">{config.fields.map(f=><label key={f.key}>{f.label}{f.type==="textarea"?<textarea value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}/>:f.type==="select"?<select value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}>{f.options?.map(o=><option key={o}>{o}</option>)}</select>:<input type={f.type==="number"?"number":f.type==="date"?"date":"text"} min={f.type==="number"?(f.key==="repeat_interval"?"0.01":"0"):undefined} placeholder={/category/i.test(f.key)?"Enter existing or new category":undefined} value={form[f.key]||""} required={f.required} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}/>}</label>)}</div>}
          <div className="siteFormActions"><button type="button" className="secondaryBtn" onClick={()=>setFormOpen(false)}>Cancel</button><button className="primaryBtn siteSave" disabled={saving}>{saving?"Saving...":editing?"Save changes":"Save record"}</button></div>
        </form>
      </div>}
      <div className="moduleToolbar moduleToolbarAdvanced">
        <input aria-label="Search records" placeholder="Search by PTC ID, name, description or summary" value={search} onChange={e=>setSearch(e.target.value)}/>
        <select aria-label="Filter records" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
          <option value="all">All records</option><option value="open">Open / active</option>{statusOptions.map(option=><option key={option} value={option}>{option}</option>)}
        </select>
        {section==="ptc-assets"&&<select aria-label="Filter by fleet category" value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="all">All categories</option>{categoryOptions.map(option=><option key={option} value={option}>{option}</option>)}</select>}
        <button type="button" className={statusFilter==="all"?"toolbarChip active":"toolbarChip"} onClick={()=>setStatusFilter("all")}>All records</button>
        <button type="button" className={statusFilter==="open"?"toolbarChip active":"toolbarChip"} onClick={()=>setStatusFilter("open")}>Open</button>
        <button type="button" className="toolbarIconButton" title="Card view" aria-pressed={viewMode==="cards"} onClick={()=>setViewMode("cards")}>▦</button>
        <button type="button" className="toolbarIconButton" title="Compact list view" aria-pressed={viewMode==="compact"} onClick={()=>setViewMode("compact")}>☷</button>
        <button type="button" className="toolbarIconButton" title="Export filtered records" onClick={exportRecords} disabled={!filtered.length}>↓</button>
        <span>{filtered.length} records</span>
      </div>
      {loading?<div className="siteEmpty">Loading records...</div>:filtered.length===0?<div className="siteEmpty">No matching records found. Select Add record to create a new entry.</div>:<div className={viewMode==="cards"?"recordCardGrid":"recordCardGrid recordCardGridCompact"}>
        {filtered.map(row=>{const titleField=config.fields.find(f=>/ptc_id|part_name|asset_name|maintenance_work|vehicle_type|item_name|name|title/i.test(f.key));const title=titleField&&row[titleField.key]?String(row[titleField.key]):config.title+" record";const fleetCategory=String(row.fleet_category||"").toLowerCase();const assetLabel=String(row.asset_name||"");const wheelLoaderPhoto="data:image/jpeg;base64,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";const excavatorPhoto="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAQDAwMDAgQDAwMEBAQFBgoGBgUFBgwICQcKDgwPDg4MDQ0PERYTDxAVEQ0NExoTFRcYGRkZDxIbHRsYGRkZDxIbHRsYHRYYGRj/2wBDAQQEBAYFBgsGBgsYEA0QGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBj/wAARCAArAC4DASIAAhEBAxEB/8QAHAAAAgICAwAAAAAAAAAAAAAABwgABgEFAgQJ/8QAKxAAAQMDAwMEAgIDAAAAAAAAAQIDBAAFEQYSIQcxQRMUUWEIIiORMnLx/8QAGQEAAgMBAAAAAAAAAAAAAAAABAUAAgMG/8QAJxEAAQMDBAAGAwAAAAAAAAAAAQIDEQAEIQUSMUETUWFxwfAykaH/2gAMAwEAAhEDEQA/AH9zWqVqGEi8O29YWktD93SP0SeOCfHfv2raUIp7N5vvUl6PbHCy5HkqWVhRShaQjsT/AF2zzjNINd1R2xUwGRuK1QR2RBwJ7mKMtLdLwXuMQKLoVkZGCKzmg5b9aaw0hfk2fUWnHX4Ljmxl+KdwQCTjcD24x/jlP+tFCy3yBfYHuYayFJwHWV8LaVjO1Q+aKsdXYu1eH+LnaTz9/o7FZvWy2s8jzrZ5qZrFSmtD1xcWhplbjikoQkFRUo4AHyTVI0koOawmuoGW3I6Xd4UFDKtuRkVbLtOZt1pdkPEYxtAV2JPaqdoFksTlpWUKWY4SfTJ2DBGMZ+scmuO1y7YOq2Vsojdun1GMfv4pnaIULd1fUR99qus+HCmQltTmUONYyd3j7B8UErZqyJoHWl1amB51lyWWGkLcbZU9uJKTlxSEA4STyR3PzRR1xerNbNGXRq5z4LKnIboSzJmJjFwFJGAskbc9s+KRzq11BVf9aj3+qbK1GcK32g3ITJQ2QlKAgiOHCCAeCe4T80z1W2Qt9l0JIWkzuAJx2CR58RQ7LqktOCZEcT3TYaJ6+ad1xqlyyQtP3uGW3lx1S5BjqYDiO6dyHlEnjuAR90WK89enunun8R9i4HWdtmvztm5L7y0gKLja1D01JGSVIWASBgBPyafHSrkh3ScRcl9T6ynh1XJWM8H+sUTbal49wWQ2oCJkiB1jPvj2NY+CUt71ET5A13Ltao15tD1ulhQbdTjcg4Uk+FA/Iqm6Q0trDTV1WmbMt9yhgKQ26FKac2k8AjBGeB5og1K1udLtbl5Fw6iVoyDwcfHpVkXDiEFtJweqXTrD+LKerPUR3VK9cSrT6zCGHIyY/rABIx+pKxgecYxnJ80N5X4FyG1pVb+pi38n+T38Hdu+hsWOO9OnUphQxQk9UmMb8CYnty3K1tCQSclTFnSSPoFSyf8AtM50v6fxOmHS63aLgznZrELfh91ISVFays8DgDKjxVyqVKgSBxX/2Q==";const fleetPhoto=fleetCategory.includes("excavator")?excavatorPhoto:fleetCategory.includes("shovel")||fleetCategory.includes("bobcat")?wheelLoaderPhoto:fleetCategory.includes("trailer")||fleetCategory.includes("lowbed")?"https://images.unsplash.com/photo-1564957341116-ab017c60daca?auto=format&fit=crop&w=700&q=80":fleetCategory.includes("water tanker")?"https://images.unsplash.com/photo-1783247007596-cca4a61a16f5?auto=format&fit=crop&w=700&q=80":fleetCategory.includes("roller")||fleetCategory.includes("ptr")?"https://images.unsplash.com/photo-1780389098001-e641e50aeebd?auto=format&fit=crop&w=700&q=80":fleetCategory.includes("grader")?"https://images.unsplash.com/photo-1689596312049-0a21da693515?auto=format&fit=crop&w=700&q=80":fleetCategory.includes("dozer")?"https://images.unsplash.com/photo-1555901328-0cd418debc81?auto=format&fit=crop&w=700&q=80":fleetCategory.includes("bus")||fleetCategory.includes("pick")?"https://images.unsplash.com/photo-1672882899710-4af436792e26?auto=format&fit=crop&w=700&q=80":fleetCategory.includes("car")?"https://images.unsplash.com/photo-1672882899710-4af436792e26?auto=format&fit=crop&w=700&q=80":fleetCategory.includes("6 wheels")||fleetCategory.includes("recovery")||fleetCategory.includes("mc tanker")||fleetCategory.includes("truck")?"https://images.unsplash.com/photo-1746349086423-06ea6b4d73f7?auto=format&fit=crop&w=700&q=80":"https://images.unsplash.com/photo-1746349086423-06ea6b4d73f7?auto=format&fit=crop&w=700&q=80";const fleetModel=assetLabel.replace(String(row.manufacturer||""),"").trim()||assetLabel||"—";const statusField=config.fields.find(f=>/status|priority/i.test(f.key));const highlights=config.fields.filter(f=>f.key!==titleField?.key&&row[f.key]!==null&&row[f.key]!==undefined&&row[f.key]!=="").slice(0,4);return <article className="recordCard" key={row.id}>
          <div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{siteName(row.site_id)}</span><div className="fleetAssetTitle">{section==="ptc-assets"&&<span className="fleetAssetPreviewWrap"><span className="fleetAssetThumb" tabIndex={0} aria-label={`Preview ${row.ptc_id||"vehicle"}`}><img src={fleetPhoto} alt={row.fleet_category||"Fleet vehicle"} loading="lazy"/></span><span className="fleetAssetPreview" role="tooltip"><span className="fleetAssetPreviewPhoto"><img src={fleetPhoto} alt={row.asset_name||"Vehicle"}/></span><span className="fleetAssetPreviewInfo"><div><small>Site</small><strong>{siteName(row.site_id)}</strong></div><div><small>Category</small><strong>{row.fleet_category||"—"}</strong></div><div className="wide"><small>Operational status</small><strong>{row.status||"—"}</strong></div><div><small>Make</small><strong>{row.manufacturer||"—"}</strong></div><div><small>Model</small><strong>{fleetModel}</strong></div><div className="wide"><small>Registration number</small><strong>{row.registration_number||"Not recorded"}</strong></div><strong className="identity">Vehicle identity</strong></span></span></span>}<h3>{title}</h3></div></div>{statusField&&row[statusField.key]&&<span className="recordStatus">{String(row[statusField.key])}</span>}</div>
          <div className="recordCardFields">{highlights.map(f=><div className="recordCardField" key={f.key}><small>{f.label}</small><b>{f.type==="date"?formatDate(String(row[f.key])):String(row[f.key])}</b></div>)}</div>
          <div className="recordCardFoot"><small>Updated {row.updated_at?formatDate(row.updated_at):row.created_at?formatDate(row.created_at):"—"}</small><div className="siteActions"><button className="iconAction" onClick={()=>startEdit(row)}>Edit</button>{isAdmin&&<button className="iconAction deactivate" onClick={()=>remove(row)}>Delete</button>}</div></div>
          <details className="recordCardDetails"><summary>View record details <span>→</span></summary><div className="recordCardFields expanded">{config.fields.map(f=><div className="recordCardField" key={f.key}><small>{f.label}</small><b>{row[f.key]===null||row[f.key]===undefined||row[f.key]===""?"—":f.type==="date"?formatDate(String(row[f.key])):String(row[f.key])}</b></div>)}<div className="recordCardField"><small>Created</small><b>{row.created_at?formatDateTime(row.created_at):"—"}</b></div></div></details>
        </article>;})}
      </div>}
      {(section==="breakdowns"||section==="maintenance")&&<><div className="siteListHeader"><div><h3>{section==="breakdowns"?"Vehicle IN breakdown list":"Previous maintenance visit records"}</h3><p>{section==="breakdowns"?"Every vehicle registered with Breakdown as its visit purpose appears here. Admin can add selected records to Breakdown Jobs.":"Records from the previous Vehicle IN / OUT process are available here."}</p></div><span className="siteCount">{legacyRows.length} Records</span></div>{legacyRows.length===0?<div className="siteEmpty">No previous records were found for this category.</div>:<div className="recordCardGrid">{legacyRows.map(v=><article className="recordCard" key={v.id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{v.ptc_id||"No PTC ID"}</span><h3>{v.vehicle_type||"Vehicle visit"}</h3><small>{v.purpose_of_visit||"—"}</small></div><span className="recordStatus">{v.status||"—"}</span></div><div className="recordCardFields">{[{label:"Problem / work",value:v.complaint},{label:"IN date",value:v.in_at?formatDateTime(v.in_at):"—"},{label:"OUT date",value:v.out_at?formatDateTime(v.out_at):"—"}].map(x=><div className="recordCardField" key={x.label}><small>{x.label}</small><b>{x.value||"—"}</b></div>)}</div>{section==="breakdowns"&&isAdmin&&<div className="recordCardFoot"><small>Vehicle IN breakdown</small><button className="primaryBtn siteSave" disabled={saving} onClick={()=>void addVehicleVisitToBreakdownJob(v)}>Add to Breakdown Jobs</button></div>}<details className="recordCardDetails"><summary>View record details <span>→</span></summary><div className="recordCardFields expanded">{Object.entries(v).filter(([key,value])=>!["id","site_id","created_by","user_id"].includes(key)&&value!==null&&value!==undefined&&value!=="").map(([key,value])=><div className="recordCardField" key={key}><small>{key.replace(/_/g," ")}</small><b>{/(^|_)(at|date|time)$/.test(key)&&!Number.isNaN(Date.parse(String(value)))?formatDateTime(String(value)):String(value)}</b></div>)}</div></details></article>)}</div>}</>}
      {section === "general-stores" && <GeneralStoreHistory profile={profile} sites={sites}/>}
      <div className="siteFootnote">Access is controlled by role and site permissions. Supervisors can access their assigned sites, while Store Keeper access is limited to parts and stores.</div>
    </section>;
  }

  if(section==="private-chat")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">COLLABORATION</span><h1>Team Messages</h1><p>Send a message to a team member or share an update with the whole team.</p></div><button className="refreshBtn" onClick={loadChat}>Refresh</button></div>
    {message&&<div className="siteError">{message}</div>}<div className="chatPanel"><div className="chatMessages">{chatRows.map(m=><div className={m.sender_id===profile.user_id?"chatBubble mine":"chatBubble"} key={m.id}><p>{m.message}</p><small>{formatDateTime(m.created_at)}</small></div>)}{chatRows.length===0&&<p className="muted">No messages yet. Start a conversation with your team.</p>}</div><form onSubmit={sendChat} className="chatComposer"><select aria-label="Message recipient" value={recipientId} onChange={e=>setRecipientId(e.target.value)}><option value="">Team broadcast</option>{chatUsers.map(u=><option key={u.user_id} value={u.user_id}>{u.full_name} · {u.username||u.role}</option>)}</select><textarea value={chatText} onChange={e=>setChatText(e.target.value)} placeholder="Write a team message..." maxLength={4000} required/><button className="primaryBtn siteSave">Send message</button></form></div>
  </section>;

  if(section==="notifications")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">OVERVIEW</span><h1>Notifications</h1><p>Updates about activity in the modules available to your role.</p></div><div className="moduleHeaderActions"><button className="refreshBtn" onClick={loadNotifications}>Refresh</button><button className="secondaryBtn" onClick={async()=>{await supabase?.from("notifications").update({is_read:true}).eq("user_id",profile.user_id).eq("is_read",false);await loadNotifications();}}>Mark all read</button></div></div><div className="moduleToolbar"><input aria-label="Search notifications" placeholder="Search notifications..." value={notificationSearch} onChange={e=>setNotificationSearch(e.target.value)}/><select aria-label="Notification status" value={notificationFilter} onChange={e=>setNotificationFilter(e.target.value as "all"|"unread"|"read")}><option value="all">All notifications</option><option value="unread">Unread</option><option value="read">Read</option></select></div><div className="recordCardGrid">{rows.filter(n=>(notificationFilter==="all"||(notificationFilter==="unread"?!n.is_read:n.is_read))&&(!notificationSearch||[n.title,n.message,n.category,n.module].join(" ").toLowerCase().includes(notificationSearch.toLowerCase()))).map(n=><article className="recordCard" key={n.id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{[n.category,n.module?.replace(/_/g," ")].filter(Boolean).join(" · ")||"WORKSPACE UPDATE"} · {formatDateTime(n.created_at)}</span><h3>{n.title}</h3><small>{n.is_read?"Read":"Unread"}</small></div><span className={n.is_read?"statusInactive":"statusActive"}>{n.is_read?"Read":"Unread"}</span></div><p className="recordCardNote">{n.message}</p><div className="recordCardFoot">{n.module&&<button className="iconAction" onClick={()=>onNavigate(({breakdown_jobs:"breakdowns",preventive_maintenance:"maintenance",tasks_projects:"tasks-projects",parts_orders:"orders",parts_receipts:"receipts",vehicle_visits:"vehicle-in-history",general_store_items:"general-stores",ptc_assets:"ptc-assets"} as Record<string,string>)[n.module]||"home")}>Open module</button>}{!n.is_read&&<button className="iconAction" onClick={async()=>{await supabase?.from("notifications").update({is_read:true}).eq("id",n.id);await loadNotifications();}}>Mark read</button>}</div></article>)}</div>{rows.filter(n=>(notificationFilter==="all"||(notificationFilter==="unread"?!n.is_read:n.is_read))&&(!notificationSearch||[n.title,n.message,n.category,n.module].join(" ").toLowerCase().includes(notificationSearch.toLowerCase()))).length===0&&<div className="siteEmpty">No notifications match this filter.</div>}</section>;

  if(section==="my-profile")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">ACCOUNT</span><h1>My Profile</h1><p>View your account details, role and assigned site.</p></div></div><div className="profileSummary"><div><small>FULL NAME</small><b>{profile.full_name}</b></div><div><small>USER ID</small><b>{profile.username||"—"}</b></div><div><small>ROLE</small><b>{profile.role}</b></div><div><small>ASSIGNED SITE</small><b>{profile.role==="admin"?"All sites":siteName(profile.site_id)}</b></div></div></section>;

  if(section==="home"||section==="my-actions")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">OVERVIEW</span><h1>{section==="home"?"Workspace home":"My actions"}</h1><p>{section==="home"?"Quick access to the main garage operations.":"Tasks and records that require your attention."}</p></div></div><div className="moduleQuickLinks"><button onClick={()=>onNavigate("vehicle-in")}>Vehicle IN</button><button onClick={()=>onNavigate("parts-order")}>Parts Orders</button><button onClick={()=>onNavigate("breakdowns")}>Breakdowns</button><button onClick={()=>onNavigate("maintenance")}>Preventive Maintenance</button></div><p className="siteFootnote">Use the sidebar to open a module. Assigned-site and role permissions remain active.</p></section>;

  if(section==="roles-permissions")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Roles and permissions</h1><p>Core role boundaries are protected at database level.</p></div></div><div className="recordCardGrid"><article className="recordCard"><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">SYSTEM ROLE</span><h3>Admin</h3><small>All sites</small></div><span className="recordStatus">Full access</span></div><p className="recordCardNote">All modules and administration.</p><details className="recordCardDetails"><summary>View record details <span>→</span></summary><div className="recordCardFields expanded"><div className="recordCardField"><small>Security</small><b>Full access</b></div></div></details></article><article className="recordCard"><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">SYSTEM ROLE</span><h3>Supervisor</h3><small>Assigned site only</small></div><span className="recordStatus">RLS enforced</span></div><p className="recordCardNote">Vehicles, breakdowns, maintenance, parts and tasks.</p></article><article className="recordCard"><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">SYSTEM ROLE</span><h3>Store Keeper</h3><small>All sites; no vehicle records</small></div><span className="recordStatus">RLS enforced</span></div><p className="recordCardNote">Parts orders, receipts and general stores.</p></article><article className="recordCard"><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">SYSTEM ROLE</span><h3>Manager</h3><small>All sites; reports only</small></div><span className="recordStatus">Read only</span></div><p className="recordCardNote">Daily dashboard, date-range reports, vehicle and breakdown performance, parts, purchases, costs and maintenance. Excel/PDF export; no create, edit or delete access.</p></article></div><div className="siteFootnote">Changing core role access requires a reviewed database policy migration. This prevents an Admin from accidentally granting vehicle data access to a Store Keeper.</div></section>;

  if(section==="settings")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Settings</h1><p>Workspace branding and general preferences.</p></div></div><div className="siteFormCard"><form className="siteForm" onSubmit={async e=>{e.preventDefault();if(!supabase)return;setSettingNotice("");const values=[["app_name",settingName],["primary_color",settingColor],["language",settingLanguage]];for(const [k,v] of values){const {error}=await supabase.from("app_settings").upsert({setting_key:k,setting_value:{value:v},updated_by:profile.user_id});if(error){setSettingNotice(error.message);return;}}setSettingNotice("Settings saved successfully.");await logAction("update","settings",null,{app_name:settingName,primary_color:settingColor,language:settingLanguage});}}><div className="siteFields"><label>Application name<input value={settingName} onChange={e=>setSettingName(e.target.value)}/></label><label>Primary colour<input type="color" value={settingColor} onChange={e=>setSettingColor(e.target.value)}/></label><label>Language<select value={settingLanguage} onChange={e=>setSettingLanguage(e.target.value)}><option>English</option><option>Arabic</option></select></label></div><div className="siteFormActions"><button className="primaryBtn siteSave">Save settings</button></div>{settingNotice&&<div className={settingNotice.includes("successfully")?"siteSuccess":"siteError"}>{settingNotice}</div>}</form></div><div className="siteFootnote">AI integrations, external messaging and advanced feature switches are not enabled by this build; no external API keys are stored in the browser.</div></section>;

  if(section==="audit-history")return <AuditHistory profile={profile}/>;
  if(section==="system-health")return <SystemHealth sites={sites}/>;
  if(section==="master-data")return <MasterData profile={profile}/>;
  if(section==="historical-imports")return <HistoricalImports profile={profile}/>;
  if(section==="ask-ptc-data")return <AskData/>;
  if(section==="maintenance-history")return <MaintenanceHistory profile={profile} sites={sites}/>;
  if(section==="centralized-reports")return <CentralReports profile={profile} sites={sites}/>;
  if(section==="parts-purchasing")return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">PARTS AND SERVICES</span><h1>Parts and purchasing</h1><p>New Supervisor orders first appear in the Store Keeper New Request folder. After Request Number and Request Date are registered, they move to Parts and purchasing for invoice updates. Once Invoice Number and Total Cost are saved, Store Keeper editing is locked; Admin can still correct the record.</p></div></div><p className="siteFootnote">Store Keeper sees parts information across sites only. Vehicle details remain hidden. Admin retains edit access to purchasing records.</p></section>;
  if(section==="help-guide") {
    const guideByRole:Record<Profile["role"],{title:string;description:string}[]> = {
      admin: [
        {title:"Dashboard and daily workspace",description:"Use Dashboard to review operational summaries, breakdown activity, maintenance indicators and vehicle visits. My actions shows pending work. Home is the general workspace. Notifications shows system updates, and My profile contains your account and preferences."},
        {title:"Vehicle IN",description:"Register each vehicle arriving at the garage. Select the site and vehicle, choose the purpose of visit, enter the complaint or problem and add work description or remarks. Save to create the IN record. Available purposes include Vehicle Breakdown, Maintenance, Preventive Maintenance, General Maintenance, Inspection, Tyre Change / Repair, Battery Issue, Accident Repair, Electrical Work, Washing / Cleaning and Other."},
        {title:"Vehicle OUT, movement history and PTC assets",description:"When work is finished, open Vehicle OUT, select the vehicle currently in the garage, record completed work, work team and remarks, then confirm release. IN History and OUT History show previous movements. PTC assets provides the vehicle and equipment asset register."},
        {title:"Breakdown dashboard and jobs",description:"Use Breakdown dashboard to review workload and status summaries. Breakdowns and jobs lets you register and track faults, priority, assigned work and job status. Update jobs as work progresses and mark them completed only after repair is finished."},
        {title:"Preventive maintenance and Maintenance History",description:"Create recurring maintenance schedules, set work and intervals, record current meter values, due dates and responsible persons. Update status as work progresses. Maintenance History lets you review previous maintenance records."},
        {title:"Parts request, purchasing and receiving workflow",description:"Admin can manage parts requests across all sites. Supervisor creates a request in New Parts Request; it appears in Store Keeper New Request. Store Keeper enters Request Number and Request Date, then confirms it from Ordered to Purchased. Store Keeper then records Supplier Company, Invoice Number, Invoice Date, Total Cost and currency in Parts and purchasing. Supervisor records each physical delivery in Parts Order; partial deliveries remain open and the order moves to Received History only after the full quantity is received."},
        {title:"General Stores and purchasing administration",description:"Manage General Stores stock, quantities and reorder points. Review incoming requests in New Request, confirm registered orders as Purchased, and update supplier and invoice details in Parts and purchasing. Admin can view and manage every site and correct purchasing information even after Store Keeper completion."},
        {title:"Tasks and projects, Private chat",description:"Use Tasks and projects to review assigned work, due dates, priority and progress. Use Private chat for work-related coordination. Do not share passwords or confidential access details in chat."},
        {title:"Report Creation and Centralized reports",description:"Use Report Creation to prepare and export operational reports with the available filters and date range. Centralized reports shows totals across available modules. Data visibility remains subject to account permissions."},
        {title:"Administration",description:"Employee directory manages employee information. Users lets you create Supervisor and Store Keeper accounts, assign Supervisor sites and activate or deactivate accounts. Roles and permissions, Master data, Site Management, Audit history, Settings, Historical imports, System health and Ask PTC data support administration and oversight."},
        {title:"Notifications, My profile and Help",description:"Review notifications relevant to your account, maintain your profile and preferences, and use this guide to understand module workflows."},
        {title:"Good practice",description:"Choose the correct site and vehicle before saving. Check PTC ID, quantity, Request Number, supplier and invoice details. Update records promptly and use history pages to verify earlier entries. Dates display as DD-MM-YY. Never use another person's account."}
      ],
      supervisor: [
        {title:"Vehicle IN",description:"Register each vehicle arriving at your assigned site. Select the vehicle, choose the purpose of visit, enter the complaint or problem and add work description or remarks. Save to create the IN record. Available purposes include Vehicle Breakdown, Maintenance, Preventive Maintenance, General Maintenance, Inspection, Tyre Change / Repair, Battery Issue, Accident Repair, Electrical Work, Washing / Cleaning and Other."},
        {title:"Vehicle OUT",description:"When work is finished, open Vehicle OUT, select the vehicle currently in the garage, record completed work, work team and remarks, then confirm release. Check the vehicle details before confirming its release."},
        {title:"IN History and OUT History",description:"Use IN History to review saved vehicle arrivals and OUT History to review released vehicles. Check dates, status, work details and remarks when verifying previous movements."},
        {title:"PTC assets",description:"Use PTC assets to view the asset information available to your assigned site. Check the correct asset details before creating related operational records."},
        {title:"New Parts Request",description:"Create a parts request for your assigned site. Add the required part name or number, quantity, priority and notes, then submit it. The request is sent to Store Keeper New Request for registration and purchasing."},
        {title:"Parts Order and Received History",description:"Open Parts Order to review purchased and outstanding requests. When parts physically arrive, record the quantity received and remarks. You can record partial deliveries more than once; the order stays open until the full quantity is received. Fully received orders move to Received History."},
        {title:"General Stores",description:"Review and update general-store stock for your assigned site. Enter accurate item details, available quantity, reorder point and remarks. Every saved change is recorded in the General Stores history so previous and updated values can be reviewed."},
        {title:"Good practice",description:"Always work under the correct assigned site. Verify vehicle, part and quantity details before saving. Use IN/OUT and parts histories to check earlier records. Dates display as DD-MM-YY. Contact Admin if a required module or site is missing."}
      ],
      manager: [
        {title:"Manager Dashboard",description:"Review all-site daily activity or choose any date range. The dashboard summarizes vehicle visits, breakdowns, repairs, parts requests, receipts, purchase invoices and costs, site performance and maintenance history. Use Export Excel or Export PDF to download the filtered report. Manager access is view-only; records cannot be created, edited or deleted."},
        {title:"Notifications and My profile",description:"Review account notifications and your Manager profile. Contact Admin if your account or access needs to change."}
      ],
      storekeeper: [
        {title:"Notifications",description:"Review notifications related to parts orders, purchasing and parts receipts. Notifications are limited to parts-related information."},
        {title:"My profile",description:"View your account information and maintain the profile preferences available to your account."},
        {title:"New Request",description:"Review new parts requests from all sites. Enter the manually generated Request Number and Request Date. Saving moves the request to Parts and purchasing under Ordered."},
        {title:"Parts Orders",description:"Review parts requests from every site and check their current status, quantities and purchasing progress. The request and receipt history remains available in the relevant modules."},
        {title:"Parts Received",description:"Review the physical receipt records created by Supervisors. This page is view-only for Store Keeper."},
        {title:"General Stores",description:"Manage stock items, categories, units, available quantities, reorder points and remarks across sites. When any item quantity or detail is updated, the system keeps a history entry with the previous values, updated values, person making the change and date/time."},
        {title:"Parts and purchasing",description:"Open Parts and purchasing and select Ordered. Confirm the registered request to move it to Purchased. Then enter Supplier Company Name, Invoice Number, Invoice Date, Total Cost and currency. After Invoice Number and Total Cost are saved, the record becomes read-only for Store Keeper. Admin can still edit it."},
        {title:"Good practice",description:"Check Request Number, Request Date, supplier company name, invoice number, invoice date, cost, currency and quantities before saving. Use Parts Orders, Parts Received and General Stores history to verify earlier activity. Dates display as DD-MM-YY."}
      ]
    };
    const guide = guideByRole[profile.role];
    const roleTitle = profile.role === "admin" ? "Admin user guide" : profile.role === "supervisor" ? "Supervisor user guide" : "Store Keeper user guide";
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
function SystemHealth({sites}:{sites:Site[]}){
 const [health,setHealth]=useState<any[]>([]);const [checked,setChecked]=useState(false);
 useEffect(()=>{void(async()=>{const tables=["sites","profiles","vehicle_visits","parts_orders","parts_receipts","breakdown_jobs","preventive_maintenance","maintenance_history","maintenance_import_batches","maintenance_import_staging","ptc_assets","general_store_items","tasks_projects"];const out=await Promise.all(tables.map(async t=>{const {count,error}=await supabase!.from(t).select("*",{count:"exact",head:true});return {table:t,ok:!error,count:count||0,error:error?.message};}));setHealth(out);setChecked(true);})();},[]);
 return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>System health</h1><p>Live database connectivity and key table checks.</p></div><span className="statusActive">{sites.length} sites loaded</span></div><div className="recordCardGrid">{health.map(h=><article className="recordCard" key={h.table}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">DATABASE COMPONENT</span><h3>{h.table.replace(/_/g," ")}</h3><small>{h.error||"Query successful"}</small></div><span className={h.ok?"statusActive":"statusInactive"}>{h.ok?"Connected":"Error"}</span></div><div className="recordCardFields"><div className="recordCardField"><small>Visible records</small><b>{h.count}</b></div><div className="recordCardField"><small>Check status</small><b>{h.ok?"Passed":"Failed"}</b></div></div><details className="recordCardDetails"><summary>View record details <span>→</span></summary><div className="recordCardFields expanded"><div className="recordCardField"><small>Component</small><b>{h.table.replace(/_/g," ")}</b></div><div className="recordCardField"><small>Diagnostic</small><b>{h.error||"Query successful"}</b></div></div></details></article>)}</div>{checked&&<p className="siteFootnote">Checks completed. Counts are subject to the signed-in role's Row Level Security visibility.</p>}</section>;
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
 const [raw,setRaw]=useState("");const [notice,setNotice]=useState("");const [table,setTable]=useState("ptc_assets");const [previewCount,setPreviewCount]=useState(0);const [busy,setBusy]=useState(false);
 const tables=[{value:"ptc_assets",label:"PTC assets"},{value:"general_store_items",label:"General Stores"},{value:"preventive_maintenance",label:"Preventive maintenance"}];
 function parseInput(){
   const input=raw.trim();if(!input)throw new Error("Paste or type your historical data first.");
   let parsed:any;
   if(input.startsWith("[")||input.startsWith("{")){
     try{parsed=JSON.parse(input);}catch{throw new Error("Invalid JSON. Check commas, quotation marks and brackets.");}
     if(Array.isArray(parsed)){}
     else if(parsed&&typeof parsed==="object"){
       const wrapped=parsed.records??parsed.rows??parsed.data??parsed.items;
       parsed=Array.isArray(wrapped)?wrapped:[parsed];
     }else throw new Error("JSON must contain an array of records or one record object.");
   }else{
     parsed=parseCsvRows(input);
   }
   if(!Array.isArray(parsed)||parsed.length===0)throw new Error("No records found. Provide at least one data row.");
   if(parsed.length>500)throw new Error("Maximum 500 records per import.");
   if(parsed.some((row:any)=>!row||typeof row!=="object"||Array.isArray(row)))throw new Error("Every imported record must be a JSON object or a CSV data row.");
   return parsed as Record<string,any>[];
 }
 function validate(){
   try{const rows=parseInput();setPreviewCount(rows.length);setNotice(rows.length+" record(s) ready. Check the selected table, then click Import records.");}
   catch(error){setPreviewCount(0);setNotice(error instanceof Error?error.message:"Could not validate the data.");}
 }
 async function importRows(e:React.FormEvent){
   e.preventDefault();if(!supabase||busy)return;
   let rows:Record<string,any>[];
   try{rows=parseInput();}catch(error){setPreviewCount(0);setNotice(error instanceof Error?error.message:"Could not read the data.");return;}
   setBusy(true);setNotice("Importing "+rows.length+" record(s)...");
   const payload=rows.map(row=>{const {id:_internalId,created_by:_createdBy,...fields}=row;return {...fields,created_by:profile.user_id,site_id:fields.site_id||profile.site_id};});
   const {error}=await supabase.from(table).insert(payload);
   if(error){setNotice("Import failed: "+error.message);setPreviewCount(rows.length);}
   else{setNotice("Successfully imported "+rows.length+" historical record(s) into "+tables.find(x=>x.value===table)?.label+". Existing records were not changed.");setRaw("");setPreviewCount(0);}
   setBusy(false);
 }
 return <section className="sitePage">
   <div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Historical imports</h1><p>Import older asset, stores or maintenance records without replacing existing data.</p></div></div>
   <div className="siteFormCard"><form className="siteForm" onSubmit={importRows}>
     <div className="siteFields"><label>Import into<select value={table} onChange={e=>{setTable(e.target.value);setNotice("");setPreviewCount(0);}}>{tables.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></label></div>
     <label>Paste JSON array, JSON object, or CSV<textarea rows={12} value={raw} onChange={e=>{setRaw(e.target.value);setNotice("");setPreviewCount(0);}} placeholder={'CSV example:\nasset_name,asset_type,serial_number\nGenerator,Equipment,GEN-001\n\nJSON example:\n[{"asset_name":"Generator","asset_type":"Equipment"}]'}/></label>
     <div className="siteFormActions"><button type="button" className="secondaryBtn" onClick={validate} disabled={busy}>Validate data</button><button className="primaryBtn siteSave" disabled={busy}>{busy?"Importing...":"Import records"}</button></div>
     {previewCount>0&&<div className="siteSuccess">{previewCount} record(s) validated and ready to import.</div>}
     {notice&&<div className={notice.toLowerCase().includes("fail")||notice.toLowerCase().includes("invalid")||notice.toLowerCase().includes("error")||notice.toLowerCase().includes("empty")||notice.toLowerCase().includes("paste")?"siteError":"siteSuccess"}>{notice}</div>}
   </form></div>
   <div className="siteFootnote">Supported formats: JSON array, one JSON object, JSON wrapped in records / rows / data / items, and CSV with a header row. Maximum 500 records per import. Imports are additive; existing records are not deleted or overwritten. Use the exact database column names in your headers.</div>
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
   if(/(^|_)(at|date|time)$/.test(key)&&!Number.isNaN(Date.parse(String(v))))return formatDateTime(v);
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
 useEffect(()=>{void(async()=>{const tables=profile.role==="storekeeper"?["parts_orders","parts_receipts","general_store_items"]:["vehicle_visits","parts_orders","parts_receipts","breakdown_jobs","preventive_maintenance","maintenance_history","ptc_assets","general_store_items","tasks_projects"];const rows=await Promise.all(tables.map(async t=>{const {count}=await supabase!.from(t).select("*",{count:"exact",head:true});return {name:t,count:count||0};}));setSummary(rows);})();},[]);
 return <section className="sitePage"><div className="siteIntro"><div><span className="eyebrow dark">INSIGHTS</span><h1>Centralized reports</h1><p>Live record totals across available operational modules.</p></div></div><div className="moduleStats">{summary.map(x=><article key={x.name}><small>{x.name.replace(/_/g," ")}</small><b>{x.count}</b></article>)}</div><p className="siteFootnote">Counts reflect the signed-in role's permitted data. For date-range vehicle exports, use Report Creation.</p></section>;
}
