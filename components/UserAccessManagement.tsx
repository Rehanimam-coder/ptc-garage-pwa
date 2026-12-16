"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Save, ShieldCheck, RefreshCw } from "lucide-react";

type User = { user_id: string; username: string | null; full_name: string; role: string; role_label?: string | null; site_id: string | null; is_active: boolean };
type Site = { id: string; name: string };
type Grant = { module_key: string; can_view: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean; allowed_site_ids: string[] };

const MODULES = [
  ["vehicle-in","Vehicle IN"],["vehicle-out","Vehicle OUT"],["vehicle-in-history","Vehicle IN History"],["vehicle-out-history","Vehicle OUT History"],
  ["breakdowns","Breakdown Management"],["maintenance","Daily Maintenance"],["general-maintenance","General Maintenance"],["maintenance-history","Daily Maintenance History"],
  ["parts-order","Parts Order"],["orders","Parts Order History"],["new-requests","New Requests"],["parts-purchasing","Parts & Purchasing"],["parts-receive","Parts Received"],["receipts","Parts Received History"],["general-stores","General Stores"],
  ["ptc-assets","PTC Assets"],["tasks-projects","Tasks & Projects"],["private-chat","Private Chat"],["reports","Report Creation"],["petty-cash","Petty Cash Tracker"],
  ["employee-directory","Employee Directory"],["master-data","Master Data"],["audit-history","Audit History"],["settings","Settings"],["sites","Site Management"],["historical-imports","Historical Imports"],["system-health","System Health"],["ask-ptc-data","Ask PTC Data"],["vehicle-cards","Vehicle Cards"]
] as const;
const blank = (module_key: string): Grant => ({ module_key, can_view:false, can_add:false, can_edit:false, can_delete:false, allowed_site_ids:[] });

