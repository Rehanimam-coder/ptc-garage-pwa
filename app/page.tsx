"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/date-format";
import DateInput from "@/components/DateInput";
import ModuleWorkspace from "@/components/ModuleWorkspace";
import GeneralMaintenance from "@/components/GeneralMaintenance";
import MaintenanceHistory from "@/components/MaintenanceHistory";
import ManagerDashboard from "@/components/ManagerDashboard";
import AdminReportCreation from "@/components/AdminReportCreation";
import VehicleCards from "@/components/VehicleCards";
import VehicleRepairWorkflow from "@/components/VehicleRepairWorkflow";
import ReferencePages from "@/components/ReferencePages";
import ProfileAvatar from "@/components/ProfileAvatar";
import ArabicTranslator from "@/components/ArabicTranslator";
import PettyCashTracker from "@/components/PettyCashTracker";
import TyreManagement from "@/components/TyreManagement";
import RolePermissions from "@/components/RolePermissions";
import { Wrench, CarFront, Package, ClipboardList, Users, Building2, LogOut, LockKeyhole, LayoutDashboard, ArrowUpRight, RefreshCw, Boxes, Plus, Pencil, Power, X, MapPin, ChevronDown, Gauge, AlertTriangle, FileBarChart2, Bell, UserRound, Home as HomeIcon, Truck, ShoppingCart, BriefcaseBusiness, MessageCircle, BarChart3, ShieldCheck, Settings, Upload, Activity, BrainCircuit, HelpCircle, Database, ClipboardCheck, CalendarClock, ContactRound, PackageSearch, History, Trash2, Wallet } from "lucide-react";

function formatPartsWaitDuration(startAt: string | null | undefined, receipts: any[], orderedQty: number) {
  if (!startAt) return "Start time unavailable";
  const receivedQty = (receipts || []).reduce((sum, receipt) => sum + Number(receipt.quantity_received || 0), 0);
  const completed = receivedQty + 0.000001 >= Number(orderedQty || 0);
  const latestReceipt = (receipts || []).reduce((latest, receipt) => {
    const time = receipt.received_at ? new Date(receipt.received_at).getTime() : 0;
    return Math.max(latest, time);
  }, 0);
  const endMs = completed && latestReceipt ? latestReceipt : Date.now();
  const hours = Math.max(0, Math.floor((endMs - new Date(startAt).getTime()) / 3600000));
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  const duration = [days ? `${days} day${days === 1 ? "" : "s"}` : "", remainingHours ? `${remainingHours} hour${remainingHours === 1 ? "" : "s"}` : ""] .filter(Boolean).join(" ") || "Less than 1 hour";
  return completed ? duration : `Waiting · ${duration}`;
}

type Profile = { user_id: string; username: string | null; full_name: string; role: string; site_id: string | null; is_active: boolean; avatar_url?: string | null };
type Counts = { inGarage: number; openOrders: number; receivedToday: number; users: number };
type Site = { id: string; name: string; code: string; address: string | null; is_active: boolean; created_at?: string };
type WorkDetail = { name: string; designation: string; work_done: string };
type EmployeeRecord = { id: string; employee_code: string | null; full_name: string; department: string | null; designation: string | null; site_id: string | null; reporting_manager: string | null; phone: string | null; email: string | null; date_joined: string | null; employment_status: "Active" | "Inactive" | "On Leave"; linked_user_id: string | null; notes: string | null; created_at: string; updated_at: string };
type EmployeeForm = { employee_code: string; full_name: string; department: string; designation: string; site_id: string; reporting_manager: string; phone: string; email: string; date_joined: string; employment_status: "Active" | "Inactive" | "On Leave"; linked_user_id: string; notes: string };
const emptyEmployeeForm = (): EmployeeForm => ({ employee_code: "", full_name: "", department: "", designation: "", site_id: "", reporting_manager: "", phone: "", email: "", date_joined: "", employment_status: "Active", linked_user_id: "", notes: "" });
type Vehicle = { id: string; site_id: string; ptc_id: string | null; vehicle_type: string; complaint: string; work_description: string | null; purpose_of_visit: string | null; status: "IN" | "OUT"; in_at: string; out_at: string | null; in_remark: string | null; out_remark: string | null; work_details?: WorkDetail[]; repair_started_at?: string | null; repair_completed_at?: string | null; vehicle_status?: string; vehicle_status_updated_at?: string; open_reason?: string | null; parts_used?: string | null; final_work_description?: string | null; work_completed_by?: string | null; driver_handover_confirmed?: boolean; driver_name?: string | null };

