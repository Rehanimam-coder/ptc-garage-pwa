"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { LockKeyhole, RefreshCw, Save, ShieldCheck } from "lucide-react";

type User = { user_id: string; username: string | null; full_name: string; role: string; is_active: boolean };
type Permission = { module_key: string; can_view: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean };
type ModuleGroup = { label: string; modules: { key: string; label: string }[] };

const groups: ModuleGroup[] = [
  { label: "Vehicle Management", modules: [
    { key: "vehicle-in", label: "Vehicle IN" }, { key: "vehicle-out", label: "Vehicle OUT" },
    { key: "vehicle-in-history", label: "IN History" }, { key: "vehicle-out-history", label: "OUT History" },
    { key: "ptc-assets", label: "PTC Assets" }, { key: "home", label: "Home" }, { key: "my-actions", label: "My actions" }, { key: "my-profile", label: "My profile" }, { key: "help-guide", label: "Help and user guide" }
  ]},
  { label: "Workshop & Maintenance", modules: [
    { key: "breakdowns", label: "Breakdown Management" }, { key: "general-maintenance", label: "Daily Maintenance" },
    { key: "maintenance-history", label: "Daily Maintenance History" }, { key: "maintenance", label: "Preventive Maintenance" }
  ]},
  { label: "Parts & Services", modules: [
    { key: "parts-order", label: "New Parts Request" }, { key: "orders", label: "Parts Order" }, { key: "parts-receive", label: "Parts Received" },
    { key: "new-requests", label: "New Request" }, { key: "receipts", label: "Received History" }, { key: "general-stores", label: "General Stores" },
    { key: "parts-purchasing", label: "Parts and Purchasing" }
  ]},
  { label: "Collaboration", modules: [
    { key: "tasks-projects", label: "Tasks & Projects" }, { key: "private-chat", label: "Private Chat" }, { key: "notifications", label: "Notifications" }
  ]},
  { label: "Reports & Finance", modules: [
    { key: "reports", label: "Report Creation" }, { key: "centralized-reports", label: "Centralized Reports" }, { key: "petty-cash", label: "Petty Cash Tracker" },
    { key: "manager-dashboard", label: "Manager Dashboard" }
  ]},
  { label: "Administration", modules: [
    { key: "employee-directory", label: "Employee Directory" }, { key: "users", label: "Users" }, { key: "roles-permissions", label: "Roles and Permissions" },
    { key: "master-data", label: "Master Data" }, { key: "sites", label: "Site Management" },
    { key: "audit-history", label: "Audit History" }, { key: "settings", label: "Settings" },
    { key: "historical-imports", label: "Historical Imports" }, { key: "system-health", label: "System Health" },
    { key: "ask-ptc-data", label: "Ask PTC Data" }, { key: "vehicle-cards", label: "Vehicle Cards" }
  ]}
];

const actions = ["can_view", "can_add", "can_edit", "can_delete"] as const;
const adminOnlyModules = new Set(["reports","petty-cash","new-requests","parts-purchasing","employee-directory","users","roles-permissions","master-data","sites","audit-history","settings","historical-imports","system-health","ask-ptc-data","vehicle-cards"]);
const actionLabels = ["View", "Add", "Edit", "Delete"];
const blank = (module_key: string, role = ""): Permission => {
  const supervisor = new Set(["vehicle-in","vehicle-out","vehicle-in-history","vehicle-out-history","parts-order","orders","parts-receive","receipts","general-stores","my-profile","help-guide"]);
  const manager = new Set(["manager-dashboard","notifications","my-profile","help-guide"]);
  const projectManager = new Set(["ptc-assets","private-chat","tasks-projects","notifications"]);
  const canView = role === "supervisor" ? supervisor.has(module_key) : role === "manager" ? manager.has(module_key) : role === "project_manager" ? projectManager.has(module_key) || module_key === "breakdowns" : false;
  const canAdd = role === "supervisor"
    ? ["vehicle-in","parts-order","parts-receive","general-stores"].includes(module_key)
    : role === "project_manager" && ["ptc-assets","private-chat","tasks-projects"].includes(module_key);
  const canEdit = role === "supervisor"
    ? ["vehicle-out","vehicle-in-history","orders","general-stores"].includes(module_key)
    : role === "project_manager"
      ? ["ptc-assets","tasks-projects","notifications"].includes(module_key)
      : role === "manager" && ["notifications","my-profile"].includes(module_key);
  const canDelete = role === "supervisor"
    ? module_key === "general-stores"
    : role === "project_manager" && ["private-chat","tasks-projects"].includes(module_key);
  return { module_key, can_view: canView, can_add: canAdd, can_edit: canEdit, can_delete: canDelete };
};