export default function UserAccessManagement({ adminRole }: { adminRole: string }) {
  const [users,setUsers]=useState<User[]>([]);
  const [sites,setSites]=useState<Site[]>([]);
  const [selected,setSelected]=useState("");
  const [roleLabel,setRoleLabel]=useState("");
  const [grants,setGrants]=useState<Record<string,Grant>>({});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  const activeUser=users.find(u=>u.user_id===selected);
  const siteName=useMemo(()=>new Map(sites.map(s=>[s.id,s.name])),[sites]);

  async function load() {
    if (!supabase || adminRole!=="admin") return;
    setLoading(true); setMessage("");
    const [u,s]=await Promise.all([
      supabase.from("profiles").select("user_id,username,full_name,role,role_label,site_id,is_active").order("full_name"),
      supabase.from("sites").select("id,name").eq("is_active",true).order("name")
    ]);
    if(u.error||s.error) setMessage("Could not load users/sites: "+(u.error?.message||s.error?.message));
    else { setUsers((u.data||[]) as User[]); setSites((s.data||[]) as Site[]); }
    setLoading(false);
  }
  async function loadUser(id:string) {
    if(!supabase||!id)return;
    setMessage("");
    const user=users.find(u=>u.user_id===id);
    setRoleLabel(user?.role_label||"");
    const {data,error}=await supabase.from("user_module_permissions").select("module_key,can_view,can_add,can_edit,can_delete,allowed_site_ids").eq("user_id",id);
    if(error){setMessage("Could not load permissions: "+error.message);return;}
    const next:Record<string,Grant>={};
    for(const [key] of MODULES) next[key]=blank(key);
    for(const row of data||[]) next[row.module_key]={...blank(row.module_key),...row,allowed_site_ids:row.allowed_site_ids||[]};
    setGrants(next);
  }
  useEffect(()=>{void load();},[adminRole]);
  useEffect(()=>{if(selected)void loadUser(selected);else{setRoleLabel("");setGrants({});}},[selected,users.length]);
  function patch(key:string,patch:Partial<Grant>){setGrants(current=>({...current,[key]:{...(current[key]||blank(key)),...patch}}));}
  async function save(){
    if(!supabase||!activeUser||activeUser.role==="admin")return;
    setSaving(true);setMessage("");
    const {error:roleError}=await supabase.from("profiles").update({role_label:roleLabel.trim()||null}).eq("user_id",selected);
    if(roleError){setMessage("Role label save failed: "+roleError.message);setSaving(false);return;}
    const rows=Object.values(grants).filter(g=>g.can_view||g.can_add||g.can_edit||g.can_delete).map(g=>({...g,user_id:selected,allowed_site_ids:g.allowed_site_ids,updated_by:null}));
    const {error:deleteError}=await supabase.from("user_module_permissions").delete().eq("user_id",selected);
    if(deleteError){setMessage("Could not replace permission list: "+deleteError.message);setSaving(false);return;}
    if(rows.length){const {error}=await supabase.from("user_module_permissions").insert(rows);if(error){setMessage("Role label saved, but permissions failed: "+error.message);setSaving(false);return;}}
    setMessage("Saved. These settings are stored; module-level enforcement must be enabled in the app/database release before custom access is relied on.");
    await load(); await loadUser(selected); setSaving(false);
  }
  if(adminRole!=="admin")return null;
  return <section className="sitePage">
    <div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>User Access Management</h1><p>Set a custom role label and module permissions for each account. Admin accounts are protected.</p></div><button className="refreshBtn" onClick={()=>void load()}><RefreshCw size={16}/> Refresh</button></div>
    <div className="siteFormCard">
      <div className="siteFormTitle"><div className="siteIcon"><ShieldCheck size={20}/></div><div><h3>Choose a team member</h3><p>Existing access is not changed until you save a new permission set.</p></div></div>
      <div className="siteFields">
        <label>Select user<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select team member</option>{users.filter(u=>u.role!=="admin").map(u=><option key={u.user_id} value={u.user_id}>{u.full_name} · {u.username||u.role}</option>)}</select></label>
        <label>Custom role name<input value={roleLabel} onChange={e=>setRoleLabel(e.target.value)} placeholder="e.g. Workshop Incharge / ENG Hesham" maxLength={80}/></label>
      </div>
      {activeUser&&<p className="siteFootnote">Internal account role: {activeUser.role}. Assigned site: {activeUser.site_id?(siteName.get(activeUser.site_id)||"Assigned site"):"Not restricted by profile site"}.</p>}
    </div>
    {selected&&<div className="siteFormCard">
      <div className="siteListHeader"><div><h3>Module permissions</h3><p>Choose View, Add, Edit and Delete separately. For site-based modules, select the allowed sites.</p></div></div>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:760}}><thead><tr>{["Module","View","Add","Edit","Delete","Allowed sites"].map(h=><th key={h} style={{textAlign:"left",padding:10,borderBottom:"1px solid #ddd"}}>{h}</th>)}</tr></thead><tbody>
      {MODULES.map(([key,label])=>{const g=grants[key]||blank(key);return <tr key={key}><td style={{padding:10,borderBottom:"1px solid #eee",fontWeight:600}}>{label}</td>{(["can_view","can_add","can_edit","can_delete"] as const).map(field=><td key={field} style={{padding:10,borderBottom:"1px solid #eee"}}><input aria-label={label+" "+field} type="checkbox" checked={g[field]} onChange={e=>patch(key,{[field]:e.target.checked})}/></td>)}<td style={{padding:10,borderBottom:"1px solid #eee"}}><select multiple value={g.allowed_site_ids} onChange={e=>patch(key,{allowed_site_ids:Array.from(e.target.selectedOptions).map(o=>o.value)})} style={{minWidth:150,minHeight:64}}>{sites.map(site=><option key={site.id} value={site.id}>{site.name}</option>)}</select><small style={{display:"block"}}>Ctrl-click for multiple</small></td></tr>})}
      </tbody></table></div>
      <p className="siteFootnote">An empty site selection grants no site-bound records. Admin access cannot be edited here.</p>
      {message&&<div className={message.startsWith("Saved")?"siteSuccess":"siteError"}>{message}</div>}
      <div className="siteFormActions"><button className="primaryBtn siteSave" disabled={saving||!activeUser||activeUser.role==="admin"} onClick={()=>void save()}>{saving?"Saving...":"Save permissions"} <Save size={16}/></button></div>
    </div>}
    {loading&&<div className="siteEmpty">Loading accounts...</div>}
  </section>;
}