export default function Home() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [themeColor, setThemeColor] = useState("#087a46");
  const [modulePermissions, setModulePermissions] = useState<Record<string, {can_view:boolean;can_add:boolean;can_edit:boolean;can_delete:boolean}>>({});
  const [counts, setCounts] = useState<Counts>({ inGarage: 0, openOrders: 0, receivedToday: 0, users: 0 });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [checking, setChecking] = useState(true);
  const [section, setSection] = useState("overview");
  const [language, setLanguage] = useState<"en" | "ar">("en");
  const languageReady = useRef(false);
  useEffect(() => {
    const saved = window.localStorage.getItem("ptc-garage-language");
    if (saved === "ar" || saved === "en") setLanguage(saved);
    languageReady.current = true;
  }, []);
  useEffect(() => {
    document.documentElement.lang = language === "ar" ? "ar" : "en-GB";
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    if (languageReady.current) window.localStorage.setItem("ptc-garage-language", language);
  }, [language]);
  const tr = (value: string) => {
    if (language !== "ar") return value;
    const words: Record<string,string> = {
      "OVERVIEW":"نظرة عامة","WORKSPACE":"مساحة العمل","VEHICLE MANAGEMENT":"إدارة المركبات","MAINTENANCE":"الصيانة","WORKSHOP & MAINTENANCE":"الورشة والصيانة","PARTS AND SERVICES":"قطع الغيار والخدمات","COLLABORATION":"التعاون","INSIGHTS":"التقارير والتحليلات","ADMINISTRATION":"الإدارة","SUPPORT":"الدعم",
      "Dashboard":"لوحة التحكم","My actions":"إجراءاتي","Home":"الرئيسية","Notifications":"الإشعارات","My profile":"ملفي الشخصي","Vehicle IN":"دخول المركبة","Vehicle OUT":"خروج المركبة","IN History":"سجل الدخول","OUT History":"سجل الخروج","PTC assets":"أصول PTC","Breakdown dashboard":"لوحة الأعطال","Breakdowns and jobs":"الأعطال والأعمال","Preventive maintenance":"الصيانة الوقائية","Maintenance History":"سجل الصيانة","Parts Order":"طلب قطع الغيار","Parts Received":"قطع الغيار المستلمة","Parts Order History":"سجل طلبات القطع","Parts Received History":"سجل استلام القطع","General Stores":"المخازن العامة","Parts and purchasing":"قطع الغيار والمشتريات","Tasks and projects":"المهام والمشاريع","Private chat":"المحادثة الخاصة","Report Creation":"إنشاء التقارير","Centralized reports":"التقارير المركزية","Employee directory":"دليل الموظفين","Users":"المستخدمون","Roles and permissions":"الأدوار والصلاحيات","Master data":"البيانات الرئيسية","Site Management":"إدارة المواقع","Audit history":"سجل التدقيق","Settings":"الإعدادات","Tyre Management":"إدارة الإطارات","Historical imports":"استيراد السجلات السابقة","System health":"حالة النظام","Ask PTC data":"اسأل بيانات PTC","Help and user guide":"المساعدة ودليل المستخدم","Sign out":"تسجيل الخروج","System online":"النظام متصل","Purpose of Visit":"الغرض من الزيارة","Select purpose":"اختر الغرض","Vehicle Breakdown":"عطل في المركبة","Maintenance":"الصيانة","Preventive Maintenance":"الصيانة الوقائية","General Maintenance":"الصيانة العامة","Inspection":"الفحص","Tyre Change / Repair":"تغيير / إصلاح الإطارات","Battery Issue":"مشكلة البطارية","Accident Repair":"إصلاح أضرار الحوادث","Electrical Work":"الأعمال الكهربائية","Washing / Cleaning":"الغسيل / التنظيف","Other":"أخرى"
    };
    return words[value] || value;
  };
  const [sites, setSites] = useState<Site[]>([]);
  const [sitesLoading, setSitesLoading] = useState(false);
  const [siteSaving, setSiteSaving] = useState(false);
  const [siteMessage, setSiteMessage] = useState("");
  const [editingSite, setEditingSite] = useState<Site | null>(null);
  const [siteName, setSiteName] = useState("");
  const [siteCode, setSiteCode] = useState("");
  const [siteAddress, setSiteAddress] = useState("");
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleLoading, setVehicleLoading] = useState(false);
  const [vehicleSaving, setVehicleSaving] = useState(false);
  const [vehicleMessage, setVehicleMessage] = useState("");
  const [vehicleSiteId, setVehicleSiteId] = useState("");
  const [ptcId, setPtcId] = useState("");
  const [vehicleType, setVehicleType] = useState("");
  const [complaint, setComplaint] = useState("");
  const [workDescription, setWorkDescription] = useState("");
  const [visitPurpose, setVisitPurpose] = useState("");
  const [visitPurposeOther, setVisitPurposeOther] = useState("");
  const [inRemark, setInRemark] = useState("");
  const [selectedOutId, setSelectedOutId] = useState("");
  const [outRemark, setOutRemark] = useState("");
  const [workTeam, setWorkTeam] = useState<WorkDetail[]>([{ name: "", designation: "", work_done: "" }]);
  const [vehicleFilter, setVehicleFilter] = useState("IN");
  const [partOrders,setPartOrders]=useState<any[]>([]);
  const [partsLoading,setPartsLoading]=useState(false);
  const [partsSaving,setPartsSaving]=useState(false);
  const [partsMessage,setPartsMessage]=useState("");
  const [orderSiteId,setOrderSiteId]=useState("");
  const [orderVehicleId,setOrderVehicleId]=useState("");
  const [partLines,setPartLines]=useState([{part_name:"",part_number:"",length_mm:"",width_mm:"",quantity:"1",unit:"",priority:"normal",notes:""}]);
  const [partsFilter,setPartsFilter]=useState("all");
  const [storeEdits,setStoreEdits]=useState<Record<string,any>>({});
  const [receiptOrderId,setReceiptOrderId]=useState("");
  const [receiptQty,setReceiptQty]=useState("1");
  const [receiptRemarks,setReceiptRemarks]=useState("");
  const [receiptSaving,setReceiptSaving]=useState(false);
  const [teamUsers,setTeamUsers]=useState<Profile[]>([]);
  const [employees,setEmployees]=useState<EmployeeRecord[]>([]);
  const [employeesLoading,setEmployeesLoading]=useState(false);
  const [employeeSaving,setEmployeeSaving]=useState(false);
  const [deletingEmployeeId,setDeletingEmployeeId]=useState<string|null>(null);
  const [employeeMessage,setEmployeeMessage]=useState("");
  const [editingEmployee,setEditingEmployee]=useState<EmployeeRecord|null>(null);
  const [employeeFormOpen,setEmployeeFormOpen]=useState(false);
  const [employeeForm,setEmployeeForm]=useState<EmployeeForm>(emptyEmployeeForm);
  const [employeeSearch,setEmployeeSearch]=useState("");
  const [employeeStatusFilter,setEmployeeStatusFilter]=useState("all");
  const [employeeSiteFilter,setEmployeeSiteFilter]=useState("all");
  const [usersLoading,setUsersLoading]=useState(false);
  const [userSaving,setUserSaving]=useState(false);
  const [userMessage,setUserMessage]=useState("");
  const [newUserId,setNewUserId]=useState("");
  const [newUserName,setNewUserName]=useState("");
  const [newUserPassword,setNewUserPassword]=useState("");
  const [showNewUserPassword,setShowNewUserPassword]=useState(false);
  const [createdCredentials,setCreatedCredentials]=useState<{userId:string;password:string;fullName:string}|null>(null);
  const [newUserRole,setNewUserRole]=useState<"supervisor"|"manager"|"project_manager"|"custom">("supervisor");
  const [newCustomRole,setNewCustomRole]=useState("");
  const [newUserSiteId,setNewUserSiteId]=useState("");
  const [supervisorSiteSelections,setSupervisorSiteSelections]=useState<Record<string,string>>({});
  const todayISO = new Date().toISOString().slice(0,10);
  const [reportFrom,setReportFrom]=useState(todayISO);
  const [reportTo,setReportTo]=useState(todayISO);
  const [reportCategory,setReportCategory]=useState("all");
  const [reportSiteId,setReportSiteId]=useState("");
  const [reportRows,setReportRows]=useState<Vehicle[]>([]);
  const [reportLoading,setReportLoading]=useState(false);
  const [reportMessage,setReportMessage]=useState("");



  const configured = Boolean(supabase);
  const greeting = useMemo(() => profile?.full_name?.split(" ")[0] || profile?.username || "Team", [profile]);
  const roleDefaultAction = (role: Profile["role"] | undefined, moduleKey: string, action: "can_view" | "can_add" | "can_edit" | "can_delete") => {
    const defaults: Record<string, Record<string, string[]>> = {
      supervisor: {
        can_view: ["vehicle-in","vehicle-out","vehicle-in-history","vehicle-out-history","parts-order","orders","parts-receive","receipts","general-stores","my-profile","help-guide"],
        can_add: ["vehicle-in","parts-order","parts-receive","general-stores"],
        can_edit: ["vehicle-out","vehicle-in-history","orders","general-stores"],
        can_delete: ["general-stores"]
      },
      manager: {
        can_view: ["manager-dashboard","notifications","my-profile","help-guide"],
        can_edit: ["notifications","my-profile"]
      },
      project_manager: {
        can_view: ["breakdowns","ptc-assets","private-chat","tasks-projects","notifications"],
        can_add: ["ptc-assets","private-chat","tasks-projects"],
        can_edit: ["ptc-assets","tasks-projects","notifications"],
        can_delete: ["private-chat","tasks-projects"]
      }
    };
    return Boolean(role && defaults[role]?.[action]?.includes(moduleKey));
  };
  const canModuleAction = (moduleKey: string, action: "can_view" | "can_add" | "can_edit" | "can_delete") =>
    profile?.role === "admin" || (modulePermissions[moduleKey] ? modulePermissions[moduleKey][action] : roleDefaultAction(profile?.role, moduleKey, action));

  async function loadProfile() {
    if (!supabase) { setChecking(false); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setProfile(null); setModulePermissions({}); setChecking(false); return; }
    const { data, error } = await supabase.from("profiles").select("user_id,username,full_name,role,site_id,is_active,avatar_url").eq("user_id", user.id).single();
    if (error || !data || !data.is_active) {
      await supabase.auth.signOut();
      setProfile(null);
      setMessage(error?.message || "This account is inactive. Please contact Admin.");
    } else {
      setProfile(data as Profile);
      if (data.role !== "admin") {
        const { data: permissionRows, error: permissionError } = await supabase.from("user_module_permissions").select("module_key,can_view,can_add,can_edit,can_delete").eq("user_id", user.id);
        if (!permissionError && permissionRows) setModulePermissions(Object.fromEntries(permissionRows.map((row:any) => [row.module_key, row])));
      } else { setModulePermissions({}); }
      await loadCounts(data as Profile);
    }
    setChecking(false);
  }

  async function loadCounts(p: Profile) {
    if (!supabase) return;
    const today = new Date(); today.setHours(0,0,0,0);
    const [vehicles, orders, receipts, users] = await Promise.all([
      supabase.from("vehicle_visits").select("id", { count: "exact", head: true }).eq("status", "IN"),
      supabase.from("parts_orders").select("id", { count: "exact", head: true }).in("status", ["ordered","purchased","partially_received"]),
      supabase.from("parts_receipts").select("id", { count: "exact", head: true }).gte("received_at", today.toISOString()),
      p.role === "admin" ? supabase.from("profiles").select("user_id", { count: "exact", head: true }) : Promise.resolve({count:0})
    ]);
    setCounts({ inGarage: vehicles.count || 0, openOrders: orders.count || 0, receivedToday: receipts.count || 0, users: users.count || 0 });
  }

  async function loadTeamUsers() {
    if (!supabase) return;
    setUsersLoading(true); setUserMessage("");
    const { data, error } = await supabase.from("profiles").select("user_id,username,full_name,role,site_id,is_active,avatar_url").order("full_name");
    if (error) setUserMessage("Could not load users: " + error.message);
    else setTeamUsers((data || []) as Profile[]);
    setUsersLoading(false);
  }

  async function loadEmployeeDirectory() {
    if (!supabase) return;
    setEmployeesLoading(true);
    const { data, error } = await supabase.from("employee_directory").select("*").order("full_name", { ascending: true });
    if (error) setEmployeeMessage("Could not load employee directory: " + error.message);
    else setEmployees((data || []) as EmployeeRecord[]);
    setEmployeesLoading(false);
  }

  function startNewEmployee() {
    setEditingEmployee(null); setEmployeeForm(emptyEmployeeForm()); setEmployeeMessage(""); setEmployeeFormOpen(true);
  }

  function startEditEmployee(employee: EmployeeRecord) {
    setEditingEmployee(employee);
    setEmployeeForm({ employee_code: employee.employee_code || "", full_name: employee.full_name, department: employee.department || "", designation: employee.designation || "", site_id: employee.site_id || "", reporting_manager: employee.reporting_manager || "", phone: employee.phone || "", email: employee.email || "", date_joined: employee.date_joined ? formatDate(employee.date_joined) : "", employment_status: employee.employment_status, linked_user_id: employee.linked_user_id || "", notes: employee.notes || "" });
    setEmployeeMessage(""); setEmployeeFormOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveEmployee(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const code = employeeForm.employee_code.trim();
    const name = employeeForm.full_name.trim();
    if (!name) { setEmployeeMessage("Employee name is required."); return; }
    setEmployeeSaving(true); setEmployeeMessage("");
    const payload = { employee_code: code || null, full_name: name, department: employeeForm.department.trim() || null, designation: employeeForm.designation.trim() || null, site_id: employeeForm.site_id || null, reporting_manager: employeeForm.reporting_manager.trim() || null, phone: employeeForm.phone.trim() || null, email: employeeForm.email.trim() || null, date_joined: employeeForm.date_joined || null, employment_status: employeeForm.employment_status, linked_user_id: employeeForm.linked_user_id || null, notes: employeeForm.notes.trim() || null };
    const result = editingEmployee
      ? await supabase.from("employee_directory").update(payload).eq("id", editingEmployee.id)
      : await supabase.from("employee_directory").insert(payload);
    if (result.error) setEmployeeMessage("Could not save employee: " + result.error.message);
    else {
      setEmployeeMessage(editingEmployee ? "Employee details updated successfully." : "Employee added successfully.");
      setEditingEmployee(null); setEmployeeForm(emptyEmployeeForm()); setEmployeeFormOpen(false);
      await loadEmployeeDirectory();
    }
    setEmployeeSaving(false);
  }

  async function toggleEmployeeStatus(employee: EmployeeRecord) {
    if (!supabase) return;
    const next = employee.employment_status === "Active" ? "Inactive" : "Active";
    if (!window.confirm("Change " + employee.full_name + " status to " + next + "?")) return;
    const { error } = await supabase.from("employee_directory").update({ employment_status: next }).eq("id", employee.id);
    if (error) setEmployeeMessage("Could not update employee status: " + error.message);
    else { setEmployeeMessage(employee.full_name + " is now " + next + "."); await loadEmployeeDirectory(); }
  }

  async function deleteEmployee(employee: EmployeeRecord) {
    if (!supabase || deletingEmployeeId) return;
    const identifier = employee.employee_code ? ` (ID: ${employee.employee_code})` : "";
    const confirmed = window.confirm(`Permanently delete ${employee.full_name}${identifier} from the Employee Directory? This cannot be undone. Any separate login account will not be deleted.`);
    if (!confirmed) return;
    setDeletingEmployeeId(employee.id);
    setEmployeeMessage("");
    const { error } = await supabase.from("employee_directory").delete().eq("id", employee.id);
    if (error) setEmployeeMessage("Could not delete employee: " + error.message);
    else {
      setEmployeeMessage(employee.full_name + " was deleted from the Employee Directory.");
      if (editingEmployee?.id === employee.id) {
        setEditingEmployee(null);
        setEmployeeForm(emptyEmployeeForm());
        setEmployeeFormOpen(false);
      }
      await loadEmployeeDirectory();
    }
    setDeletingEmployeeId(null);
  }

  function exportEmployeeDirectory() {
    const headers = ["Employee ID","Employee Name","Department","Designation","Assigned Site","Reporting Manager","Phone","Email","Date Joined","Status","Login User ID"];
    const rows = filteredEmployees.map(employee => [employee.employee_code, employee.full_name, employee.department || "", employee.designation || "", sites.find(site => site.id === employee.site_id)?.name || "", employee.reporting_manager || "", employee.phone || "", employee.email || "", employee.date_joined ? formatDate(employee.date_joined) : "", employee.employment_status, teamUsers.find(user => user.user_id === employee.linked_user_id)?.username || ""]);
    const csv = [headers, ...rows].map(row => row.map(value => '"' + String(value ?? "").replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a"); link.href = url; link.download = "PTC_Employee_Directory.csv"; link.click(); URL.revokeObjectURL(url);
  }

  async function createTeamUser(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const customRoleKey = newCustomRole.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);
    const roleToCreate = newUserRole === "custom" ? customRoleKey : newUserRole;
    if (newUserRole === "custom" && (!/^[a-z][a-z0-9_]{2,31}$/.test(roleToCreate) || ["admin","supervisor","manager","project_manager"].includes(roleToCreate))) { setUserMessage("Enter a custom role name with at least 3 letters (e.g. Storekeeper, Electrician or Mechanic)."); return; }
    if (roleToCreate === "supervisor" && !newUserSiteId) { setUserMessage("Please assign a site to this Supervisor."); return; }
    setUserSaving(true); setUserMessage(""); setCreatedCredentials(null);
    const credentials = { userId: newUserId.trim().toLowerCase(), password: newUserPassword, fullName: newUserName.trim() };
    const { data, error } = await supabase.functions.invoke("manage-user", { body: {
      action: "create", userId: credentials.userId, fullName: credentials.fullName, password: credentials.password,
      role: roleToCreate, siteId: (roleToCreate === "supervisor" || newUserRole === "custom") && newUserSiteId ? newUserSiteId : null
    }});
    let detail = data?.error || error?.message || "Unknown error";
    if (error && "context" in error && error.context instanceof Response) {
      try { const body = await error.context.clone().json(); if (body?.error) detail = body.error; } catch { /* Keep SDK error. */ }
    }
    if (error || data?.error) setUserMessage("Could not create account: " + detail);
    else {
      setCreatedCredentials(credentials);
      setUserMessage("Account created. Copy and securely share these credentials now; the password will not be shown again after you leave this page.");
      setNewUserId(""); setNewUserName(""); setNewUserPassword(""); setShowNewUserPassword(false); setNewUserRole("supervisor"); setNewCustomRole(""); setNewUserSiteId("");
      await loadTeamUsers(); await loadCounts(profile!);
    }
    setUserSaving(false);
  }

  async function resetTeamUserPassword(user: Profile) {
    if (!supabase || user.role === "admin") return;
    const nextPassword = window.prompt("Set a new temporary password for " + (user.username || user.full_name) + " (minimum 12 characters):");
    if (nextPassword === null) return;
    if (nextPassword.length < 12) { setUserMessage("Password must contain at least 12 characters."); return; }
    const confirmation = window.prompt("Re-enter the new password to confirm:");
    if (confirmation !== nextPassword) { setUserMessage("Password reset cancelled: passwords did not match."); return; }
    setUserMessage("");
    const { data, error } = await supabase.functions.invoke("manage-user", { body: { action: "reset_password", userId: user.user_id, password: nextPassword } });
    if (error || data?.error) setUserMessage("Could not reset password: " + (data?.error || error?.message || "Unknown error"));
    else setUserMessage("Password reset successfully for " + (user.username || user.full_name) + ". Share the new password securely. The employee can sign in with it; use a separate browser/incognito window to test this account while keeping Admin signed in.");
  }

  async function deleteTeamUser(user: Profile) {
    if (!supabase || user.role === "admin" || userSaving) return;
    const label = user.username || user.full_name;
    const confirmation = window.prompt("Permanently delete login account " + label + "? This removes the login ID and password permanently, but keeps employee-directory and operational records. Type DELETE to confirm:");
    if (confirmation !== "DELETE") { setUserMessage("Account deletion cancelled."); return; }
    setUserSaving(true); setUserMessage("");
    const { data, error } = await supabase.functions.invoke("manage-user", { body: { action: "delete", userId: user.user_id } });
    if (error || data?.error) setUserMessage("Could not delete account: " + (data?.error || error?.message || "Unknown error"));
    else {
      setUserMessage("Login account " + label + " was permanently deleted. Employee-directory and operational records were kept.");
      await loadTeamUsers();
      if (profile) await loadCounts(profile);
    }
    setUserSaving(false);
  }

  async function toggleUserActive(user: Profile) {
    if (!supabase || user.role === "admin") return;
    const next = !user.is_active;
    if (!window.confirm((next ? "Activate " : "Deactivate ") + (user.username || user.full_name) + "?")) return;
    setUserMessage("");
    const { data, error } = await supabase.functions.invoke("manage-user", { body: { action: "set_active", userId: user.user_id, isActive: next } });
    if (error || data?.error) setUserMessage("Could not update user: " + (data?.error || error?.message || "Unknown error"));
    else { setUserMessage("User " + (next ? "activated" : "deactivated") + " successfully."); await loadTeamUsers(); }
  }

  async function transferSupervisorSite(user: Profile) {
    if (!supabase || user.role !== "supervisor") return;
    const nextSiteId = supervisorSiteSelections[user.user_id] || "";
    const currentSite = sites.find(site => site.id === user.site_id)?.name || "Unassigned";
    const nextSite = sites.find(site => site.id === nextSiteId)?.name || "";
    if (!nextSiteId) { setUserMessage("Please select a destination site."); return; }
    if (nextSiteId === user.site_id) { setUserMessage("This supervisor is already assigned to " + nextSite + "."); return; }
    if (!window.confirm("Transfer " + (user.username || user.full_name) + " from " + currentSite + " to " + nextSite + "? The login ID/password will remain unchanged and previous site records will stay with the original site.")) return;
    setUserSaving(true); setUserMessage("");
    const { data, error } = await supabase.functions.invoke("manage-user", { body: { action: "transfer_site", userId: user.user_id, siteId: nextSiteId } });
    if (error || data?.error) {
      setUserMessage("Could not transfer supervisor: " + (data?.error || error?.message || "Unknown error"));
    } else {
      setUserMessage((user.username || user.full_name) + (currentSite === nextSite ? " site access synchronized for " + nextSite : " transferred from " + currentSite + " to " + nextSite) + ". Profile and security access are synchronized. The supervisor must sign out and sign in again for the new site access to take effect.");
      setSupervisorSiteSelections(current => ({ ...current, [user.user_id]: nextSiteId }));
      await loadTeamUsers();
    }
    setUserSaving(false);
  }

  async function loadSites() {
    if (!supabase) return;
    setSitesLoading(true); setSiteMessage("");
    const { data, error } = await supabase.from("sites").select("id,name,code,address,is_active,created_at").order("name");
    if (error) setSiteMessage("Could not load sites: " + error.message);
    else setSites((data || []) as Site[]);
    setSitesLoading(false);
  }

  useEffect(() => { void loadProfile(); }, []);
  useEffect(() => {
    if (!profile || !supabase) return;
    let active = true;
    const applyTheme = (value: unknown) => {
      if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) setThemeColor(value);
    };
    const handleThemeUpdate = (event: Event) => applyTheme((event as CustomEvent<string>).detail);
    window.addEventListener("ptc-theme-updated", handleThemeUpdate);
    void supabase.from("app_settings").select("setting_value").eq("setting_key", "primary_color").maybeSingle()
      .then(({ data }) => { if (active) applyTheme(data?.setting_value?.value); });
    return () => { active = false; window.removeEventListener("ptc-theme-updated", handleThemeUpdate); };
  }, [profile?.user_id]);
  useEffect(() => { if (profile?.role === "admin" && section === "sites") void loadSites(); }, [profile, section]);
  useEffect(() => { if (profile && profile.role !== "admin" && modulePermissions[section]?.can_view === false) setSection("overview"); }, [profile, section, modulePermissions]);
  useEffect(() => { if (profile?.role === "admin" && section === "users") { void loadSites(); void loadTeamUsers(); } }, [profile, section]);
  useEffect(() => { if (profile?.role === "admin" && section === "employee-directory") { setEmployeeMessage(""); void loadSites(); void loadTeamUsers(); void loadEmployeeDirectory(); } }, [profile, section]);
  useEffect(() => { if (profile?.role === "admin" && ["ptc-assets","general-stores","tasks-projects","master-data","audit-history","settings","historical-imports","system-health","ask-ptc-data","centralized-reports","general-maintenance","maintenance","maintenance-history","tyre-management"].includes(section)) void loadSites(); }, [profile, section]);
  useEffect(() => { if (profile?.role === "project_manager" && ["ptc-assets","breakdowns"].includes(section)) void loadSites(); }, [profile, section]);
  useEffect(()=>{if(profile&&["parts-order","orders","parts-receive","receipts"].includes(section)){void loadPartsOrders();void loadVehicles();if(profile.role==="admin")void loadSites();}},[profile,section]);
  useEffect(() => {
    if (profile && ["vehicle-in","vehicle-out","vehicle-in-history","vehicle-out-history","breakdowns","maintenance","reports"].includes(section) && profile.role !== "manager") {
      void loadVehicles();
      if (profile.role === "admin" && ["vehicle-in","vehicle-out","vehicle-in-history","vehicle-out-history","breakdowns","reports"].includes(section)) void loadSites();
    }
  }, [profile, section]);

  async function login(e: React.FormEvent) {
    e.preventDefault(); setMessage("");
    if (!supabase) { setMessage("Supabase setup missing. Add the project URL and publishable key to .env.local."); return; }
    const id = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(id)) { setMessage("Enter a valid User ID."); return; }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: id + "@ptc-garage.local", password });
    if (error) setMessage("Login failed. Please check your User ID and password.");
    else await loadProfile();
    setLoading(false);
  }

  async function logout() { if (supabase) await supabase.auth.signOut(); setModulePermissions({}); setProfile(null); setPassword(""); setSection("overview"); }

  function resetSiteForm() { setEditingSite(null); setSiteName(""); setSiteCode(""); setSiteAddress(""); setSiteMessage(""); }
  function startEdit(site: Site) { setEditingSite(site); setSiteName(site.name); setSiteCode(site.code); setSiteAddress(site.address || ""); setSiteMessage(""); window.scrollTo({top:0,behavior:"smooth"}); }

  async function saveSite(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const name = siteName.trim();
    const code = siteCode.trim().toUpperCase().replace(/\\s+/g, "-");
    if (!name || !code) { setSiteMessage("Site name and site code are required."); return; }
    setSiteSaving(true); setSiteMessage("");
    const payload = { name, code, address: siteAddress.trim() || null };
    const result = editingSite
      ? await supabase.from("sites").update(payload).eq("id", editingSite.id)
      : await supabase.from("sites").insert({ ...payload, is_active: true });
    if (result.error) setSiteMessage("Could not save site: " + result.error.message);
    else { setSiteMessage(editingSite ? "Site details updated successfully." : "New site added successfully."); resetSiteForm(); await loadSites(); }
    setSiteSaving(false);
  }

  async function toggleSite(site: Site) {
    if (!supabase) return;
    const action = site.is_active ? "deactivate" : "activate";
    if (!window.confirm("Are you sure you want to " + action + " " + site.name + "? Existing records will be kept.")) return;
    const { error } = await supabase.from("sites").update({ is_active: !site.is_active }).eq("id", site.id);
    if (error) setSiteMessage("Could not update site: " + error.message);
    else { setSiteMessage(site.name + " " + (site.is_active ? "deactivated" : "activated") + "."); await loadSites(); }
  }

  async function loadVehicles() {
    if (!supabase) return;
    setVehicleLoading(true); setVehicleMessage("");
    const { data, error } = await supabase.from("vehicle_visits").select("*").order("in_at", { ascending: false }).limit(5000);
    if (error) setVehicleMessage("Could not load vehicle records: " + error.message);
    else setVehicles((data || []) as Vehicle[]);
    setVehicleLoading(false);
  }

  async function saveVehicleIn(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !profile) return;
    const siteId = profile.role === "admin" ? vehicleSiteId : profile.site_id;
    if (!siteId) { setVehicleMessage("Please select a site. Ask Admin to assign your site if you are a Supervisor."); return; }
    if (!vehicleType.trim() || !complaint.trim()) { setVehicleMessage("Vehicle type and complaint are required."); return; }
    if (!visitPurpose) { setVehicleMessage("Please select the Purpose of Visit."); return; }
    if (visitPurpose === "Other" && !visitPurposeOther.trim()) { setVehicleMessage("Please enter details for Other purpose."); return; }
    setVehicleSaving(true); setVehicleMessage("");
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("vehicle_visits").insert({
      site_id: siteId, ptc_id: ptcId.trim() || null, vehicle_type: vehicleType.trim(),
      complaint: complaint.trim(), work_description: workDescription.trim() || null,
      purpose_of_visit: visitPurpose === "Other" ? "Other: " + visitPurposeOther.trim() : visitPurpose, in_remark: inRemark.trim() || null,
      received_by: user?.id
    });
    if (error) setVehicleMessage("Could not register Vehicle IN: " + error.message);
    else {
      setVehicleMessage("Vehicle IN registered successfully.");
      setPtcId(""); setVehicleType(""); setComplaint(""); setWorkDescription(""); setVisitPurpose(""); setVisitPurposeOther(""); setInRemark("");
      await loadVehicles(); await loadCounts(profile);
    }
    setVehicleSaving(false);
  }

  async function saveVehicleOut(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !profile || !selectedOutId) { setVehicleMessage("Please select a vehicle to release."); return; }
    if (workTeam.some(w => !w.name.trim() || !w.designation.trim() || !w.work_done.trim())) { setVehicleMessage("Please complete name, designation and work done for every staff member, or remove the empty row."); return; }
    setVehicleSaving(true); setVehicleMessage("");
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("vehicle_visits").update({
      status: "OUT", out_at: new Date().toISOString(), released_by: user?.id, out_remark: outRemark.trim() || null, work_details: workTeam.map(w => ({name:w.name.trim(), designation:w.designation.trim(), work_done:w.work_done.trim()}))
    }).eq("id", selectedOutId).eq("status", "IN");
    if (error) setVehicleMessage("Could not register Vehicle OUT: " + error.message);
    else {
      setVehicleMessage("Vehicle OUT confirmed successfully.");
      setSelectedOutId(""); setOutRemark(""); setWorkTeam([{name:"",designation:"",work_done:""}]); await loadVehicles(); await loadCounts(profile);
    }
    setVehicleSaving(false);
  }


  async function loadPartsOrders(){
    if(!supabase)return;setPartsLoading(true);setPartsMessage("");
    const {data,error}=await supabase.from("parts_orders").select("*").order("created_at",{ascending:false}).limit(1000);
    if(error){setPartsMessage("Could not load parts orders: "+error.message);setPartsLoading(false);return;}
    const rows=data||[], siteIds=[...new Set(rows.map((r:any)=>r.site_id))], visitIds=[...new Set(rows.map((r:any)=>r.vehicle_visit_id).filter(Boolean))], ids=rows.map((r:any)=>r.id);
    const [ss,vv,rr]=await Promise.all([
      siteIds.length?supabase.from("sites").select("id,name").in("id",siteIds):Promise.resolve({data:[] as any[]}),
      visitIds.length?supabase.from("vehicle_visits").select("id,ptc_id,vehicle_type").in("id",visitIds):Promise.resolve({data:[] as any[]}),
      ids.length?supabase.from("parts_receipts").select("*").in("order_id",ids).order("received_at"):Promise.resolve({data:[] as any[]})
    ]);
    const sm=new Map((ss.data||[]).map((x:any)=>[x.id,x.name])),vm=new Map((vv.data||[]).map((x:any)=>[x.id,x])),rm=new Map<string,any[]>();
    (rr.data||[]).forEach((r:any)=>rm.set(r.order_id,[...(rm.get(r.order_id)||[]),r]));
    setPartOrders(rows.map((r:any)=>({...r,site_name:sm.get(r.site_id)||"—",vehicle:vm.get(r.vehicle_visit_id)||null,receipts:rm.get(r.id)||[]})));
    setStoreEdits(prev=>{const n={...prev};rows.forEach((r:any)=>{if(!n[r.id])n[r.id]={request_number:r.request_number||"",request_date:r.request_date||"",supplier_company_name:r.supplier_company_name||"",invoice_number:r.invoice_number||"",invoice_date:r.invoice_date||"",invoice_cost:r.invoice_cost==null?"":String(r.invoice_cost),invoice_currency:r.invoice_currency||"AED"};});return n;});
    setPartsLoading(false);
  }
  async function submitPartsOrder(e:React.FormEvent){
    e.preventDefault();if(!supabase||!profile||!canModuleAction("parts-order","can_add"))return;
    const siteId=profile.role==="admin"?orderSiteId:profile.site_id, lines=partLines.filter(x=>x.part_name.trim());
    if(!siteId){setPartsMessage("Select a site / ask Admin to assign your site.");return;}
    if(!lines.length||lines.some(x=>!x.unit.trim()||!Number.isFinite(Number(x.quantity))||Number(x.quantity)<=0)){setPartsMessage("Enter a part name, unit and valid quantity greater than zero for each line.");return;}
    setPartsSaving(true);setPartsMessage("");const {data:{user}}=await supabase.auth.getUser();
    const payload=lines.map(x=>({site_id:siteId,vehicle_visit_id:orderVehicleId||null,created_by:user?.id,part_name:x.part_name.trim(),part_number:x.part_number.trim()||null,length_mm:x.length_mm.trim()?Number(x.length_mm):null,width_mm:x.width_mm.trim()?Number(x.width_mm):null,quantity:Number(x.quantity),unit:x.unit.trim(),priority:x.priority,notes:x.notes.trim()||null,status:"ordered"}));
    const {error}=await supabase.from("parts_orders").insert(payload);
    if(error)setPartsMessage("Could not submit: "+error.message);else{
      let statusNote="";
      if(orderVehicleId){
        const reason="Waiting for parts: "+lines.map(x=>x.part_name.trim()).join(", ");
        const {error:statusError}=await supabase.from("vehicle_visits").update({vehicle_status:"Waiting for Parts",vehicle_status_updated_at:new Date().toISOString(),open_reason:reason}).eq("id",orderVehicleId).eq("status","IN");
        if(statusError)statusNote=" Parts request saved, but vehicle status could not update: "+statusError.message;
      }
      setPartsMessage(lines.length+" part line(s) submitted successfully."+statusNote);setPartLines([{part_name:"",part_number:"",length_mm:"",width_mm:"",quantity:"1",unit:"",priority:"normal",notes:""}]);setOrderVehicleId("");await loadPartsOrders();await loadCounts(profile);
    }
    setPartsSaving(false);
  }
  async function saveStoreRequest(id:string){
    if(!supabase||!profile||profile.role!=="admin"||!canModuleAction("new-requests","can_edit"))return;const x=storeEdits[id];if(!x)return;
    const requestNumber=String(x.request_number||"").trim(),requestDate=String(x.request_date||"");
    if(!requestNumber||!requestDate){setPartsMessage("Enter both Request Number and Request Date before moving this request to Parts & Purchasing.");return;}
    setPartsSaving(true);setPartsMessage("");
    const {error}=await supabase.from("parts_orders").update({request_number:requestNumber,request_date:requestDate}).eq("id",id);
    if(error)setPartsMessage("Could not save request details: "+error.message);else{setPartsMessage("Request registered and moved to Parts & Purchasing successfully.");await loadPartsOrders();}
    setPartsSaving(false);
  }
  async function saveStoreOrder(id:string){
    if(!supabase||!profile||profile.role!=="admin"||!canModuleAction("parts-purchasing","can_edit"))return;const x=storeEdits[id];if(!x)return;const cost=String(x.invoice_cost||"").trim();
    if(!String(x.supplier_company_name||"").trim()||!String(x.invoice_number||"").trim()||!String(x.invoice_date||"").trim()||!cost){setPartsMessage("Enter Supplier Company, Invoice Number, Invoice Date and Total Cost.");return;}
    if(cost&&(!Number.isFinite(Number(cost))||Number(cost)<0)){setPartsMessage("Enter a valid invoice cost.");return;}
    const payload:any={supplier_company_name:x.supplier_company_name.trim()||null,invoice_number:x.invoice_number.trim()||null,invoice_date:x.invoice_date||null,invoice_cost:cost?Number(cost):null,invoice_currency:x.invoice_currency||"AED"};
    setPartsSaving(true);setPartsMessage("");
    const {error}=await supabase.from("parts_orders").update(payload).eq("id",id);
    if(error)setPartsMessage("Could not save: "+error.message);else{setPartsMessage("Supplier and invoice details saved successfully.");await loadPartsOrders();}
    setPartsSaving(false);
  }
  async function savePartsReceipt(e:React.FormEvent, orderIdOverride?:string){
    const targetOrderId=orderIdOverride||receiptOrderId;e.preventDefault();if(!supabase||!profile||!canModuleAction("parts-receive","can_add")||!targetOrderId)return;const q=Number(receiptQty);
    if(!Number.isFinite(q)||q<=0){setPartsMessage("Enter a valid received quantity.");return;}
    const selectedOrder=partOrders.find(o=>o.id===targetOrderId);
    const alreadyReceived=(selectedOrder?.receipts||[]).reduce((sum:number,r:any)=>sum+Number(r.quantity_received||0),0);
    const remaining=Number(selectedOrder?.quantity||0)-alreadyReceived;
    if(q>remaining){setPartsMessage("Received quantity cannot exceed the remaining quantity ("+remaining+" "+(selectedOrder?.unit||"")+").");return;}
    setReceiptSaving(true);setPartsMessage("");const {data:{user}}=await supabase.auth.getUser();
    const {error}=await supabase.from("parts_receipts").insert({order_id:targetOrderId,received_by:user?.id,quantity_received:q,remarks:receiptRemarks.trim()||null});
    if(error)setPartsMessage("Could not record receipt: "+error.message);else{
      // Physical receipt is confirmed by the Supervisor. Repair status changes remain Admin-only.
      setPartsMessage("Parts receipt recorded successfully. Admin can update the repair status when appropriate.");setReceiptOrderId("");setReceiptQty("1");setReceiptRemarks("");await loadPartsOrders();await loadCounts(profile);
    }setReceiptSaving(false);
  }
  async function generateReport(e:React.FormEvent) {
    e.preventDefault();
    if(!supabase || !profile) return;
    if(!reportFrom || !reportTo || reportFrom>reportTo){setReportMessage("Please select a valid date range.");return;}
    setReportLoading(true);setReportMessage("");
    const start=new Date(reportFrom+"T00:00:00");
    const end=new Date(reportTo+"T23:59:59.999");
    let query=supabase.from("vehicle_visits").select("*").gte("in_at",start.toISOString()).lte("in_at",end.toISOString()).order("in_at",{ascending:false}).limit(5000);
    if(profile.role==="admin" && reportSiteId) query=query.eq("site_id",reportSiteId);
    const {data,error}=await query;
    if(error){setReportMessage("Could not create report: "+error.message);setReportRows([]);}
    else {
      const rows=(data||[]) as Vehicle[];
      setReportRows(reportCategory==="all"?rows:rows.filter(v=>visitCategory(v.purpose_of_visit)===reportCategory));
      setReportMessage("Report generated successfully.");
    }
    setReportLoading(false);
  }

  function downloadReport() {
    if(!reportRows.length) return;
    const headers=["PTC ID","Vehicle Type","Purpose","Complaint","Work Description","IN Date/Time","OUT Date/Time","Status","IN Remarks","OUT Remarks","Work Details"];
    const values=reportRows.map(v=>[
      v.ptc_id,v.vehicle_type,v.purpose_of_visit,v.complaint,v.work_description,v.in_at?formatDateTime(v.in_at):"",v.out_at?formatDateTime(v.out_at):"",v.status,
      v.in_remark,v.out_remark,(v.work_details||[]).map(w=>w.name+" ("+w.designation+"): "+w.work_done).join(" | "),v.site_id
    ]);
    const csv=[headers,...values].map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8;"});
    const url=URL.createObjectURL(blob);const link=document.createElement("a");
    link.href=url;link.download="PTC_Garage_Report_"+reportFrom+"_to_"+reportTo+".csv";
    document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
  }

  const managerSections = new Set(["manager-dashboard","notifications","my-profile","help-guide"]);
  const projectManagerSections = new Set(["breakdowns","ptc-assets","private-chat","tasks-projects","notifications"]);
  const supervisorSections = new Set(["vehicle-in","vehicle-out","vehicle-in-history","vehicle-out-history","parts-order","orders","parts-receive","receipts","general-stores","my-profile","help-guide"]);
  const roleDefaultSectionAccess = profile?.role === "project_manager" ? projectManagerSections.has(section) : profile?.role === "manager" ? managerSections.has(section) : profile?.role === "supervisor" ? supervisorSections.has(section) : false;
  const sectionAllowed = !profile || profile.role === "admin" || (modulePermissions[section] ? modulePermissions[section].can_view : roleDefaultSectionAccess);
  useEffect(() => {
    if (profile && !sectionAllowed) setSection(profile.role === "supervisor" ? "vehicle-in" : profile.role === "manager" ? "manager-dashboard" : profile.role === "project_manager" ? "breakdowns" : "overview");
  }, [profile, section, sectionAllowed]);

  if (checking) return <main className="loading"><div className="spinner"/><span>Loading PTC Garage...</span></main>;
  if (profile && !sectionAllowed) return <main className="loading"><div className="spinner"/><span>Redirecting to your permitted workspace...</span></main>;

  if (!profile) return <ArabicTranslator language={language}><main className="loginShell">
    <section className="loginVisual">
      <div className="brand"><img className="ptcLogo" src="/ptc-logo.svg" alt="PTC Since 1969"/><span>PTC <b>GARAGE</b></span></div>
      <div className="visualCopy"><span className="eyebrow">OPERATIONS MANAGEMENT</span><h1>One garage.<br/><em>Complete control.</em></h1><p>Manage vehicle movements, workshop activity and parts operations from one secure workspace.</p></div>
      <div className="visualFooter"><span>PTC GARAGE MANAGEMENT</span><span>SECURE WORKSPACE · 2026</span></div>
    </section>
    <section className="loginPanel"><div className="loginCard">
      <div className="loginLanguage"><button type="button" className="languageToggle" onClick={()=>setLanguage(language==="en"?"ar":"en")} aria-label="Switch language">{language==="en"?"عربي":"EN"}</button></div>
      <div className="mobileBrand"><img className="ptcLogo" src="/ptc-logo.svg" alt="PTC Since 1969"/><span>PTC <b>GARAGE</b></span></div>
      <span className="eyebrow dark">WELCOME BACK</span><h2>Sign in to your portal</h2><p className="muted">Use the User ID and password provided by your Admin.</p>
      <form onSubmit={login}>
        <label htmlFor="userid">USER ID</label><input id="userid" value={username} onChange={e=>setUsername(e.target.value)} placeholder="e.g. ADMIN001" autoCapitalize="none" autoComplete="username" required/>
        <label htmlFor="password">PASSWORD</label><input id="password" type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" autoComplete="current-password" required/>
        {message && <div className="alert">{message}</div>}
        <button className="primaryBtn" disabled={loading || !configured}>{loading ? "Signing in..." : "Sign in securely"} <ArrowUpRight size={18}/></button>
      </form>
      {!configured && <div className="setupHint">Setup required: add Supabase environment variables before running the site.</div>}
      <div className="loginBottom"><LockKeyhole size={14}/> Your account is protected by Supabase Authentication</div>
    </div></section>
  </main></ArabicTranslator>;

  const navGroups = profile.role === "project_manager"
    ? [
      {label:"PROJECT MANAGEMENT",items:[{id:"breakdowns",label:"Breakdown Management Dashboard",icon:LayoutDashboard},{id:"ptc-assets",label:"PTC Assets",icon:Truck},{id:"private-chat",label:"Private Chat",icon:MessageCircle},{id:"tasks-projects",label:"Tasks & Projects",icon:BriefcaseBusiness},{id:"notifications",label:"Notifications",icon:Bell}]}
    ]
    : profile.role === "manager"
    ? [
      {label:"OVERVIEW",items:[{id:"manager-dashboard",label:"Manager Dashboard",icon:LayoutDashboard},{id:"notifications",label:"Notifications",icon:Bell},{id:"my-profile",label:"My profile",icon:UserRound}]},
      {label:"SUPPORT",items:[{id:"help-guide",label:"Help and user guide",icon:HelpCircle}]}
    ]
    : profile.role === "supervisor"
    ? [
      {label:"VEHICLE MANAGEMENT",items:[{id:"vehicle-in",label:"Vehicle IN",icon:CarFront},{id:"vehicle-out",label:"Vehicle OUT",icon:LogOut},{id:"vehicle-in-history",label:"IN History",icon:ClipboardList},{id:"vehicle-out-history",label:"OUT History",icon:Truck}]},
      {label:"PARTS AND SERVICES",items:[{id:"parts-order",label:"New Parts Request",icon:Package},{id:"orders",label:"Parts Order",icon:ClipboardList},{id:"parts-receive",label:"Confirm Parts Received",icon:Boxes},{id:"receipts",label:"Received History",icon:PackageSearch},{id:"general-stores",label:"General Stores",icon:PackageSearch}]},
      {label:"ACCOUNT",items:[{id:"my-profile",label:"My profile",icon:UserRound}]},
      {label:"SUPPORT",items:[{id:"help-guide",label:"User guide",icon:HelpCircle}]}
    ]
    : [
      {label:"OVERVIEW",items:[{id:"manager-dashboard",label:"Manager Dashboard",icon:LayoutDashboard},{id:"my-actions",label:"My actions",icon:ClipboardCheck},{id:"home",label:"Home",icon:HomeIcon},{id:"notifications",label:"Notifications",icon:Bell},{id:"my-profile",label:"My profile",icon:UserRound}]},
      {label:"VEHICLE MANAGEMENT",items:[{id:"vehicle-in",label:"Vehicle IN",icon:CarFront},{id:"vehicle-out",label:"Vehicle OUT",icon:LogOut},{id:"vehicle-in-history",label:"IN History",icon:ClipboardList},{id:"vehicle-out-history",label:"OUT History",icon:Truck},{id:"ptc-assets",label:"PTC assets",icon:Truck}]},
      {label:"WORKSHOP & MAINTENANCE",items:[{id:"breakdowns",label:"Breakdown Management",icon:AlertTriangle},{id:"general-maintenance",label:"Daily Maintenance",icon:Wrench},{id:"maintenance-history",label:"Daily Maintenance History",icon:ClipboardList},{id:"maintenance",label:"Preventive Maintenance",icon:CalendarClock}]},
      {label:"PARTS AND SERVICES",items:[{id:"orders",label:"Parts Order",icon:ClipboardList},{id:"new-requests",label:"New Request",icon:ClipboardList},{id:"receipts",label:"Received History",icon:PackageSearch},{id:"general-stores",label:"General Stores",icon:PackageSearch},{id:"parts-purchasing",label:"Parts and purchasing",icon:ShoppingCart}]},
            {label:"COLLABORATION",items:[{id:"tasks-projects",label:"Tasks and projects",icon:BriefcaseBusiness},{id:"private-chat",label:"Private chat",icon:MessageCircle}]},
      {label:"INSIGHTS",items:[{id:"reports",label:"Report Creation",icon:FileBarChart2}]},
      {label:"FINANCE",items:[{id:"petty-cash",label:"Petty Cash Tracker",icon:Wallet}]},
      ...(profile.role==="admin" ? [{label:"FLEET OPERATIONS",items:[{id:"tyre-management",label:"Tyre Management",icon:Truck}]}] : []),
      ...(profile.role==="admin" ? [
        {label:"ADMINISTRATION",items:[{id:"employee-directory",label:"Employee directory",icon:ContactRound},{id:"users",label:"Users",icon:Users},{id:"roles-permissions",label:"Roles and permissions",icon:ShieldCheck},{id:"master-data",label:"Master data",icon:Database},{id:"sites",label:"Site Management",icon:Building2},{id:"audit-history",label:"Audit history",icon:ClipboardList},{id:"settings",label:"Settings",icon:Settings},{id:"historical-imports",label:"Historical imports",icon:Upload},{id:"system-health",label:"System health",icon:Activity},{id:"ask-ptc-data",label:"Ask PTC data",icon:BrainCircuit},{id:"vehicle-cards",label:"Vehicle Cards",icon:CarFront}]}
      ] : []),
      {label:"SUPPORT",items:[{id:"help-guide",label:"Help and user guide",icon:HelpCircle}]}
    ];
  const knownNavIds = new Set(navGroups.flatMap(group => group.items.map(item => item.id)));
  const grantableNavGroups = [
    {label:"VEHICLE MANAGEMENT",items:[{id:"vehicle-in",label:"Vehicle IN",icon:CarFront},{id:"vehicle-out",label:"Vehicle OUT",icon:LogOut},{id:"vehicle-in-history",label:"IN History",icon:ClipboardList},{id:"vehicle-out-history",label:"OUT History",icon:Truck},{id:"ptc-assets",label:"PTC Assets",icon:Truck}]},
    {label:"WORKSHOP & MAINTENANCE",items:[{id:"breakdowns",label:"Breakdown Management",icon:AlertTriangle},{id:"general-maintenance",label:"Daily Maintenance",icon:Wrench},{id:"maintenance-history",label:"Daily Maintenance History",icon:ClipboardList},{id:"maintenance",label:"Preventive Maintenance",icon:CalendarClock}]},
    {label:"PARTS AND SERVICES",items:[{id:"parts-order",label:"New Parts Request",icon:Package},{id:"orders",label:"Parts Order",icon:ClipboardList},{id:"parts-receive",label:"Parts Received",icon:Boxes},{id:"new-requests",label:"New Request",icon:ClipboardList},{id:"receipts",label:"Received History",icon:PackageSearch},{id:"general-stores",label:"General Stores",icon:PackageSearch},{id:"parts-purchasing",label:"Parts and purchasing",icon:ShoppingCart}]},
    {label:"COLLABORATION",items:[{id:"tasks-projects",label:"Tasks & Projects",icon:BriefcaseBusiness},{id:"private-chat",label:"Private Chat",icon:MessageCircle},{id:"notifications",label:"Notifications",icon:Bell}]},
    {label:"INSIGHTS & FINANCE",items:[{id:"reports",label:"Report Creation",icon:FileBarChart2},{id:"centralized-reports",label:"Centralized Reports",icon:BarChart3},{id:"petty-cash",label:"Petty Cash Tracker",icon:Wallet},{id:"manager-dashboard",label:"Manager Dashboard",icon:LayoutDashboard}]},
    {label:"ADMINISTRATION",items:[{id:"employee-directory",label:"Employee Directory",icon:ContactRound},{id:"users",label:"Users",icon:Users},{id:"roles-permissions",label:"Roles and permissions",icon:ShieldCheck},{id:"master-data",label:"Master data",icon:Database},{id:"sites",label:"Site Management",icon:Building2},{id:"audit-history",label:"Audit history",icon:ClipboardList},{id:"settings",label:"Settings",icon:Settings},{id:"historical-imports",label:"Historical imports",icon:Upload},{id:"system-health",label:"System health",icon:Activity},{id:"ask-ptc-data",label:"Ask PTC data",icon:BrainCircuit},{id:"vehicle-cards",label:"Vehicle Cards",icon:CarFront}]},
    {label:"SUPPORT",items:[{id:"my-profile",label:"My profile",icon:UserRound},{id:"help-guide",label:"Help and user guide",icon:HelpCircle},{id:"home",label:"Home",icon:HomeIcon},{id:"my-actions",label:"My actions",icon:ClipboardCheck}]}
  ];
  const extraGrantedGroups = grantableNavGroups.map(group => ({...group,items:group.items.filter(item => !knownNavIds.has(item.id) && modulePermissions[item.id]?.can_view === true)})).filter(group => group.items.length > 0);
  const visibleNavGroups = [...navGroups,...extraGrantedGroups].map(group => ({...group, items: group.items.filter(item => canModuleAction(item.id, "can_view"))})).filter(group => group.items.length > 0);
  const pageTitle = tr(visibleNavGroups.flatMap(group=>group.items).find(item=>item.id===section)?.label || (section==="overview"?"Dashboard":section));
  const filteredEmployees = employees.filter(employee => {
    const q = employeeSearch.trim().toLowerCase();
    const matchesSearch = !q || [employee.employee_code, employee.full_name, employee.department, employee.designation, employee.reporting_manager].some(value => (value || "").toLowerCase().includes(q));
    const matchesStatus = employeeStatusFilter === "all" || employee.employment_status === employeeStatusFilter;
    const matchesSite = employeeSiteFilter === "all" || employee.site_id === employeeSiteFilter;
    return matchesSearch && matchesStatus && matchesSite;
  });
  const breakdownVehicles=vehicles.filter(v=>visitCategory(v.purpose_of_visit)==="breakdown");
  const stagePartOrders=partOrders.filter(o=>section==="new-requests"?(!o.request_number||!o.request_date):section==="parts-purchasing"?(!!o.request_number&&!!o.request_date):section==="orders"&&profile.role==="supervisor"?["ordered","purchased","partially_received"].includes(o.status):true);
  const filteredPartOrders=stagePartOrders.filter(o=>section==="new-requests"||partsFilter==="all"||o.status===partsFilter);
  const orderStatusFilters=section==="orders"?["all","ordered","purchased","partially_received"]:["all","ordered","purchased","partially_received","received"];
  const selectedReceiptOrder=partOrders.find(o=>o.id===receiptOrderId);
  const selectedReceiptTotal=(selectedReceiptOrder?.receipts||[]).reduce((sum:number,r:any)=>sum+Number(r.quantity_received||0),0);
  const selectedReceiptRemaining=Math.max(0,Number(selectedReceiptOrder?.quantity||0)-selectedReceiptTotal);

  return <ArabicTranslator language={language}><main className="appShell" style={{ "--accent": themeColor } as React.CSSProperties}>
    <aside className="sidebar"><div className="brand sideBrand"><img className="ptcLogo" src="/ptc-logo.svg" alt="PTC Since 1969"/></div>
      <div className="sideLabel">{tr("WORKSPACE")}</div>
      <nav className="sideNav">
        {visibleNavGroups.map(group=><div className="navGroup" key={group.label}>
          <div className="navGroupTitle"><span>{tr(group.label)}</span></div>
          <div className="navGroupItems">
            {group.items.map(item=><button key={item.id} className={section===item.id?"navItem active":"navItem"} onClick={()=>setSection(item.id)}><item.icon size={17}/><span>{tr(item.label)}</span></button>)}
          </div>
        </div>)}
      </nav>
      <div className="sideBottom"><div className="userChip"><ProfileAvatar path={profile.avatar_url} name={profile.full_name||profile.username} size={34} className="avatar"/><div><b>{profile.full_name}</b><small>{profile.role==="admin"?"Administrator":profile.role==="manager"?"Manager":profile.role==="project_manager"?"Project Manager":"Supervisor"}</small></div></div><button className="logoutBtn" onClick={logout}><LogOut size={17}/> {tr("Sign out")}</button></div>
    </aside>
    <section className="mainArea"><header className="topbar"><div><span className="eyebrow dark">PTC MAINTENANCE</span><h2>{pageTitle}</h2></div><div className="topRight"><button type="button" className="languageToggle" onClick={()=>setLanguage(language==="en"?"ar":"en")} aria-label="Switch language">{language==="en"?"عربي":"EN"}</button><button type="button" className="mobileLogoutBtn" onClick={logout}><LogOut size={16}/><span>{tr("Sign out")}</span></button><span className="liveDot"/> <span>{tr("System online")}</span><ProfileAvatar path={profile.avatar_url} name={profile.full_name} size={34} className="topAvatar"/></div></header>
      <div className="content">
        {section==="overview"&&profile.role==="admin" ? <ManagerDashboard profile={profile}/> : ["overview","home","my-actions","my-profile"].includes(section) && <ReferencePages section={section} profile={profile!} sites={sites} onNavigate={setSection} language={language} onLanguageChange={setLanguage} onAvatarChange={(path)=>setProfile(current=>current?{...current,avatar_url:path}:current)}/> }
        {["parts-order","orders","new-requests","parts-purchasing"].includes(section)&&<section className="sitePage partsPage">
          <div className="siteIntro"><div><span className="eyebrow dark">PARTS MANAGEMENT</span><h1>{section==="parts-order"?"New Parts Request":section==="orders"?("Parts Order"):section==="new-requests"?"New Request":"Parts and purchasing"}</h1><p>{section==="parts-order"?"Create a new parts request with multiple part lines.":section==="orders"?("Each part is listed separately. Record every delivery against that part; partial quantities stay open and can be received again on later dates."):section==="new-requests"?"Register the official Request Number and Request Date for new orders received from Supervisors.":"Admin enters supplier and invoice details after Request Number and Date are registered. Supervisors manage physical receiving and site stock."}</p></div><button className="refreshBtn" onClick={loadPartsOrders}><RefreshCw size={16}/> Refresh</button></div>
          {partsMessage&&<div className={partsMessage.toLowerCase().includes("successfully")?"siteSuccess":"siteError"}>{partsMessage}</div>}
          {section==="parts-order"&&profile.role==="supervisor"&&canModuleAction("parts-order","can_add")&&<div className="siteFormCard"><div className="siteFormTitle"><div className="siteIcon"><Package size={20}/></div><div><h3>Create parts request</h3><p>Each part is stored as a separate order under the same vehicle visit.</p></div></div><form className="siteForm" onSubmit={submitPartsOrder}>
            <div className="siteFields">
            <label className="siteAddress">Select vehicle currently in garage<select value={orderVehicleId} onChange={e=>setOrderVehicleId(e.target.value)}><option value="">General parts request (not linked to a vehicle)</option>{vehicles.filter(v=>v.status==="IN"&&v.site_id===profile.site_id).map(v=><option key={v.id} value={v.id}>{(v.ptc_id||"No PTC ID")+" · "+v.vehicle_type+" · "+v.complaint}</option>)}</select></label></div>
            {orderVehicleId&&vehicles.find(v=>v.id===orderVehicleId)&&(()=>{const v=vehicles.find(x=>x.id===orderVehicleId)!;return <div className="selectedVehiclePanel"><div className="selectedVehicleHeader"><b>Vehicle IN details</b><span className="statusActive">Currently IN</span></div><div className="selectedVehicleGrid"><div><small>PTC ID</small><strong>{v.ptc_id||"Not entered"}</strong></div><div><small>Vehicle Type</small><strong>{v.vehicle_type}</strong></div><div><small>Purpose</small><strong>{v.purpose_of_visit||"—"}</strong></div><div><small>Garage IN</small><strong>{formatDateTime(v.in_at)}</strong></div><div className="selectedVehicleWide"><small>Complaint / Problem</small><strong>{v.complaint}</strong></div><div className="selectedVehicleWide"><small>Work Description</small><strong>{v.work_description||"—"}</strong></div><div className="selectedVehicleWide"><small>IN Remarks</small><strong>{v.in_remark||"—"}</strong></div></div></div>;})()}
            <div className="partLinesHeading"><b>Parts list</b><button type="button" className="secondaryBtn" onClick={()=>setPartLines([...partLines,{part_name:"",part_number:"",length_mm:"",width_mm:"",quantity:"1",unit:"",priority:"normal",notes:""}])}><Plus size={15}/> Add part</button></div>
            {partLines.map((x,i)=><div className="partLine" key={i}><div className="partLineTop"><b>Part {i+1}</b>{partLines.length>1&&<button type="button" className="iconAction deactivate" onClick={()=>setPartLines(partLines.filter((_,j)=>j!==i))}><X size={14}/> Remove</button>}</div><div className="siteFields">
              <label>Part name<input required value={x.part_name} onChange={e=>setPartLines(partLines.map((z,j)=>j===i?{...z,part_name:e.target.value}:z))}/></label>
              <label>Part number<input value={x.part_number} onChange={e=>setPartLines(partLines.map((z,j)=>j===i?{...z,part_number:e.target.value}:z))}/></label>
              <label>Length (mm)<input type="number" min="0" step="0.01" placeholder="e.g. 120" value={x.length_mm} onChange={e=>setPartLines(partLines.map((z,j)=>j===i?{...z,length_mm:e.target.value}:z))}/></label>
              <label>Width (mm)<input type="number" min="0" step="0.01" placeholder="e.g. 30" value={x.width_mm} onChange={e=>setPartLines(partLines.map((z,j)=>j===i?{...z,width_mm:e.target.value}:z))}/></label>
              <label>Quantity<input type="number" min="0.01" step="0.01" required value={x.quantity} onChange={e=>setPartLines(partLines.map((z,j)=>j===i?{...z,quantity:e.target.value}:z))}/></label>
              <label>Unit (manual)<input required placeholder="e.g. MM, Mtr, Nos, Pcs" value={x.unit} onChange={e=>setPartLines(partLines.map((z,j)=>j===i?{...z,unit:e.target.value}:z))}/></label>
              <label>Priority<select value={x.priority} onChange={e=>setPartLines(partLines.map((z,j)=>j===i?{...z,priority:e.target.value}:z))}><option value="normal">Normal</option><option value="urgent">Urgent</option><option value="high">High</option></select></label>
              <label>Remarks<input value={x.notes} onChange={e=>setPartLines(partLines.map((z,j)=>j===i?{...z,notes:e.target.value}:z))}/></label></div></div>)}
            <div className="siteFormActions"><button className="primaryBtn siteSave" disabled={partsSaving}>{partsSaving?"Submitting...":"Submit parts request"} <ArrowUpRight size={17}/></button></div></form></div>}
          <div className="siteListHeader"><div><h3>{section==="new-requests"?"Requests waiting for registration":section==="parts-purchasing"?"Registered requests for purchasing":section==="orders"?"Open and partially received requests":"Parts order history"}</h3><p>{filteredPartOrders.length} order line(s) · existing records retained</p></div></div>
          {section!=="new-requests"&&<div className="vehicleFilters">{orderStatusFilters.map(v=><button key={v} className={partsFilter===v?"filterActive":"filterBtn"} onClick={()=>setPartsFilter(v)}>{v==="all"?"All":v==="partially_received"?"Part received":v==="purchased"?"Purchased":v==="received"?"Completed":"Ordered"}</button>)}</div>}
          {partsLoading?<div className="siteEmpty">Loading parts orders...</div>:<div className="recordCardGrid">{filteredPartOrders.map(o=>{const canEditPurchasing=profile.role==="admin"&&canModuleAction("parts-purchasing","can_edit");return <article className="recordCard" key={o.id}>
            <div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{o.site_name+" · "+(o.vehicle?.ptc_id||o.vehicle_ptc_id||"General request")}</span><h3>{o.part_name}</h3><small>{o.part_number||"No part number"}{" · "+(o.vehicle?.vehicle_type||o.vehicle_type||"Not linked to vehicle")}{(o.length_mm||o.width_mm)&&<span style={{display:"block",marginTop:3,color:"#64748b"}}>{o.length_mm?`L ${o.length_mm} mm `:""}{o.width_mm?`W ${o.width_mm} mm`:""}</span>}</small></div><span className="recordStatus">{o.status}</span></div>
            <div className="recordCardFields"><div className="recordCardField"><small>Quantity ordered</small><b>{o.quantity} {o.unit}</b></div><div className="recordCardField"><small>Received quantity</small><b>{o.receipts.reduce((a:number,r:any)=>a+Number(r.quantity_received),0)} / {o.quantity}</b></div><div className="recordCardField"><small>Parts waiting time</small><b>{formatPartsWaitDuration(o.ordered_at||o.created_at,o.receipts,Number(o.quantity))}</b></div><div className="recordCardField"><small>Request number</small><b>{o.request_number||"Pending"}</b></div><div className="recordCardField"><small>Request date</small><b>{o.request_date?formatDate(o.request_date):"Pending"}</b></div><div className="recordCardField"><small>Supplier company</small><b>{o.supplier_company_name||"—"}</b></div><div className="recordCardField"><small>Invoice number</small><b>{o.invoice_number||"—"}</b></div><div className="recordCardField"><small>Total Cost</small><b>{o.invoice_cost==null?"Cost pending":(o.invoice_currency||"AED")+" "+Number(o.invoice_cost).toFixed(2)}</b></div></div>
            {o.notes&&<p className="recordCardNote">{o.notes}</p>}
            {section==="new-requests"&&profile.role==="admin"&&canModuleAction("new-requests","can_edit")&&<div className="storeEditForm recordCardStoreEdit"><div className="storeEditHeading"><div><b>Request registration</b><small>Enter the manually generated request reference</small></div><span>NEW REQUEST</span></div>
              <section className="storeEditSection"><label>Request Number<input type="text" placeholder="Enter request number" value={storeEdits[o.id]?.request_number??""} onChange={e=>setStoreEdits(p=>({...p,[o.id]:{...(p[o.id]||{}),request_number:e.target.value}}))}/></label><label>Request Date<DateInput value={storeEdits[o.id]?.request_date??""} onChange={value=>setStoreEdits(p=>({...p,[o.id]:{...(p[o.id]||{}),request_date:value}}))}/></label></section>
              <button type="button" className="primaryBtn siteSave" disabled={partsSaving} onClick={()=>saveStoreRequest(o.id)}>{partsSaving?"Saving...":"Save Request Number & Date"}</button></div>}
            {section==="parts-purchasing"&&canEditPurchasing&&<div className="storeEditForm recordCardStoreEdit"><div className="storeEditHeading"><div><b>Purchasing information</b><small>{profile.role==="admin"?"Admin enters supplier and invoice details here.":"Invoice details"}</small></div><span>{profile.role==="admin"?"ADMIN ONLY":"PURCHASING"}</span></div>
              
              <section className="storeEditSection"><div className="storeEditSectionTitle"><span>02</span><div><b>Invoice details</b><small>Supplier invoice and total cost</small></div></div>
                <label>Supplier Company Name<input type="text" placeholder="Enter supplier company name" disabled={o.status==="ordered"} value={storeEdits[o.id]?.supplier_company_name??""} onChange={e=>setStoreEdits(p=>({...p,[o.id]:{...(p[o.id]||{}),supplier_company_name:e.target.value}}))}/></label>
                <label>Invoice Number<input type="text" placeholder="Enter invoice number" disabled={o.status==="ordered"} value={storeEdits[o.id]?.invoice_number??""} onChange={e=>setStoreEdits(p=>({...p,[o.id]:{...(p[o.id]||{}),invoice_number:e.target.value}}))}/></label>
                <label>Invoice Date<DateInput disabled={o.status==="ordered"} value={storeEdits[o.id]?.invoice_date??""} onChange={value=>setStoreEdits(p=>({...p,[o.id]:{...(p[o.id]||{}),invoice_date:value}}))}/></label>
                <div className="storeEditCostRow"><label>Total Cost<input type="number" min="0" step="0.01" placeholder="0.00" disabled={o.status==="ordered"} value={storeEdits[o.id]?.invoice_cost??""} onChange={e=>setStoreEdits(p=>({...p,[o.id]:{...(p[o.id]||{}),invoice_cost:e.target.value}}))}/></label>
                <label>Currency<select disabled={o.status==="ordered"} value={storeEdits[o.id]?.invoice_currency||"AED"} onChange={e=>setStoreEdits(p=>({...p,[o.id]:{...(p[o.id]||{}),invoice_currency:e.target.value}}))}><option>AED</option><option>USD</option><option>INR</option><option>EUR</option></select></label></div>
              </section>
              {o.status!=="ordered"&&<button type="button" className="primaryBtn siteSave" disabled={partsSaving} onClick={()=>saveStoreOrder(o.id)}>{partsSaving?"Saving...":"Save invoice details"}</button>}
            </div>}
            {section==="orders"&&profile.role==="supervisor"&&canModuleAction("parts-receive","can_add")&&["purchased","partially_received"].includes(o.status)&&<div className="storeEditForm recordCardStoreEdit"><div className="storeEditHeading"><div><b>Confirm physical receipt</b><small>Record each delivery. Remaining: {Math.max(0,Number(o.quantity)-o.receipts.reduce((sum:number,r:any)=>sum+Number(r.quantity_received||0),0))} {o.unit}</small></div><span>RECEIVING</span></div><form className="siteForm" onSubmit={e=>void savePartsReceipt(e,o.id)}><div className="siteFields"><label>Quantity received<input type="number" min="0.01" step="0.01" value={receiptQty} onChange={e=>setReceiptQty(e.target.value)} required/></label><label>Remarks<input value={receiptRemarks} onChange={e=>setReceiptRemarks(e.target.value)}/></label></div><div className="siteFormActions"><button className="primaryBtn siteSave" disabled={receiptSaving}>{receiptSaving?"Saving...":"Confirm received quantity"}</button></div></form></div>}<details className="recordCardDetails"><summary>View complete details <span>→</span></summary><div className="recordCardFields expanded"><div className="recordCardField"><small>Order ID</small><b>{o.id}</b></div><div className="recordCardField"><small>Remarks</small><b>{o.notes||"—"}</b></div><div className="recordCardField"><small>Created</small><b>{o.created_at?formatDateTime(o.created_at):"—"}</b></div>{o.receipts.map((r:any)=><div className="recordCardField" key={r.id}><small>Receipt · {formatDateTime(r.received_at)}</small><b>{r.quantity_received} {o.unit} · {r.remarks||"No remarks"}</b></div>)}</div></details>
          </article>;})}{filteredPartOrders.length===0&&<div className="siteEmpty">{section==="new-requests"?"No new requests are waiting for registration.":"No parts orders found for this section."}</div>}</div>}
          <div className="siteFootnote"><LockKeyhole size={15}/>{section==="new-requests"?"After Request Number and Date are saved, the order moves automatically to Parts and Purchasing.":section==="parts-purchasing"?"Admin enters invoice details after Request Number and Date are registered. Supervisors handle physical receiving and site stock.":"Record each physical delivery in Parts Order. Partial quantities remain open; fully received orders move to Received History."}</div>
        </section>}
        {(section==="parts-receive"||section==="receipts")&&<section className="sitePage partsPage"><div className="siteIntro"><div><span className="eyebrow dark">PARTS MANAGEMENT</span><h1>{section==="parts-receive"?"Parts Received":"Parts Received History"}</h1><p>{section==="parts-receive"?"Select one part at a time and enter the quantity received today. The same part can be received again on another date.":"Review every part-wise receipt entry with its date and quantity."}</p></div><button className="refreshBtn" onClick={loadPartsOrders}><RefreshCw size={16}/> Refresh</button></div>
          {partsMessage&&<div className={partsMessage.includes("successfully")?"siteSuccess":"siteError"}>{partsMessage}</div>}
          {section==="parts-receive"&&profile.role==="supervisor"&&canModuleAction("parts-receive","can_add")&&<div className="siteFormCard"><div className="siteFormTitle"><div className="siteIcon"><Boxes size={20}/></div><div><h3>Confirm part-wise receipt</h3><p>Select the exact part line. You can record multiple deliveries on different dates until its remaining quantity reaches zero.</p></div></div><form className="siteForm" onSubmit={savePartsReceipt}><div className="siteFields">
            <label className="siteAddress">Parts order<select required value={receiptOrderId} onChange={e=>setReceiptOrderId(e.target.value)}><option value="">Select open order</option>{partOrders.filter(o=>["purchased","partially_received"].includes(o.status)).map(o=><option key={o.id} value={o.id}>{o.site_name+" · "+(o.vehicle?.ptc_id||o.vehicle_ptc_id||"Not Linked")+" · "+o.part_name+" · Ordered "+o.quantity+" "+o.unit+" · Received "+o.receipts.reduce((sum:number,r:any)=>sum+Number(r.quantity_received||0),0)+" · Remaining "+Math.max(0,Number(o.quantity)-o.receipts.reduce((sum:number,r:any)=>sum+Number(r.quantity_received||0),0))}</option>)}</select></label>
            <label>Quantity received (remaining: {selectedReceiptRemaining} {selectedReceiptOrder?.unit||""})<input type="number" min="0.01" max={selectedReceiptRemaining||undefined} step="0.01" value={receiptQty} onChange={e=>setReceiptQty(e.target.value)} disabled={!receiptOrderId||selectedReceiptRemaining<=0}/></label><label>Remarks<input value={receiptRemarks} onChange={e=>setReceiptRemarks(e.target.value)}/></label></div><div className="siteFormActions"><button className="primaryBtn siteSave" disabled={receiptSaving||!receiptOrderId}>{receiptSaving?"Saving...":"Confirm receipt"}</button></div></form></div>}
          {section==="receipts"&&<>
          <div className="siteListHeader"><div><h3>Receiving history</h3><p>{"Only fully received orders appear here."}</p></div><span className="siteCount">{partOrders.filter(o=>o.status==="received").reduce((n,o)=>n+o.receipts.length,0)} Receipts</span></div>
          {partsLoading?<div className="siteEmpty">Loading receipts...</div>:<div className="recordCardGrid">{partOrders.filter(o=>o.status==="received").flatMap(o=>o.receipts.map((r:any)=><article className="recordCard" key={r.id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{o.site_name+" · "+(o.vehicle?.ptc_id||o.vehicle_ptc_id||"General request")}</span><h3>{o.part_name}</h3><small>Received {formatDateTime(r.received_at)}</small></div><span className="recordStatus">{o.status}</span></div><div className="recordCardFields"><div className="recordCardField"><small>Ordered</small><b>{o.quantity} {o.unit}</b></div><div className="recordCardField"><small>Received</small><b>{r.quantity_received} {o.unit}</b></div><div className="recordCardField"><small>Remarks</small><b>{r.remarks||"—"}</b></div></div><details className="recordCardDetails"><summary>View complete details <span>→</span></summary><div className="recordCardFields expanded"><div className="recordCardField"><small>Receipt ID</small><b>{r.id}</b></div><div className="recordCardField"><small>Vehicle</small><b>{o.vehicle?.vehicle_type||o.vehicle_type||"—"}</b></div><div className="recordCardField"><small>Received at</small><b>{formatDateTime(r.received_at)}</b></div></div></details></article>))}{partOrders.every(o=>!o.receipts.length)&&<div className="siteEmpty">No receipt records found.</div>}</div>}
          <div className="siteFootnote"><LockKeyhole size={15}/>{"Assigned Supervisor confirms physical receipt; Admin can review history."}</div>
          </>}
        </section>}

        {section==="breakdowns"&&profile.role==="project_manager"&&<ManagerDashboard profile={profile}/>} 
         {(section==="breakdowns"||section==="maintenance")&&profile.role !== "project_manager"&&<ModuleWorkspace section={section} profile={profile} sites={sites} onNavigate={setSection} permissions={modulePermissions[section]}/>}
        {section==="general-maintenance"&&<GeneralMaintenance profile={profile} sites={sites} onNavigate={setSection} permissions={modulePermissions["general-maintenance"]} vehicleAccess={{can_view:canModuleAction("vehicle-in-history","can_view")||canModuleAction("vehicle-out-history","can_view"),can_add:canModuleAction("vehicle-in","can_add")}}/>}
        {section==="maintenance-history"&&<MaintenanceHistory profile={profile} sites={sites} permissions={modulePermissions["maintenance-history"]}/>}
        {section==="manager-dashboard"&&(profile.role==="manager"||profile.role==="admin")&&<ManagerDashboard profile={profile}/>}
        {section==="reports"&&profile.role==="admin"&&<AdminReportCreation profile={profile}/>}
        {section==="vehicle-cards"&&profile.role==="admin"&&<VehicleCards profile={profile} sites={sites}/>}
        {section==="petty-cash"&&profile.role==="admin"&&<PettyCashTracker profile={profile}/> }
        {section==="tyre-management"&&profile.role==="admin"&&<TyreManagement profile={profile} sites={sites}/> }
        {["vehicle-in","vehicle-out","vehicle-in-history","vehicle-out-history"].includes(section) && <VehicleRepairWorkflow section={section} profile={profile} sites={sites} permissions={modulePermissions[section]} />}

        {section==="employee-directory" && profile.role==="admin" && <section className="sitePage">
          <div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Employee Directory</h1><p>Manage every garage and support employee, whether they have an app login or not.</p></div><div className="siteActions"><button className="refreshBtn" onClick={()=>{setEmployeeMessage("");void loadEmployeeDirectory();void loadTeamUsers();}}><RefreshCw size={16}/> Refresh</button><button className="primaryBtn siteSave" onClick={startNewEmployee}><Plus size={16}/> Add Employee</button></div></div>
          {employeeFormOpen && <div className="siteFormCard">
            <div className="siteFormTitle"><div className="siteIcon"><ContactRound size={20}/></div><div><h3>{editingEmployee?"Edit employee details":"Add a new employee"}</h3><p>Login account is optional. You can create the employee record now and link an account later.</p></div></div>
            <form className="siteForm" onSubmit={saveEmployee}>
              <div className="siteFields">
                <label>Employee ID (Optional)<input value={employeeForm.employee_code} onChange={e=>setEmployeeForm({...employeeForm,employee_code:e.target.value})} placeholder="Leave blank if not assigned" maxLength={40}/></label>
                <label>Employee Name<input value={employeeForm.full_name} onChange={e=>setEmployeeForm({...employeeForm,full_name:e.target.value})} placeholder="Enter full name" required maxLength={120}/></label>
                <label>Department<input value={employeeForm.department} onChange={e=>setEmployeeForm({...employeeForm,department:e.target.value})} placeholder="e.g. Garage / Transport / Stores"/></label>
                <label>Designation<input value={employeeForm.designation} onChange={e=>setEmployeeForm({...employeeForm,designation:e.target.value})} placeholder="e.g. Mechanic / Electrician / Driver"/></label>
                <label>Assigned Site<select value={employeeForm.site_id} onChange={e=>setEmployeeForm({...employeeForm,site_id:e.target.value})}><option value="">Not assigned / Head Office</option>{sites.map(site=><option key={site.id} value={site.id}>{site.name}{site.is_active?"":" (Inactive)"}</option>)}</select></label>
                <label>Reporting Manager<input value={employeeForm.reporting_manager} onChange={e=>setEmployeeForm({...employeeForm,reporting_manager:e.target.value})} placeholder="Manager name"/></label>
                <label>Phone<input type="tel" value={employeeForm.phone} onChange={e=>setEmployeeForm({...employeeForm,phone:e.target.value})} placeholder="Contact number"/></label>
                <label>Email<input type="email" value={employeeForm.email} onChange={e=>setEmployeeForm({...employeeForm,email:e.target.value})} placeholder="name@company.com"/></label>
                <label>Date Joined<DateInput value={employeeForm.date_joined} onChange={value=>setEmployeeForm({...employeeForm,date_joined:value})}/></label>
                <label>Employment Status<select value={employeeForm.employment_status} onChange={e=>setEmployeeForm({...employeeForm,employment_status:e.target.value as EmployeeForm["employment_status"]})}><option>Active</option><option>Inactive</option><option>On Leave</option></select></label>
                <label className="siteAddress">Link Login Account (Optional)<select value={employeeForm.linked_user_id} onChange={e=>setEmployeeForm({...employeeForm,linked_user_id:e.target.value})}><option value="">No login account linked</option>{teamUsers.map(user=><option key={user.user_id} value={user.user_id}>{user.full_name} · {user.username||user.role}</option>)}</select></label>
                <label className="siteAddress">Notes<textarea className="employeeNotes" value={employeeForm.notes} onChange={e=>setEmployeeForm({...employeeForm,notes:e.target.value})} placeholder="Additional employee details (optional)" rows={3}/></label>
              </div>
              {employeeMessage && <div className={employeeMessage.includes("successfully")||employeeMessage.includes(" is now ")? "siteSuccess":"siteError"}>{employeeMessage}</div>}
              <div className="siteFormActions"><button type="button" className="secondaryBtn" onClick={()=>{setEmployeeFormOpen(false);setEditingEmployee(null);setEmployeeForm(emptyEmployeeForm());}}><X size={15}/> Cancel</button><button className="primaryBtn siteSave" disabled={employeeSaving}>{employeeSaving?"Saving...":editingEmployee?"Save Changes":"Save Employee"} <Plus size={16}/></button></div>
            </form>
          </div>}
          <div className="siteFormCard employeeDirectoryTools">
            <div className="employeeDirectoryFilters">
              <label>Search employee<input value={employeeSearch} onChange={e=>setEmployeeSearch(e.target.value)} placeholder="Search ID, name, department, designation..."/></label>
              <label>Status<select value={employeeStatusFilter} onChange={e=>setEmployeeStatusFilter(e.target.value)}><option value="all">All statuses</option><option>Active</option><option>Inactive</option><option>On Leave</option></select></label>
              <label>Assigned Site<select value={employeeSiteFilter} onChange={e=>setEmployeeSiteFilter(e.target.value)}><option value="all">All sites</option>{sites.map(site=><option key={site.id} value={site.id}>{site.name}</option>)}</select></label>
              <button className="secondaryBtn employeeExport" type="button" onClick={exportEmployeeDirectory}><Upload size={15}/> Export CSV</button>
            </div>
          </div>
          <div className="siteListHeader"><div><h3>All employees</h3><p>{employees.filter(employee=>employee.employment_status==="Active").length} active · {employees.length} total employee records</p></div><span className="siteCount">{filteredEmployees.length} Showing</span></div>
          {employeeMessage && !employeeFormOpen && <div className={employeeMessage.includes("successfully")||employeeMessage.includes(" is now ")? "siteSuccess":"siteError"} style={{marginBottom:14}}>{employeeMessage}</div>}
          {employeesLoading?<div className="siteEmpty"><div className="spinner"/> Loading employee directory...</div>:<div className="recordCardGrid">{filteredEmployees.map(employee=><article className="recordCard" key={employee.id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{employee.employee_code||"No Employee ID"}</span><h3>{employee.full_name}</h3><small>{employee.designation||employee.department||"Employee"}</small></div><span className={employee.employment_status==="Active"?"statusActive":"statusInactive"}>{employee.employment_status}</span></div><div className="recordCardFields"><div className="recordCardField"><small>Department</small><b>{employee.department||"—"}</b></div><div className="recordCardField"><small>Designation</small><b>{employee.designation||"—"}</b></div><div className="recordCardField"><small>Assigned site</small><b>{sites.find(site=>site.id===employee.site_id)?.name||"—"}</b></div><div className="recordCardField"><small>Reporting manager</small><b>{employee.reporting_manager||"—"}</b></div><div className="recordCardField"><small>Login account</small><b>{employee.linked_user_id?(teamUsers.find(user=>user.user_id===employee.linked_user_id)?.username||"Linked"):"No login"}</b></div></div><div className="recordCardFoot"><div className="siteActions"><button type="button" className="iconAction" onClick={()=>startEditEmployee(employee)}><Pencil size={14}/> Edit</button><button type="button" className={employee.employment_status==="Active"?"iconAction deactivate":"iconAction activate"} onClick={()=>toggleEmployeeStatus(employee)}><Power size={14}/>{employee.employment_status==="Active"?"Deactivate":"Activate"}</button><button type="button" className="iconAction deactivate" disabled={deletingEmployeeId===employee.id||deletingEmployeeId!==null} onClick={()=>void deleteEmployee(employee)}><Trash2 size={14}/>{deletingEmployeeId===employee.id?"Deleting...":"Delete"}</button></div></div><details className="recordCardDetails"><summary>View complete details <span>→</span></summary><div className="recordCardFields expanded">{Object.entries(employee).filter(([key,v])=>!["id","site_id","linked_user_id","created_at","updated_at"].includes(key)&&v!==null&&v!==undefined&&v!=="").map(([k,v])=><div className="recordCardField" key={k}><small>{k.replace(/_/g," ")}</small><b>{String(v)}</b></div>)}</div></details></article>)}{filteredEmployees.length===0&&<div className="siteEmpty">No employees match your search. Add an employee or change the filters.</div>}</div>}
          <div className="siteFootnote"><LockKeyhole size={15}/> Employee records are separate from login accounts. Creating, editing or deactivating a directory record does not create or disable a sign-in account.</div>
        </section>}
        {section==="users" && profile.role==="admin" && <section className="sitePage">
          <div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>User Management</h1><p>Create standard or custom team roles and control each account’s module access.</p></div><button className="refreshBtn" onClick={loadTeamUsers}><RefreshCw size={16}/> Refresh</button></div>
          <div className="siteFormCard">
            <div className="siteFormTitle"><div className="siteIcon"><Users size={20}/></div><div><h3>Create a team account</h3><p>Create standard accounts or name a custom role such as Storekeeper, Electrician or Mechanic. Configure its View, Add, Edit and Delete rights in Roles & Permissions.</p></div></div>
            <form className="siteForm" onSubmit={createTeamUser}>
              <div className="siteFields">
                <label>User ID<input value={newUserId} onChange={e=>setNewUserId(e.target.value)} placeholder="e.g. SUP001" minLength={3} maxLength={32} pattern="[A-Za-z0-9._-]+" required/></label>
                <label>Full name<input value={newUserName} onChange={e=>setNewUserName(e.target.value)} placeholder="Employee full name" minLength={2} maxLength={100} required/></label>
                <label>Password<div className="passwordInputWrap"><input type={showNewUserPassword?"text":"password"} value={newUserPassword} onChange={e=>setNewUserPassword(e.target.value)} placeholder="At least 12 characters" minLength={12} required autoComplete="new-password"/><button type="button" className="iconAction" onClick={()=>setShowNewUserPassword(v=>!v)}>{showNewUserPassword?"Hide":"Show"}</button></div></label>
                <label>Role<select value={newUserRole} onChange={e=>setNewUserRole(e.target.value as "supervisor"|"manager"|"project_manager"|"custom")}><option value="supervisor">Supervisor</option><option value="manager">Manager (Read only)</option><option value="project_manager">Project Manager</option><option value="custom">Create custom role…</option></select></label>
                {newUserRole==="custom" && <label>Custom role name<input value={newCustomRole} onChange={e=>setNewCustomRole(e.target.value)} placeholder="e.g. Storekeeper, Electrician, Mechanic" minLength={3} maxLength={32} required/></label>}
                {(newUserRole==="supervisor" || newUserRole==="custom") && <label>{newUserRole==="supervisor"?"Assigned site":"Assigned site (optional — blank means all sites)"}<select value={newUserSiteId} onChange={e=>setNewUserSiteId(e.target.value)} required={newUserRole==="supervisor"}><option value="">Select site / all sites</option>{sites.filter(site=>site.is_active).map(site=><option key={site.id} value={site.id}>{site.name}</option>)}</select></label>}
              </div>
              {userMessage && <div className={userMessage.includes("successfully")||userMessage.includes("created")?"siteSuccess":"siteError"}>{userMessage}</div>}
              {createdCredentials && <div className="siteFormCard credentialReveal"><div className="siteFormTitle"><div className="siteIcon"><LockKeyhole size={20}/></div><div><h3>New account credentials — shown once</h3><p>Save these details now. For security, the app will not store or retrieve this password later.</p></div></div><div className="siteFields"><label>User ID<input readOnly value={createdCredentials.userId}/></label><label>Password<input readOnly type="text" value={createdCredentials.password}/></label></div><div className="siteFormActions"><button type="button" className="secondaryBtn" onClick={()=>void navigator.clipboard.writeText("User ID: "+createdCredentials.userId+"\\nPassword: "+createdCredentials.password)}>Copy credentials</button><button type="button" className="secondaryBtn" onClick={()=>setCreatedCredentials(null)}>Hide credentials</button></div></div>}
              <div className="siteFormActions"><button className="primaryBtn siteSave" disabled={userSaving}>{userSaving?"Creating account...":"Create account"} <Plus size={17}/></button></div>
            </form>
          </div>
          <div className="siteListHeader"><div><h3>Team accounts</h3><p>{teamUsers.filter(u=>u.is_active).length} active · {teamUsers.length} total accounts</p></div><span className="siteCount">{teamUsers.length} Users</span></div>
          {usersLoading?<div className="siteEmpty">Loading team accounts...</div>:<div className="recordCardGrid">{teamUsers.map(user=><article className="recordCard" key={user.user_id}><div className="recordCardHead"><div style={{display:"flex",alignItems:"center",gap:12}}><ProfileAvatar path={user.avatar_url} name={user.full_name} size={42}/><div className="recordCardTitle"><span className="recordCardEyebrow">{user.username||"No user ID"}</span><h3>{user.full_name}</h3><small>{user.role==="admin"?"Admin":user.role==="supervisor"?"Supervisor":user.role==="project_manager"?"Project Manager":user.role==="manager"?"Manager (Read only)":user.role.split("_").map(part=>part.charAt(0).toUpperCase()+part.slice(1)).join(" ")}</small></div></div><span className={user.is_active?"statusActive":"statusInactive"}>{user.is_active?"Active":"Inactive"}</span></div><div className="recordCardFields"><div className="recordCardField"><small>Assigned site</small><b>{user.site_id?(sites.find(site=>site.id===user.site_id)?.name||"—"):user.role==="project_manager"?"All sites (project workspace)":user.role==="manager"?"All sites (reports only)":"All sites (permission-controlled)"}</b></div><div className="recordCardField"><small>Access role</small><b>{user.role}</b></div></div>{user.role==="supervisor" && <div className="siteFormCard" style={{marginTop:14,padding:16}}><label>Change supervisor site<select style={{display:"block",width:"100%",marginTop:8}} value={supervisorSiteSelections[user.user_id] ?? user.site_id ?? ""} onChange={e=>setSupervisorSiteSelections(current=>({...current,[user.user_id]:e.target.value}))}><option value="">Select site</option>{sites.filter(site=>site.is_active).map(site=><option key={site.id} value={site.id}>{site.name}{site.id===user.site_id?" (Current)":""}</option>)}</select></label><button type="button" className="secondaryBtn" style={{marginTop:10}} disabled={userSaving || !(supervisorSiteSelections[user.user_id] ?? user.site_id)} onClick={()=>void transferSupervisorSite(user)}><MapPin size={15}/> {userSaving?"Updating...":(supervisorSiteSelections[user.user_id] ?? user.site_id)===user.site_id?"Sync site access":"Transfer site"}</button></div>}<div className="recordCardFoot">{user.role==="admin"?<span className="siteFootnote">Protected administrator account</span>:<><button type="button" className="iconAction" onClick={()=>resetTeamUserPassword(user)}><LockKeyhole size={15}/> Reset password</button><button type="button" className={user.is_active?"iconAction deactivate":"iconAction activate"} onClick={()=>toggleUserActive(user)}><Power size={15}/>{user.is_active?"Deactivate":"Activate"}</button><button type="button" className="iconAction deactivate" disabled={userSaving} onClick={()=>void deleteTeamUser(user)}><Trash2 size={15}/> Delete login</button></>}</div><details className="recordCardDetails"><summary>View complete details <span>→</span></summary><div className="recordCardFields expanded"><div className="recordCardField"><small>Username</small><b>{user.username||"—"}</b></div><div className="recordCardField"><small>Role</small><b>{user.role}</b></div></div></details></article>)}{teamUsers.length===0&&<div className="siteEmpty">No user accounts found.</div>}</div>}
          <div className="siteFootnote"><LockKeyhole size={15}/> New passwords are shown once at account creation. Use Reset password to set a new password; existing passwords cannot be viewed. To test a team account, sign in from a separate browser or Incognito window so your Admin session stays open.</div>
        </section>}
        {section==="roles-permissions" && profile.role==="admin" && <RolePermissions />}
        {section==="sites" && profile.role==="admin" && <section className="sitePage">
          <div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION</span><h1>Manage your garage locations</h1><p>Add new sites, update details and control which locations are active.</p></div><button className="refreshBtn" onClick={loadSites}><RefreshCw size={16}/> Refresh</button></div>
          <div className="siteFormCard">
            <div className="siteFormTitle"><div className="siteIcon"><Building2 size={20}/></div><div><h3>{editingSite?"Edit site":"Add a new site"}</h3><p>{editingSite?"Update the selected location details.":"New sites are active immediately after saving."}</p></div></div>
            <form className="siteForm" onSubmit={saveSite}>
              <div className="siteFields">
                <label>Site name<input value={siteName} onChange={e=>setSiteName(e.target.value)} placeholder="e.g. Jebel Ali" required maxLength={80}/></label>
                <label>Site code<input value={siteCode} onChange={e=>setSiteCode(e.target.value)} placeholder="e.g. JEBEL-ALI" required maxLength={24}/></label>
                <label className="siteAddress">Address / location (optional)<input value={siteAddress} onChange={e=>setSiteAddress(e.target.value)} placeholder="Enter site address or area" maxLength={180}/></label>
              </div>
              {siteMessage && <div className={siteMessage.includes("successfully")||siteMessage.includes("deactivated")||siteMessage.includes("activated")?"siteSuccess":"siteError"}>{siteMessage}</div>}
              <div className="siteFormActions">{editingSite&&<button type="button" className="secondaryBtn" onClick={resetSiteForm}><X size={15}/> Cancel edit</button>}<button className="primaryBtn siteSave" disabled={siteSaving}>{siteSaving?"Saving...":editingSite?"Save changes":"Add site"} <Plus size={17}/></button></div>
            </form>
          </div>
          <div className="siteListHeader"><div><h3>All sites</h3><p>{sites.filter(s=>s.is_active).length} active · {sites.length} total locations</p></div><span className="siteCount">{sites.length} Sites</span></div>
          {sitesLoading?<div className="siteEmpty"><div className="spinner"/> Loading sites...</div>:sites.length===0?<div className="siteEmpty">No sites found. Add your first site using the form above.</div>:<div className="recordCardGrid">{sites.map(site=><article className="recordCard" key={site.id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{site.code}</span><h3>{site.name}</h3><small>{site.address||"No address provided"}</small></div><span className={site.is_active?"statusActive":"statusInactive"}>{site.is_active?"Active":"Inactive"}</span></div><div className="recordCardFoot"><div className="siteActions"><button type="button" className="iconAction" title="Edit site" onClick={()=>startEdit(site)}><Pencil size={15}/> Edit</button><button type="button" className={site.is_active?"iconAction deactivate":"iconAction activate"} title={site.is_active?"Deactivate site":"Activate site"} onClick={()=>toggleSite(site)}><Power size={15}/>{site.is_active?"Deactivate":"Activate"}</button></div></div><details className="recordCardDetails"><summary>View complete details <span>→</span></summary><div className="recordCardFields expanded"><div className="recordCardField"><small>Site code</small><b>{site.code}</b></div><div className="recordCardField"><small>Address</small><b>{site.address||"—"}</b></div><div className="recordCardField"><small>Created</small><b>{site.created_at?formatDateTime(site.created_at):"—"}</b></div></div></details></article>)}</div>}
          <div className="siteFootnote"><LockKeyhole size={15}/> Deactivating a site does not delete its existing vehicle, parts or history records.</div>
        </section>}
        {!["overview","home","my-actions","my-profile","sites","users","employee-directory","vehicle-in","vehicle-out","vehicle-in-history","vehicle-out-history","parts-order","orders","new-requests","parts-purchasing","parts-receive","receipts","breakdowns","maintenance","general-maintenance","maintenance-history","reports","vehicle-cards","petty-cash","roles-permissions"].includes(section) && <ModuleWorkspace section={section} profile={profile} sites={sites} onNavigate={setSection} permissions={modulePermissions[section]}/>}

      </div>
    </section>
  </main></ArabicTranslator>;
}

function formatDuration(start: string, end: string | null) {
  const ms = Math.max(0, (end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime());
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  return days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function visitCategory(purpose:string|null):"breakdown"|"maintenance"|"other" {
  const value=(purpose||"").toLowerCase();
  if(value.includes("breakdown")) return "breakdown";
  if(value.includes("maintenance")||value.includes("preventive")||value.includes("(pm)")) return "maintenance";
  return "other";
}
function VisitTable({rows}:{rows:Vehicle[]}) {
  return <div className="recordCardGrid">{rows.map(v=><article className="recordCard" key={v.id}><div className="recordCardHead"><div className="recordCardTitle"><span className="recordCardEyebrow">{v.ptc_id||"No PTC ID"}</span><h3>{v.vehicle_type}</h3><small>{v.purpose_of_visit||"Garage visit"}</small></div><span className={v.status==="IN"?"statusActive":"statusInactive"}>{v.status}</span></div><div className="recordCardFields"><div className="recordCardField"><small>Problem</small><b>{v.complaint||"—"}</b></div><div className="recordCardField"><small>Work description</small><b>{v.work_description||"—"}</b></div><div className="recordCardField"><small>IN date</small><b>{formatDateTime(v.in_at)}</b></div><div className="recordCardField"><small>OUT date</small><b>{v.out_at?formatDateTime(v.out_at):"—"}</b></div><div className="recordCardField"><small>Duration</small><b>{formatDuration(v.in_at,v.out_at)}</b></div></div><details className="recordCardDetails"><summary>View complete details <span>→</span></summary><div className="recordCardFields expanded"><div className="recordCardField"><small>IN remarks</small><b>{v.in_remark||"—"}</b></div><div className="recordCardField"><small>OUT remarks</small><b>{v.out_remark||"—"}</b></div><div className="recordCardField"><small>Work team</small><b>{v.work_details?.length?v.work_details.map(w=>w.name+" ("+w.designation+"): "+w.work_done).join("; "):"—"}</b></div></div></details></article>)}</div>;
}


function Stat({icon,label,value,hint}:{icon:React.ReactNode;label:string;value:number;hint:string}) { return <div className="statCard"><div className="statTop"><span>{label}</span><i>{icon}</i></div><strong>{value.toLocaleString()}</strong><small>{hint}</small></div>; }
function Quick({icon,title,desc,onClick}:{icon:React.ReactNode;title:string;desc:string;onClick:()=>void}) { return <button className="quickCard" onClick={onClick}><i>{icon}</i><b>{title}</b><span>{desc}</span><ArrowUpRight className="quickArrow" size={18}/></button>; }
