"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Activity, Check, Eye, LockKeyhole, Plus, RefreshCw, RotateCcw, Save, ShieldCheck, SlidersHorizontal, Trash2, UserRound, Pencil, Layers3 } from "lucide-react";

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
    { key: "maintenance-history", label: "Daily Maintenance History" }, { key: "employee-maintenance-update", label: "Employee Work Updates" }, { key: "maintenance", label: "Preventive Maintenance" }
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
const actionLabels = ["View", "Add", "Edit", "Delete"];
const actionIcons = [Eye, Plus, Pencil, Trash2];
const adminOnlyModules = new Set(["reports","petty-cash","new-requests","parts-purchasing","employee-directory","users","roles-permissions","master-data","sites","audit-history","settings","historical-imports","system-health","ask-ptc-data","vehicle-cards"]);
const blank = (module_key: string, role = ""): Permission => {
  const supervisor = new Set(["vehicle-in","vehicle-out","vehicle-in-history","vehicle-out-history","parts-order","orders","parts-receive","receipts","general-stores","employee-maintenance-update","my-profile","help-guide"]);
  const manager = new Set(["manager-dashboard","notifications","my-profile","help-guide"]);
  const projectManager = new Set(["ptc-assets","private-chat","tasks-projects","notifications"]);
  const canView = role === "supervisor" ? supervisor.has(module_key) : role === "manager" ? manager.has(module_key) : role === "project_manager" ? projectManager.has(module_key) || module_key === "breakdowns" : false;
  const canAdd = role === "supervisor" ? ["vehicle-in","parts-order","parts-receive","general-stores","employee-maintenance-update"].includes(module_key) : role === "project_manager" && ["ptc-assets","private-chat","tasks-projects"].includes(module_key);
  const canEdit = role === "supervisor" ? ["vehicle-out","vehicle-in-history","orders","general-stores"].includes(module_key) : role === "project_manager" ? ["ptc-assets","tasks-projects","notifications"].includes(module_key) : role === "manager" && ["notifications","my-profile"].includes(module_key);
  const canDelete = role === "supervisor" ? module_key === "general-stores" : role === "project_manager" && ["private-chat","tasks-projects"].includes(module_key);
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
  const selected = users.find(user => user.user_id === selectedUser);
  const changed = modules.some(module => actions.some(action => Boolean(draft[module.key]?.[action]) !== Boolean(saved[module.key]?.[action])));
  const enabledCount = modules.filter(module => draft[module.key]?.can_view).length;
  const actionCount = modules.reduce((total, module) => total + actions.filter(action => Boolean(draft[module.key]?.[action])).length, 0);

  async function loadUsers() {
    if (!supabase) return;
    setLoading(true); setMessage("");
    const { data, error } = await supabase.from("profiles").select("user_id,username,full_name,role,is_active").neq("role", "admin").order("full_name");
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
    const { data, error } = await supabase.from("user_module_permissions").select("module_key,can_view,can_add,can_edit,can_delete").eq("user_id", userId);
    const role = users.find(user => user.user_id === userId)?.role || "";
    const defaults: Record<string, Permission> = {};
    modules.forEach(module => { defaults[module.key] = blank(module.key, role); });
    if (error) {
      setMessage("Could not load permissions: " + error.message);
      setSaved(defaults); setDraft(defaults);
    } else {
      const rows: Record<string, Permission> = { ...defaults };
      (data || []).forEach((row: Permission) => { rows[row.module_key] = row; });
      setSaved(rows); setDraft(rows);
    }
    setLoading(false);
  }

  useEffect(() => { void loadUsers(); }, []);
  useEffect(() => { if (selectedUser) void loadPermissions(selectedUser); }, [selectedUser, users.length]);

  function change(moduleKey: string, action: typeof actions[number], value: boolean) {
    setDraft(current => ({ ...current, [moduleKey]: { ...(current[moduleKey] || blank(moduleKey, selected?.role || "")), [action]: value } }));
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
      const defaults: Record<string, Permission> = {};
      modules.forEach(module => { defaults[module.key] = blank(module.key, selected?.role || ""); });
      setSaved(defaults); setDraft(defaults);
      setMessage("Custom permissions removed. Role defaults have been restored.");
      onUsersChanged?.();
    }
    setSaving(false);
  }

  return <section className="sitePage rolePermissionsPage">
    <div className="siteIntro rolePermissionsHero">
      <div><span className="eyebrow dark">ACCESS CONTROL CENTRE</span><h1>Roles & Permissions</h1><p>Manage each team member&apos;s workspace access and individual actions from one place.</p></div>
      <button type="button" className="refreshBtn" onClick={() => { void loadUsers(); if (selectedUser) void loadPermissions(selectedUser); }}><RefreshCw size={16}/> Refresh</button>
      <div className="roleHeroGlow" aria-hidden="true"/>
    </div>

    <div className="rolePermissionStats">
      <article className="rolePermissionStat roleStatBlue"><span><Layers3 size={17}/></span><div><small>AVAILABLE MODULES</small><strong>{modules.length}</strong><em>Across all departments</em></div></article>
      <article className="rolePermissionStat roleStatGreen"><span><Eye size={17}/></span><div><small>VISIBLE MODULES</small><strong>{enabledCount}</strong><em>For selected team member</em></div></article>
      <article className="rolePermissionStat roleStatViolet"><span><SlidersHorizontal size={17}/></span><div><small>ACTIVE ACTION RIGHTS</small><strong>{actionCount}</strong><em>View, add, edit and delete</em></div></article>
      <article className="rolePermissionStat roleStatAmber"><span><Activity size={17}/></span><div><small>TEAM ACCOUNTS</small><strong>{users.length}</strong><em>Admin accounts excluded</em></div></article>
    </div>

    <div className="roleMemberCard">
      <div className="roleMemberHeading"><div className="roleMemberIcon"><UserRound size={20}/></div><div><h3>Choose team member</h3><p>Select an account to configure its individual access.</p></div></div>
      <div className="roleMemberControls">
        <label className="roleUserSelect">TEAM MEMBER
          <select value={selectedUser} onChange={event => setSelectedUser(event.target.value)} disabled={loading && !users.length}>
            <option value="">Select a user</option>{users.map(user => <option key={user.user_id} value={user.user_id}>{user.full_name} ({user.username || user.role}){user.is_active ? "" : " — Inactive"}</option>)}
          </select>
        </label>
        {selected && <div className="roleSelectedIdentity"><span className="roleUserAvatar">{selected.full_name.trim().charAt(0).toUpperCase()}</span><div><strong>{selected.full_name}</strong><small>{selected.username || "No username"}</small></div><span className={selected.is_active ? "roleStatusActive" : "roleStatusInactive"}>{selected.is_active ? "Active" : "Inactive"}</span><span className="roleRoleTag">{selected.role.replaceAll("_"," ")}</span></div>}
      </div>
      <div className="roleSecurityNote"><LockKeyhole size={15}/><span>Existing role defaults and assigned-site restrictions remain in force. These settings customise module access; they do not grant Admin privileges.</span></div>
    </div>

    {selectedUser && <div className="roleMatrixCard">
      <div className="roleMatrixHeading"><div><span className="eyebrow dark">PERMISSION CONFIGURATION</span><h3>Module access matrix</h3><p>Enable only the actions this team member needs for each module.</p></div><div className={changed ? "roleUnsavedBadge" : "roleSavedBadge"}>{changed ? "Unsaved changes" : "Up to date"}</div></div>
      <div className="roleLegend">{actionLabels.map((label,index) => { const Icon = actionIcons[index]; return <span key={label} className={"roleLegendItem roleLegend" + label}><Icon size={13}/>{label}</span>; })}</div>
      {loading ? <div className="roleLoading"><span className="spinner"/> Loading permissions…</div> : <div className="roleGroupsGrid">
        {groups.map((group,index) => <section className={"rolePermissionGroup roleGroup" + index} key={group.label}>
          <div className="roleGroupHeading"><span className="roleGroupNumber">{String(index + 1).padStart(2,"0")}</span><div><h4>{group.label}</h4><small>{group.modules.length} modules</small></div></div>
          <div className="roleModuleList">{group.modules.map(module => {
            const locked = adminOnlyModules.has(module.key);
            return <div className="roleModuleRow" key={module.key}>
              <div className="roleModuleName"><strong>{module.label}</strong>{locked && <span className="roleLockedTag"><LockKeyhole size={10}/> Admin only</span>}</div>
              <div className="roleActionChecks">{actions.map((action,actionIndex) => {
                const Icon = actionIcons[actionIndex];
                return <label key={action} className={"roleActionToggle roleToggle" + actionLabels[actionIndex] + (draft[module.key]?.[action] ? " isChecked" : "") + (locked ? " isLocked" : "")} title={locked ? "Restricted to Admin role" : actionLabels[actionIndex]}>
                  <input aria-label={module.label + " " + actionLabels[actionIndex]} type="checkbox" checked={Boolean(draft[module.key]?.[action])} disabled={saving || locked} onChange={event => change(module.key,action,event.target.checked)}/>
                  <Icon size={13}/><span>{actionLabels[actionIndex]}</span>
                </label>;
              })}</div>
            </div>;
          })}</div>
        </section>)}
      </div>}
      {message && <div className={message.includes("saved") || message.includes("restored") ? "siteSuccess rolePermissionMessage" : "siteError rolePermissionMessage"}>{message}</div>}
      <div className="roleMatrixFooter"><div className="roleFooterHint"><ShieldCheck size={16}/><span>Changes apply after the selected user signs out and signs in again.</span></div><div className="roleFooterActions"><button type="button" className="roleResetBtn" disabled={saving || loading || !selectedUser} onClick={() => void reset()}><RotateCcw size={15}/> Reset defaults</button><button type="button" className="roleSaveBtn" disabled={saving || loading || !selectedUser || !changed} onClick={() => void save()}>{saving ? <RefreshCw size={16} className="roleSpin"/> : <Save size={16}/>} {saving ? "Saving…" : "Save permissions"}</button></div></div>
    </div>}
    {!loading && !users.length && <div className="siteEmpty">No non-admin team accounts found.</div>}
  </section>;
}