export default function RolePermissions({ onUsersChanged }: { onUsersChanged?: () => void }) {
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUser, setSelectedUser] = useState("");
  const [saved, setSaved] = useState<Record<string, Permission>>({});
  const [draft, setDraft] = useState<Record<string, Permission>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const modules = useMemo(() => groups.flatMap(group => group.modules), []);

  async function loadUsers() {
    if (!supabase) return;
    setLoading(true); setMessage("");
    const { data, error } = await supabase.from("profiles")
      .select("user_id,username,full_name,role,is_active")
      .neq("role", "admin").order("full_name");
    if (error) setMessage("Could not load users: " + error.message);
    else {
      const list = (data || []) as User[];
      setUsers(list);
      if (!selectedUser && list.length) setSelectedUser(list[0].user_id);
    }
    setLoading(false);
  }

  async function loadPermissions(userId: string) {
    if (!supabase || !userId) return;
    setLoading(true); setMessage("");
    const { data, error } = await supabase.from("user_module_permissions")
      .select("module_key,can_view,can_add,can_edit,can_delete").eq("user_id", userId);
    const role = users.find(user => user.user_id === userId)?.role || "";
    const defaults: Record<string, Permission> = {};
    modules.forEach(module => { defaults[module.key] = blank(module.key, role); });
    if (error) {
      setMessage("Permissions table is not ready yet. Apply the included database migration first. " + error.message);
      setSaved(defaults); setDraft(defaults);
    } else {
      const rows: Record<string, Permission> = { ...defaults };
      (data || []).forEach((row: Permission) => { rows[row.module_key] = row; });
      setSaved(rows); setDraft(rows);
    }
    setLoading(false);
  }

  useEffect(() => { void loadUsers(); }, []);
  useEffect(() => { if (selectedUser) void loadPermissions(selectedUser); }, [selectedUser]);

  function change(moduleKey: string, action: typeof actions[number], value: boolean) {
    setDraft(current => ({ ...current, [moduleKey]: { ...(current[moduleKey] || blank(moduleKey)), [action]: value } }));
  }

  async function save() {
    if (!supabase || !selectedUser || saving) return;
    setSaving(true); setMessage("");
    const rows = modules.map(module => draft[module.key] || blank(module.key, selected?.role || "")).map(row => ({ user_id: selectedUser, ...row }));
    const { error } = await supabase.from("user_module_permissions").upsert(rows, { onConflict: "user_id,module_key" });
    if (error) setMessage("Could not save permissions: " + error.message);
    else { setSaved(draft); setMessage("Permissions saved. The user must sign out and sign in again to refresh access."); onUsersChanged?.(); }
    setSaving(false);
  }

  async function reset() {
    if (!supabase || !selectedUser || saving) return;
    if (!window.confirm("Remove all custom permissions for this user and return to the existing role defaults?")) return;
    setSaving(true); setMessage("");
    const { error } = await supabase.from("user_module_permissions").delete().eq("user_id", selectedUser);
    if (error) setMessage("Could not reset permissions: " + error.message);
    else {
      const role = selected?.role || "";
      const defaults: Record<string, Permission> = {};
      modules.forEach(module => { defaults[module.key] = blank(module.key, role); });
      setSaved(defaults); setDraft(defaults);
      setMessage("Custom permissions removed. The matrix has been restored to this user's role defaults.");
      onUsersChanged?.();
    }
    setSaving(false);
  }

  const selected = users.find(user => user.user_id === selectedUser);
  return <section className="sitePage">
    <div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Module & Action Permissions</h1><p>Set individual module access and View, Add, Edit and Delete rights for each team account.</p></div>
      <button type="button" className="refreshBtn" onClick={() => { void loadUsers(); if (selectedUser) void loadPermissions(selectedUser); }}><RefreshCw size={16}/> Refresh</button>
    </div>
    <div className="siteFormCard">
      <div className="siteFormTitle"><div className="siteIcon"><ShieldCheck size={20}/></div><div><h3>Select team member</h3><p>Existing role and site restrictions remain separate from these individual settings.</p></div></div>
      {loading && !users.length ? <div className="siteEmpty">Loading team accounts...</div> : <label style={{display:"block",maxWidth:520}}>User account
        <select style={{display:"block",width:"100%",marginTop:8}} value={selectedUser} onChange={event => setSelectedUser(event.target.value)}>
          <option value="">Select a user</option>{users.map(user => <option key={user.user_id} value={user.user_id}>{user.full_name} ({user.username || user.role}){user.is_active ? "" : " — Inactive"}</option>)}
        </select>
      </label>}
      {selected && <div className="siteFootnote" style={{marginTop:14}}><LockKeyhole size={15}/> {selected.role.replaceAll("_"," ")} · {selected.is_active ? "Active account" : "Inactive account"}</div>}
    </div>
    {selectedUser && <div className="siteFormCard" style={{marginTop:18}}>
      <div className="siteListHeader"><div><h3>Module access matrix</h3><p>Tick each action independently. Initial values reflect existing role defaults. Admin-only areas remain restricted by the account role.</p></div><span className="siteCount">{modules.length} modules</span></div>
      {groups.map(group => <div key={group.label} style={{marginTop:20}}>
        <h3 style={{fontSize:15,marginBottom:10}}>{group.label}</h3>
        <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:620}}>
          <thead><tr><th style={{textAlign:"left",padding:10}}>Module</th>{actionLabels.map(label => <th key={label} style={{padding:10}}>{label}</th>)}</tr></thead>
          <tbody>{group.modules.map(module => <tr key={module.key} style={{borderTop:"1px solid var(--border, #e5e7eb)"}}>
            <td style={{padding:10,fontWeight:600}}>{module.label}</td>
            {actions.map((action,index) => <td key={action} style={{textAlign:"center",padding:10}}><input aria-label={module.label + " " + actionLabels[index]} type="checkbox" checked={Boolean(draft[module.key]?.[action])} disabled={loading || saving || adminOnlyModules.has(module.key)} onChange={event => change(module.key,action,event.target.checked)}/></td>)}
          </tr>)}</tbody>
        </table></div>
      </div>)}
      {message && <div className={message.includes("saved") || message.includes("removed") ? "siteSuccess" : "siteError"} style={{marginTop:16}}>{message}</div>}
      <div className="siteFormActions" style={{marginTop:18}}><button type="button" className="secondaryBtn" disabled={saving || loading} onClick={() => void reset()}>Reset to role defaults</button><button type="button" className="primaryBtn siteSave" disabled={saving || loading || !selectedUser} onClick={() => void save()}>{saving ? "Saving..." : "Save permissions"} <Save size={16}/></button></div>
    </div>}
  </section>;
}
