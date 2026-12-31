"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/date-format";
import DateInput from "@/components/DateInput";
import { FileSpreadsheet, FileText, RefreshCw, CalendarDays, CarFront, AlertTriangle, Wrench, Package, DollarSign, MapPin, Clock3, ShieldCheck, ClipboardList, CircleCheck, FolderOpen, PackageSearch, Search, PackageCheck, Building2 } from "lucide-react";

type Profile = { user_id: string; username: string | null; full_name: string; role: string; site_id: string | null };
type Site = { id: string; name: string; code: string; is_active?: boolean };
type ReportData = {
  assets: any[]; vehicles: any[]; openVehicles: any[]; orders: any[]; allOrders: any[]; receipts: any[]; breakdowns: any[];
  maintenance: any[]; schedules: any[]; stores: any[]; tasks: any[]; breakdownStatusHistory: any[]; vehicleStatusHistory: any[]; storeHistory: any[];
};
const localToday = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const fetchAllRows = async (query: any) => {
  const pageSize = 1000;
  const rows: any[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const result = await query.range(offset, offset + pageSize - 1);
    if (result.error) return { data: null, error: result.error };
    const page = result.data || [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return { data: rows, error: null };
};
const emptyData: ReportData = { assets: [], vehicles: [], openVehicles: [], orders: [], allOrders: [], receipts: [], breakdowns: [], maintenance: [], schedules: [], stores: [], tasks: [], breakdownStatusHistory: [], vehicleStatusHistory: [], storeHistory: [] };
const panel: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16, padding: 18, boxShadow: "0 4px 16px rgba(15,23,42,.035)" };
const metricPalette = [
  { bg: "#eff6ff", border: "#bfdbfe", accent: "#2563eb", iconBg: "#dbeafe" },
  { bg: "#fff7ed", border: "#fed7aa", accent: "#ea580c", iconBg: "#ffedd5" },
  { bg: "#f5f3ff", border: "#ddd6fe", accent: "#7c3aed", iconBg: "#ede9fe" },
  { bg: "#ecfeff", border: "#a5f3fc", accent: "#0891b2", iconBg: "#cffafe" },
  { bg: "#ecfdf5", border: "#a7f3d0", accent: "#059669", iconBg: "#d1fae5" },
  { bg: "#fdf2f8", border: "#fbcfe8", accent: "#db2777", iconBg: "#fce7f3" },
  { bg: "#fffbeb", border: "#fde68a", accent: "#d97706", iconBg: "#fef3c7" }
];
const label: React.CSSProperties = { display: "block", color: "#64748b", fontSize: 12, fontWeight: 700, marginBottom: 6 };
const field: React.CSSProperties = { width: "100%", minHeight: 36, border: "1px solid #cbd5e1", borderRadius: 8, padding: "7px 9px", background: "#fff", color: "#0f172a" };
const button: React.CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 40, borderRadius: 10, border: "1px solid #cbd5e1", background: "#fff", color: "#17324d", padding: "9px 14px", fontWeight: 700, cursor: "pointer" };
const money = (value: unknown) => Number(value || 0).toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const costSummary = (rows: any[]) => {
  const totals: Record<string, number> = {};
  rows.forEach(row => { const currency = String(row.invoice_currency || "Unspecified").toUpperCase(); totals[currency] = (totals[currency] || 0) + Number(row.invoice_cost ?? row.total_cost ?? 0); });
  return Object.entries(totals).map(([currency, amount]) => currency + " " + money(amount)).join(" | ") || "—";
};
const text = (value: unknown) => value === null || value === undefined || value === "" ? "—" : String(value);
const durationBetween = (start?: string | null, end?: string | null) => { if (!start) return "—"; const a = new Date(start).getTime(); const b = end ? new Date(end).getTime() : Date.now(); if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return "—"; const total = Math.floor((b - a) / 60000); const days = Math.floor(total / 1440); const hours = Math.floor((total % 1440) / 60); const minutes = total % 60; return [days ? days + "d" : "", hours ? hours + "h" : "", minutes + "m"].filter(Boolean).join(" "); };
const dayKey = (value?: string | null) => value ? new Date(value).toLocaleDateString("en-CA") : "";
const parseImportedDateTime = (value?: string | null): number | null => {
  if (!value) return null;
  const raw = String(value).replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmy) {
    const [, day, month, yearText, hours, minutes, seconds] = dmy;
    const year = Number(yearText.length === 2 ? "20" + yearText : yearText);
    return Date.UTC(year, Number(month) - 1, Number(day), Number(hours || 0), Number(minutes || 0), Number(seconds || 0));
  }
  const parsed = new Date(raw).getTime();
  return Number.isFinite(parsed) ? parsed : null;
};
const formatImportedDateTime = (value?: string | null) => {
  if (!value) return "—";
  const raw = String(value).replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmy) {
    const [, day, month, yearText, hours, minutes, seconds] = dmy;
    const year = yearText.length === 2 ? "20" + yearText : yearText;
    const iso = year + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0");
    return hours !== undefined
      ? formatDateTime(iso + "T" + hours.padStart(2, "0") + ":" + minutes + ":" + (seconds || "00") + "+04:00")
      : formatDate(iso);
  }
  return formatDateTime(raw);
};
const calculateRepairDuration = (startValue?: string | null, endValue?: string | null, fallback?: string | null) => {
  const start = parseImportedDateTime(startValue);
  const end = parseImportedDateTime(endValue);
  if (start !== null && end !== null && end >= start) {
    const total = Math.floor((end - start) / 60000);
    const days = Math.floor(total / 1440);
    const hours = Math.floor((total % 1440) / 60);
    const minutes = total % 60;
    return [days ? days + "d" : "", hours ? hours + "h" : "", minutes ? minutes + "m" : ""].filter(Boolean).join(" ") || "0m";
  }
  return fallback || "—";
};
const calculatePartsWaitingDuration = (orderValue?: string | null, receivedValue?: string | null, fallback?: string | null) => {
  if (!orderValue) return fallback || "—";
  const endValue = receivedValue || new Date().toISOString();
  return calculateRepairDuration(orderValue, endValue, fallback);
};
const siteName = (sites: Site[], id: string) => sites.find(s => s.id === id)?.name || "—";

type BreakdownDonutProps = { title: string; completed: number; pending: number; total: number; subtitle?: string };
function BreakdownDonut({ title, completed, pending, total, subtitle }: BreakdownDonutProps) {
  const completedPercent = total ? Math.round((completed / total) * 100) : 0;
  const split = total ? (completed / total) * 100 : 0;
  const ringStyle: React.CSSProperties = {
    width: 142, height: 142, flex: "0 0 142px", borderRadius: "50%",
    background: total ? `conic-gradient(#16a34a 0% ${split}%, #f59e0b ${split}% 100%)` : "#e2e8f0",
    display: "grid", placeItems: "center"
  };
  return (
    <article className="breakdownDonutCard" style={{ ...panel, padding: 16, minWidth: 0 }}>
      <div style={{ color: "#17324d", fontSize: 13, fontWeight: 800 }}>{title}</div>
      {subtitle && <div style={{ color: "#64748b", fontSize: 11, marginTop: 3 }}>{subtitle}</div>}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18, flexWrap: "wrap", paddingTop: 14 }}>
        <div className="breakdownDonutRing" style={ringStyle} role="img" aria-label={`${title}: ${completed} completed, ${pending} pending, ${total} total`}>
          <div style={{ width: 100, height: 100, borderRadius: "50%", background: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "inset 0 0 0 1px #e2e8f0" }}>
            <strong style={{ color: "#172554", fontSize: 25, lineHeight: 1.1 }}>{total.toLocaleString("en-AE")}</strong>
            <span style={{ color: "#64748b", fontSize: 10, fontWeight: 700 }}>TOTAL</span>
          </div>
        </div>
        <div style={{ display: "grid", gap: 10, minWidth: 118 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: "#16a34a" }} />
            <div><div style={{ color: "#166534", fontSize: 11, fontWeight: 800 }}>Completed</div><strong style={{ color: "#172554", fontSize: 17 }}>{completed.toLocaleString("en-AE")} <small style={{ color: "#64748b", fontSize: 11 }}>({completedPercent}%)</small></strong></div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: "#f59e0b" }} />
            <div><div style={{ color: "#92400e", fontSize: 11, fontWeight: 800 }}>Pending</div><strong style={{ color: "#172554", fontSize: 17 }}>{pending.toLocaleString("en-AE")} <small style={{ color: "#64748b", fontSize: 11 }}>({total ? 100 - completedPercent : 0}%)</small></strong></div>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function ManagerDashboard({ profile, showExports = false }: { profile: Profile; showExports?: boolean }) {
  const [nowMs] = useState(() => Date.now());
  const [from, setFrom] = useState("2020-01-01");
  const [to, setTo] = useState(localToday);
  const [toDateManuallyEdited, setToDateManuallyEdited] = useState(false);
  const [siteId, setSiteId] = useState("all");
  const [reportType, setReportType] = useState<"all" | "breakdown" | "maintenance">("all");
  const [fleetCategory, setFleetCategory] = useState("all");
  const [fleetPtcId, setFleetPtcId] = useState("all");
  const [sites, setSites] = useState<Site[]>([]);
  const [data, setData] = useState<ReportData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [selectedBreakdownCard, setSelectedBreakdownCard] = useState("");
  const [selectedMetricCard, setSelectedMetricCard] = useState("");
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    if (!supabase || !from || !to || from > to) { setError("Please select a valid date range."); return; }
    setLoading(true); setError("");
    const start = new Date(from + "T00:00:00").toISOString();
    const end = new Date(to + "T23:59:59.999").toISOString();
    const applySite = (query: any) => siteId === "all" ? query : query.eq("site_id", siteId);
    const emptyResult = Promise.resolve({data:[],error:null});
    const isProjectManager = profile.role === "project_manager";
    const [siteResult, assetResult, vehicleResult, orderResult, receiptResult, openVehicleResult, breakdownResult, historyResult, scheduleResult, storeResult, breakdownStatusHistoryResult, vehicleStatusHistoryResult, storeHistoryResult, taskResult] = await Promise.all([
      fetchAllRows(supabase.from("sites").select("id,name,code,is_active").order("name")),
      isProjectManager ? emptyResult : fetchAllRows(applySite(supabase.from("ptc_assets").select("id,ptc_id,site_id,asset_name,asset_type,vehicle_category,fleet_category").order("ptc_id"))),
      isProjectManager ? emptyResult : fetchAllRows(applySite(supabase.from("vehicle_visits").select("*").gte("in_at", start).lte("in_at", end).order("in_at", { ascending: false }))),
      isProjectManager ? emptyResult : fetchAllRows(applySite(supabase.from("parts_orders").select("*").order("created_at", { ascending: false }))),
      isProjectManager ? emptyResult : fetchAllRows(supabase.from("parts_receipts").select("*").gte("received_at", start).lte("received_at", end).order("received_at", { ascending: false })),
      isProjectManager ? emptyResult : fetchAllRows(applySite(supabase.from("vehicle_visits").select("*").eq("status", "IN").order("in_at", { ascending: false }))),
      fetchAllRows(supabase.from("breakdown_jobs").select("*").or(`and(reported_date.gte.${from},reported_date.lte.${to}),reported_date.is.null`).order("reported_date", { ascending: false })),
      isProjectManager ? emptyResult : fetchAllRows(supabase.from("maintenance_history").select("*").gte("maintenance_date", from).lte("maintenance_date", to).order("maintenance_date", { ascending: false })),
      isProjectManager ? emptyResult : fetchAllRows(applySite(supabase.from("preventive_maintenance").select("*").order("expected_due_date", { ascending: true }))),
      isProjectManager ? emptyResult : fetchAllRows(applySite(supabase.from("general_store_items").select("*").order("updated_at", { ascending: false }))),
      fetchAllRows(supabase.from("breakdown_status_history").select("*").gte("changed_at", start).lte("changed_at", end).order("changed_at", { ascending: false })),
      isProjectManager ? emptyResult : fetchAllRows(applySite(supabase.from("vehicle_status_history").select("*").gte("changed_at", start).lte("changed_at", end).order("changed_at", { ascending: false }))),
      isProjectManager ? emptyResult : fetchAllRows(applySite(supabase.from("general_store_item_history").select("*").gte("changed_at", start).lte("changed_at", end).order("changed_at", { ascending: false }))),
      isProjectManager ? emptyResult : fetchAllRows(applySite(supabase.from("tasks_projects").select("*").order("due_date", { ascending: true })))
    ]);
    const results = [siteResult, assetResult, vehicleResult, orderResult, receiptResult, openVehicleResult, breakdownResult, historyResult, scheduleResult, storeResult, breakdownStatusHistoryResult, vehicleStatusHistoryResult, storeHistoryResult, taskResult];
    const failed = results.find((r: any) => r.error);
    if (failed) { setError("Some overview data could not be loaded: " + failed.error.message); setLoading(false); return; }
    const allOrders = orderResult.data || [];
    const orderRows = allOrders.filter((o: any) => (o.created_at >= start && o.created_at <= end) || (o.invoice_date >= from && o.invoice_date <= to));
    const orderIds = new Set(allOrders.map((r: any) => r.id));
    const receiptRows = (receiptResult.data || []).filter((r: any) => orderIds.has(r.order_id));
    const availableSites = (siteResult.data || []) as Site[];
    const selectedSite = availableSites.find((site: any) => site.id === siteId);
    const normalizedSite = (value: unknown) => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    // Historical rows may have a text Site value but no site_id. Match either field so old and new saved records appear in the same report.
    const maintenanceRows = (historyResult.data || []).filter((row: any) => siteId === "all" || row.site_id === siteId || (!!selectedSite && [selectedSite.name, selectedSite.code].some((value: any) => normalizedSite(value) === normalizedSite(row.source_site))));
    const breakdownRows = (breakdownResult.data || []).filter((row: any) => siteId === "all" || row.site_id === siteId || (!!selectedSite && [selectedSite.name, selectedSite.code].some((value: any) => normalizedSite(value) === normalizedSite(row.source_site))));
    const breakdownIds = new Set(breakdownRows.map((row:any)=>row.id));
    const breakdownStatusRows = (breakdownStatusHistoryResult.data || []).filter((row:any)=>breakdownIds.has(row.breakdown_job_id));
    setSites(availableSites);
    setData({
      assets: assetResult.data || [], vehicles: vehicleResult.data || [], openVehicles: openVehicleResult.data || [], orders: orderRows, allOrders, receipts: receiptRows,
      breakdowns: breakdownRows, maintenance: maintenanceRows,
      schedules: scheduleResult.data || [], stores: storeResult.data || [],
      breakdownStatusHistory: breakdownStatusRows, vehicleStatusHistory: vehicleStatusHistoryResult.data || [], storeHistory: storeHistoryResult.data || [], tasks: taskResult.data || []
    });
    setUpdatedAt(formatDateTime(new Date().toISOString()));
    setLoading(false);
  }, [from, to, siteId]);

  useEffect(() => { void load(); }, [load]);

  // Keep the same dashboard data current across Admin sessions/devices.
  // Refresh when this page becomes active and when Breakdown Management rows change.
  useEffect(() => {
    const refreshWhenActive = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", refreshWhenActive);
    window.addEventListener("pageshow", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenActive);
    const channel = supabase?.channel("ptc-breakdown-dashboard-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "breakdown_jobs" }, () => {
        if (document.visibilityState === "visible") void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "sites" }, () => {
        if (document.visibilityState === "visible") void load();
      })
      .subscribe();
    return () => {
      window.removeEventListener("focus", refreshWhenActive);
      window.removeEventListener("pageshow", refreshWhenActive);
      document.removeEventListener("visibilitychange", refreshWhenActive);
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [load]);

  // Keep the default To Date current each day while preserving any date the user selects manually.
  useEffect(() => {
    if (toDateManuallyEdited) return;
    const timer = window.setInterval(() => setTo(localToday()), 60_000);
    return () => window.clearInterval(timer);
  }, [toDateManuallyEdited]);

  const breakdownVisits = useMemo(() => data.vehicles.filter(v => String(v.purpose_of_visit || "").toLowerCase().includes("breakdown")), [data.vehicles]);
  const inGarage = data.openVehicles.length;
  const released = data.vehicles.filter(v => v.status === "OUT").length;
  const openOrders = data.orders.filter(o => !["received", "completed", "cancelled", "closed"].includes(String(o.status || "").toLowerCase())).length;
  const totalCost = costSummary(data.orders);
  const totalVehicles = new Set(data.assets.map((r:any) => String(r.ptc_id || "").trim().toUpperCase()).filter(Boolean)).size;
  const uniquePtcIds = new Set([...data.vehicles, ...data.breakdowns, ...data.maintenance].map((r:any) => String(r.ptc_id || "").trim().toUpperCase()).filter(Boolean)).size;
  const normalizedBreakdownStatus = (row: any) => String(row.status || "").trim().toLowerCase();
  const isBreakdownCompleted = (row: any) => !!row.completed_at || /^(completed|complete|done|closed)$/i.test(normalizedBreakdownStatus(row));
  const overallBreakdownCompleted = data.breakdowns.filter(isBreakdownCompleted).length;
  const overallBreakdownPending = data.breakdowns.length - overallBreakdownCompleted;
  const breakdownDonutSites = sites.filter(site => site.is_active !== false && (siteId === "all" || site.id === siteId)).map(site => {
    const rows = data.breakdowns.filter((row: any) => row.site_id === site.id || [site.name, site.code].some(value => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "") === String(row.source_site || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "")));
    const completed = rows.filter(isBreakdownCompleted).length;
    return { name: site.name, total: rows.length, completed, pending: rows.length - completed };
  });
  const breakdownCards = [
    { key: "total", label: "TOTAL RECORDS", icon: ClipboardList, rows: data.breakdowns },
    { key: "breakdowns", label: "ACTIVE BREAKDOWNS", icon: AlertTriangle, rows: data.breakdowns.filter((r:any) => String(r.problem_category || "").toLowerCase().includes("breakdown") && !isBreakdownCompleted(r)) },
    { key: "completed", label: "COMPLETED", icon: CircleCheck, rows: data.breakdowns.filter(isBreakdownCompleted) },
    { key: "open", label: "OPEN CASES", icon: FolderOpen, rows: data.breakdowns.filter((r:any) => !isBreakdownCompleted(r)) },
    { key: "waiting", label: "WAITING FOR PARTS", icon: PackageSearch, rows: data.breakdowns.filter((r:any) => /waiting for parts|waiting/.test(normalizedBreakdownStatus(r))) },
    { key: "work", label: "WORK IN PROGRESS", icon: Wrench, rows: data.breakdowns.filter((r:any) => /work in progress/.test(normalizedBreakdownStatus(r))) },
    { key: "check", label: "CHECK IN PROGRESS", icon: Search, rows: data.breakdowns.filter((r:any) => /check in progress|detecting the issue|under investigation/.test(normalizedBreakdownStatus(r))) },
    { key: "parts", label: "PARTS RECEIVED", icon: PackageCheck, rows: data.breakdowns.filter((r:any) => /parts received/.test(normalizedBreakdownStatus(r))) },
    { key: "service", label: "SENT SERVICE CENTER", icon: Building2, rows: data.breakdowns.filter((r:any) => /service center|outside garage/.test(normalizedBreakdownStatus(r))) }
  ];
  const selectedBreakdown = breakdownCards.find(card => card.key === selectedBreakdownCard);
  const breakdownCardThemes = [
    { bg:"#eff6ff", border:"#bfdbfe", color:"#1d4ed8" }, { bg:"#fff7ed", border:"#fed7aa", color:"#c2410c" },
    { bg:"#ecfdf5", border:"#a7f3d0", color:"#047857" }, { bg:"#fef2f2", border:"#fecaca", color:"#b91c1c" },
    { bg:"#fffbeb", border:"#fde68a", color:"#b45309" }, { bg:"#f5f3ff", border:"#ddd6fe", color:"#6d28d9" },
    { bg:"#ecfeff", border:"#a5f3fc", color:"#0e7490" }, { bg:"#fdf2f8", border:"#fbcfe8", color:"#be185d" },
    { bg:"#f1f5f9", border:"#cbd5e1", color:"#334155" }
  ];
  const breakdownStatusRows = [
    ["Check in Progress", ["check in progress","under investigation","detecting the issue","in progress"]],
    ["Waiting for Parts", ["waiting for parts"]],
    ["Work in Progress", ["work in progress","parts received"]],
    ["Sent to Service Center", ["sent service center","send outside garage","need to send service center"]],
    ["Completed", ["completed","done"]]
  ].map(([statusLabel, statuses]) => ({ Status: statusLabel, Records: data.breakdowns.filter((b:any) => (statuses as string[]).includes(normalizedBreakdownStatus(b))).length }));
  const todayKey = new Date().toISOString().slice(0,10);
  const overdueSchedules = data.schedules.filter(m => m.expected_due_date && String(m.expected_due_date).slice(0,10) < todayKey && !["completed","done","closed"].includes(String(m.status||"").toLowerCase()));
  const pendingAgeRows = data.orders.filter(o => !["received","completed","cancelled","closed"].includes(String(o.status||"").toLowerCase())).map(o => {
    const base = o.request_date || o.created_at;
    const age = base ? Math.max(0, Math.floor((nowMs-new Date(base).getTime())/86400000)) : null;
    return { "Request Number": o.request_number || "—", "PTC ID": o.vehicle_ptc_id || "—", "Site": siteName(sites,o.site_id), "Part": o.part_name || "—", "Status": o.status || "—", "Pending Days": age ?? "—" };
  });
  const sitesSummary = useMemo(() => sites.map(site => {
    const vehicles = data.vehicles.filter(v => v.site_id === site.id);
    const orders = data.orders.filter(o => o.site_id === site.id);
    const breakdowns = data.breakdowns.filter((r:any) => r.site_id === site.id);
    const isClosed = (r:any) => /^(completed|done|closed)$/i.test(String(r.status || "").trim());
    return {
      site: site.name,
      vehicles: vehicles.length,
      breakdowns: breakdowns.length,
      breakdownOpen: breakdowns.filter((r:any) => !isClosed(r)).length,
      breakdownClosed: breakdowns.filter((r:any) => isClosed(r)).length,
      partsOrders: orders.length,
      purchaseCost: costSummary(orders)
    };
  }).filter(s => siteId === "all" || sites.find(x => x.name === s.site)?.id === siteId), [sites, data, siteId]);

  const visitRows = data.vehicles.map(v => {
    const workTeam = Array.isArray(v.work_details) ? v.work_details : [];
    const linkedMaintenance = data.maintenance.filter((m:any) => m.vehicle_visit_id === v.id);
    const linkedWork = linkedMaintenance.map((m:any) => m.work_description || m.work_spare_parts).filter(Boolean);
    const linkedMechanics = linkedMaintenance.map((m:any) => m.mechanic_name).filter(Boolean);
    return {
      "PTC ID": v.ptc_id || "", "Vehicle / Equipment": v.vehicle_type || "", "Site": siteName(sites, v.site_id),
      "Purpose": v.purpose_of_visit || "", "Problem": v.complaint || "",
      "Work Description": [...new Set([v.final_work_description || v.work_description || "", ...linkedWork].filter(Boolean))].join(" | "),
      "Work Details": [...workTeam.map((w: any) => w.work_done), ...linkedWork].filter(Boolean).join(" | "),
      "Mechanic Name": [...new Set([...workTeam.map((w: any) => w.name), ...linkedMechanics].filter(Boolean))].join(", "),
      "IN Date/Time": v.in_at ? formatDateTime(v.in_at) : "", "OUT Date/Time": v.out_at ? formatDateTime(v.out_at) : "",
      "Total Garage Duration": durationBetween(v.in_at, v.out_at),
      "Daily Maintenance Entries": linkedMaintenance.length,
      "Status": v.status || "",
      "IN Remarks": v.in_remark || "", "OUT Remarks": v.out_remark || ""
    };
  });
  const orderRows = data.orders.map(o => ({
    "Request Number": o.request_number || "", "Request Date": o.request_date ? formatDate(o.request_date) : "", "Site": siteName(sites, o.site_id),
    "PTC ID": o.vehicle_ptc_id || "", "Vehicle": o.vehicle_type || "", "Part": o.part_name || "",
    "Part Number": o.part_number || "", "Quantity": o.quantity || "", "Unit": o.unit || "",
    "Status": o.status || "", "Supplier": o.supplier_company_name || "", "Invoice Number": o.invoice_number || "",
    "Invoice Date": o.invoice_date ? formatDate(o.invoice_date) : "", "Currency": o.invoice_currency || "", "Invoice Cost": o.invoice_cost ?? o.total_cost ?? "",
    "Notes": o.notes || ""
  }));
  const receiptRows = data.receipts.map(r => {
    const order = data.allOrders.find(o => o.id === r.order_id);
    return { "Received Date/Time": r.received_at ? formatDateTime(r.received_at) : "", "Request Number": order?.request_number || "", "Site": order ? siteName(sites, order.site_id) : "", "Part": order?.part_name || "", "Quantity Received": r.quantity_received || "", "Remarks": r.remarks || "" };
  });
  // A vehicle visit linked to Breakdown Management is the same incident, so show only the management record in Breakdown Details. Keep unlinked vehicle breakdown visits.
  const linkedBreakdownVisitIds = new Set(data.breakdowns.map((row: any) => row.source_vehicle_visit_id).filter(Boolean));
  const allBreakdownVisits = [...new Map([...data.vehicles, ...data.openVehicles].filter(v => String(v.purpose_of_visit || "").toLowerCase().includes("breakdown") && !linkedBreakdownVisitIds.has(v.id)).map(v => [v.id, v])).values()];
  // Daily Breakdown Summary must use the Breakdown Management register, not vehicle visit / Daily Maintenance rows.
  // Keep the original Daily Breakdown Summary columns; populate them from Breakdown Management records.
  const breakdownsByReportedDate = data.breakdowns.reduce((byDate: Map<string, any[]>, row: any) => {
    const key = String(row.reported_date || row.created_at || "").slice(0, 10);
    if (!key) return byDate;
    const rows = byDate.get(key) || [];
    rows.push(row);
    byDate.set(key, rows);
    return byDate;
  }, new Map<string, any[]>());
  const breakdownDailyRows = Array.from({ length: Math.max(0, Math.round((new Date(to + "T00:00:00").getTime() - new Date(from + "T00:00:00").getTime()) / 86400000) + 1) }, (_, i) => {
    const date = new Date(from + "T00:00:00");
    date.setDate(date.getDate() + i);
    const key = date.toLocaleDateString("en-CA");
    const opened = breakdownsByReportedDate.get(key) || [];
    const isClosed = (row: any) => !!row.completed_at || /^(completed|done|closed)$/i.test(String(row.status || "").trim());
    const closed = opened.filter(isClosed);
    const open = opened.filter((row: any) => !isClosed(row));
    return {
      "Breakdown Date": formatDate(key),
      "Total Breakdowns": opened.length,
      "Closed": closed.length,
      "Open": open.length,
      "Open Breakdown Reasons": open.map((row: any) => [row.ptc_id, row.complaint || row.remarks || row.problem_category || "Reason not recorded"].filter(Boolean).join(": ")).join(" | ") || "—"
    };
  });
  // Repair duration bands are calculated only from records with a usable duration.
  const repairDurationMinutes = (row: any): number | null => {
    if (row.started_at && row.completed_at) {
      const start = new Date(row.started_at).getTime();
      const end = new Date(row.completed_at).getTime();
      if (Number.isFinite(start) && Number.isFinite(end) && end >= start) return (end - start) / 60000;
    }
    const raw = String(row.repair_time || "").trim().toLowerCase();
    if (!raw) return null;
    const day = raw.match(/(\d+(?:\.\d+)?)\s*d(?:ay)?s?/);
    const hour = raw.match(/(\d+(?:\.\d+)?)\s*h(?:our)?s?/);
    const minute = raw.match(/(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?)?s?/);
    if (!day && !hour && !minute) return null;
    return Number(day?.[1] || 0) * 1440 + Number(hour?.[1] || 0) * 60 + Number(minute?.[1] || 0);
  };
  const durationBands = [
    { label: "0–1 hour", min: 0, max: 60 },
    { label: "1–4 hours", min: 60, max: 240 },
    { label: "4–12 hours", min: 240, max: 720 },
    { label: "12–24 hours", min: 720, max: 1440 },
    { label: "Over 24 hours", min: 1440, max: Infinity }
  ];
  const calculableDurations = data.breakdowns.map(repairDurationMinutes).filter((value): value is number => value !== null);
  const repairDurationRows = durationBands.map(band => {
    const records = calculableDurations.filter(value => value >= band.min && value < band.max).length;
    return { "Duration band": band.label, "Records": records, ["Share of " + calculableDurations.length + " calculable records"]: calculableDurations.length ? (records / calculableDurations.length * 100).toFixed(1) + "%" : "0.0%" };
  });
  // Imported/new Breakdown Management rows may store a structured form summary in complaint.
  // Show only the actual Summary value as the problem; keep fault type/category in its own column.
  const breakdownProblemText = (value: unknown) => {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const summary = raw.match(/(?:^|\n)\s*Summary\s*:\s*([\s\S]*?)(?=\n\s*(?:Fault\s*type|Fault\s*category|Category|Priority)\s*:|$)/i);
    return summary ? summary[1].trim() : raw;
  };
  // Breakdown Details combines both operational sources: Breakdown Management register
  // (breakdown_jobs) and vehicle IN/OUT visits marked for a breakdown (vehicle_visits).
  const breakdownManagementDetailRows = data.breakdowns.map((r: any) => ({
    "Record Source": "Breakdown Management",
    "Entry Time": formatImportedDateTime(r.entry_time_text || r.created_at || r.reported_date),
    "PTC ID": r.ptc_id || "—",
    "Vehicle": r.vehicle_type || r.asset_type || "—",
    "Site": r.source_site || siteName(sites, r.site_id),
    "Problem / Open Reason": breakdownProblemText(r.complaint) || breakdownProblemText(r.remarks) || "—",
    "Status": r.status || (r.completed_at ? "Completed" : "Open"),
    "Completed Time": formatImportedDateTime(r.completed_time_text || r.completed_at),
    "Reported Date": r.reported_date ? formatDate(r.reported_date) : r.created_at ? formatDate(r.created_at) : "—",
    "Category": r.problem_category || "—",
    "Priority": r.priority || "—",
    "Assigned To": r.assigned_to || "—",
    "Parts Order Date": formatImportedDateTime(r.parts_order_date_text || r.parts_ordered_at),
    "Parts Receiving Date": formatImportedDateTime(r.parts_received_date_text || r.parts_received_at),
    "Waiting Days for Parts": calculatePartsWaitingDuration(r.parts_order_date_text || r.parts_ordered_at, r.parts_received_date_text || r.parts_received_at, r.waiting_days_for_parts),
    "Repair Duration": calculateRepairDuration(r.entry_time_text || r.started_at || r.created_at, r.completed_time_text || r.completed_at, r.repair_time),
    "Remarks": r.remarks || "—"
  }));
  const breakdownVehicleVisitDetailRows = allBreakdownVisits.map((v: any) => ({
    "Record Source": "Vehicle IN/OUT",
    "Entry Time": v.in_at ? formatDateTime(v.in_at) : "—",
    "PTC ID": v.ptc_id || "—",
    "Vehicle": v.vehicle_type || "—",
    "Site": siteName(sites, v.site_id),
    "Problem / Open Reason": v.complaint || v.in_remark || v.work_description || "—",
    "Status": v.status === "OUT" || v.out_at ? "Closed" : (v.vehicle_status || "Check in Progress"),
    "Completed Time": v.out_at ? formatDateTime(v.out_at) : "—",
    "Reported Date": v.in_at ? formatDate(v.in_at) : "—",
    "Category": v.purpose_of_visit || "Breakdown",
    "Priority": "—",
    "Assigned To": Array.isArray(v.work_details) ? v.work_details.map((w: any) => w.name).filter(Boolean).join(", ") || "—" : "—",
    "Repair Duration": calculateRepairDuration(v.in_at, v.out_at, v.repair_time),
    "Remarks": v.in_remark || v.out_remark || "—"
  }));
  const breakdownDetailRows = [...breakdownManagementDetailRows, ...breakdownVehicleVisitDetailRows];
  const visitById = new Map(data.vehicles.map((v:any) => [v.id, v]));
  const maintenanceGroupsMap = new Map<string, any>();
  data.maintenance.forEach((m:any, index:number) => {
    const visitId = String(m.vehicle_visit_id || "");
    const groupKey = visitId ? "visit:" + visitId : "entry:" + String(m.id || index);
    const visit:any = visitId ? visitById.get(visitId) : null;
    if (!maintenanceGroupsMap.has(groupKey)) maintenanceGroupsMap.set(groupKey, {
      key: groupKey, visitId, visit, records: [], date: m.maintenance_date ? formatDate(m.maintenance_date) : "—",
      ptcId: m.ptc_id || "—", vehicle: m.vehicle_type || m.vehicle_number || "—",
      site: m.source_site || siteName(sites, m.site_id),
      vehicleIn: visit?.in_at ? formatDateTime(visit.in_at) : "Timing not recorded",
      vehicleOut: visit?.out_at ? formatDateTime(visit.out_at) : "Timing not recorded",
      duration: visit?.in_at && visit?.out_at ? durationBetween(visit.in_at, visit.out_at) : "Not recorded"
    });
    maintenanceGroupsMap.get(groupKey).records.push(m);
  });
  const maintenanceVisitGroups = Array.from(maintenanceGroupsMap.values());
  const historyRows = maintenanceVisitGroups.flatMap(group => group.records.map((m:any) => ({
    "Visit Summary": [group.ptcId, group.date, group.site, group.vehicleIn, group.vehicleOut, group.duration, group.records.length + " work(s)"].join(" | "),
    "Date": m.maintenance_date ? formatDate(m.maintenance_date) : "", "Work Type": m.work_type || "Maintenance", "PTC ID": m.ptc_id || "",
    "Vehicle / Equipment": m.vehicle_type || m.vehicle_number || "", "Site": m.source_site || siteName(sites, m.site_id),
    "Vehicle IN": group.records.indexOf(m) === 0 ? group.vehicleIn : "", "Vehicle OUT": group.records.indexOf(m) === 0 ? group.vehicleOut : "",
    "Garage Duration": group.records.indexOf(m) === 0 ? group.duration : "",
    "Work / Spare Parts": m.work_description || m.work_spare_parts || "", "Quantity": m.quantity ?? "", "Unit": m.unit || "", "Mechanic": m.mechanic_name || ""
  })));
  const scheduleRows = data.schedules.map(m => ({ "PTC ID": m.ptc_id || "", "Vehicle": m.vehicle_type || "", "Maintenance Work": m.maintenance_work || "", "Repeat By": m.repeat_by || "", "Interval": m.repeat_interval || "", "Due Date": m.expected_due_date ? formatDate(m.expected_due_date) : "", "Responsible Person": m.responsible_person || "", "Status": m.status || "", "Site": siteName(sites, m.site_id) }));
  const taskRows = data.tasks.map(t => ({ "Task": t.title || "", "Description": t.description || "", "Assigned To": t.assigned_to || "", "Due Date": t.due_date ? formatDate(t.due_date) : "", "Priority": t.priority || "", "Status": t.status || "", "Site": siteName(sites,t.site_id) }));
  const storeRows = data.stores.map(s => ({ "Item Code": s.item_code || "", "Item": s.item_name || "", "Category": s.category || "", "Quantity": s.quantity_on_hand ?? "", "Unit": s.unit || "", "Reorder Level": s.reorder_level ?? "", "Site": siteName(sites, s.site_id), "Last Updated": s.updated_at ? formatDateTime(s.updated_at) : "" }));

  const overduePmRows = overdueSchedules.map(m => ({ "PTC ID": m.ptc_id || "—", "Vehicle": m.vehicle_type || "—", "Maintenance Work": m.maintenance_work || "—", "Due Date": m.expected_due_date ? formatDate(m.expected_due_date) : "—", "Responsible Person": m.responsible_person || "—", "Status": m.status || "—", "Site": siteName(sites,m.site_id) }));

  const exportSheets = [
    ["Daily Maintenance History", historyRows], ["Parts Orders & Purchases", orderRows], ["Parts Receipts", receiptRows],
    ["Daily Breakdown Summary", breakdownDailyRows], ["Repair Duration Bands", repairDurationRows], ["Breakdown Details", breakdownDetailRows], ["Breakdown Status", breakdownStatusRows], ["Pending Parts Ageing", pendingAgeRows],
    ["General Stores", storeRows], ["Tasks & Projects", taskRows], ["General Stores Change History", data.storeHistory], ["Site Summary", sitesSummary]
  ] as [string, any[]][];

  const typedExportSheets = reportType === "all" ? exportSheets : reportType === "breakdown"
    ? exportSheets.filter(([name]) => ["Daily Maintenance History", "Daily Breakdown Summary", "Repair Duration Bands", "Breakdown Details", "Breakdown Status", "Pending Parts Ageing"].includes(name))
        .map(([name, rows]) => [name, name === "Daily Maintenance History" ? rows.filter((row:any) => /breakdown/i.test(String(row["Work Type"] || ""))) : rows] as [string, any[]])
    : exportSheets.filter(([name]) => name === "Daily Maintenance History")
        .map(([name, rows]) => [name, rows.filter((row:any) => /maintenance/i.test(String(row["Work Type"] || "")))] as [string, any[]]);
  const assetByPtcId = new Map(data.assets.map((asset:any) => [String(asset.ptc_id || "").trim().toUpperCase(), asset]));
  const inferFleetCategory = (row:any) => {
    const ptc = String(row?.["PTC ID"] || row?.ptc_id || "").trim().toUpperCase();
    const asset:any = assetByPtcId.get(ptc);
    const explicit = asset?.fleet_category || asset?.asset_type || asset?.vehicle_category;
    if (explicit) return String(explicit).trim();
    const vehicle = String(row?.["Vehicle / Equipment"] || row?.Vehicle || row?.vehicle_type || asset?.asset_name || "").trim();
    const known = ["Truck","Trailer","Roller","Dozer","Shovel","Excavator","Loader","Crane","Pickup","Bus","Car","Grader","Forklift","Generator","Compressor"];
    return known.find(name => new RegExp(name, "i").test(vehicle)) || (vehicle ? vehicle.split(/[ -]/)[0] : "");
  };
  const fleetCategories = Array.from(new Set([
    ...data.assets.map((asset:any) => asset.fleet_category || asset.asset_type || asset.vehicle_category).filter(Boolean),
    ...data.maintenance.map((row:any) => inferFleetCategory(row)),
    ...data.breakdowns.map((row:any) => inferFleetCategory(row)),
    ...data.vehicles.map((row:any) => inferFleetCategory(row))
  ].map((value:any) => String(value).trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b));
  const fleetPtcOptions = Array.from(new Set([
    ...data.assets.map((asset:any) => String(asset.ptc_id || "").trim()).filter(Boolean),
    ...data.maintenance.map((row:any) => String(row.ptc_id || "").trim()).filter(Boolean),
    ...data.breakdowns.map((row:any) => String(row.ptc_id || "").trim()).filter(Boolean),
    ...data.vehicles.map((row:any) => String(row.ptc_id || "").trim()).filter(Boolean)
  ])).filter(ptc => fleetCategory === "all" || inferFleetCategory({ "PTC ID": ptc }) === fleetCategory).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const matchesFleetFilter = (row:any) => {
    const ptc = String(row?.["PTC ID"] || row?.ptc_id || "").trim();
    if (fleetPtcId !== "all" && ptc.toUpperCase() !== fleetPtcId.toUpperCase()) return false;
    if (fleetCategory !== "all" && inferFleetCategory(row).toLowerCase() !== fleetCategory.toLowerCase()) return false;
    return true;
  };
  const filteredExportSheets = typedExportSheets.map(([name, rows]) => [name, rows.filter(matchesFleetFilter)] as [string, any[]]);
  const reportTypeLabel = reportType === "all" ? "All Reports" : reportType === "breakdown" ? "Breakdown Only" : "Maintenance Only";

  function downloadExcel() {
    const wb = XLSX.utils.book_new();
    const summary = [
      ["PTC GARAGE - " + reportTypeLabel.toUpperCase() + " REPORT"], ["Date From", formatDate(from), "Date To", formatDate(to)], ["Site", siteId === "all" ? "All Sites" : siteName(sites, siteId)],
      ["Total Vehicles (distinct Asset Master PTC IDs)", totalVehicles], ["Vehicle IN/OUT movements (included in Daily Maintenance)", data.vehicles.length], ["Unique PTC IDs in activity records", uniquePtcIds], ["Breakdowns (Breakdown Management records)", data.breakdowns.length], ["Breakdown Management Records", data.breakdowns.length], ["Daily Maintenance Work Entries", data.maintenance.length], ["Unique PTC IDs in Daily Maintenance", new Set(data.maintenance.map((r:any) => String(r.ptc_id || "").trim().toUpperCase()).filter(Boolean)).size],
      ["Currently in Garage", inGarage], ["Vehicles Released", released], ["Parts Requests", data.orders.length],
      ["Pending Parts Requests", openOrders], ["Parts Received Entries", data.receipts.length], ["Purchase Cost by Currency", totalCost]
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), "Summary");
    for (const [name, rows] of filteredExportSheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ "No records": "No records in selected period" }]), name.slice(0, 31));
    XLSX.writeFile(wb, "PTC_" + reportType + "_Report_" + from + "_to_" + to + ".xlsx");
  }

  function downloadPdf() {
    const popup = window.open("", "_blank", "width=1200,height=850");
    if (!popup) { setError("Please allow pop-ups to export the PDF report."); return; }
    const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] || c));

    const makeGroupedMaintenance = (rows: any[]) => {
      const groups = new Map<string, any[]>();
      rows.forEach((row:any, index:number) => {
        const key = String(row["Visit Summary"] || "Unlinked entry " + (index + 1));
        const items = groups.get(key) || [];
        items.push(row);
        groups.set(key, items);
      });
      return "<section class='report-section'><h2>Daily Maintenance History</h2>" + Array.from(groups.entries()).map(([summary, items]) => {
        const columns = ["Work Type", "Work / Spare Parts", "Quantity", "Unit", "Mechanic"];
        return "<div style='margin:0 0 9px;break-inside:avoid'><div style='display:flex;justify-content:space-between;gap:8px;padding:6px 8px;background:#eff6ff;border:0.5pt solid #bfdbfe;font-size:7.5pt'><strong>" + esc(summary) + "</strong><strong>" + items.length + " work(s) · 1 visit</strong></div><table><thead><tr>" + columns.map(c => "<th>" + esc(c) + "</th>").join("") + "</tr></thead><tbody>" + items.map(row => "<tr>" + columns.map(c => "<td>" + esc(row[c]) + "</td>").join("") + "</tr>").join("") + "</tbody></table></div>";
      }).join("") + "</section>";
    };    const makeTable = (title: string, rows: any[]) => {
      if (title === "Daily Maintenance History" && rows.length) return makeGroupedMaintenance(rows);
      const columns = rows.length ? Object.keys(rows[0]) : ["Information"];
      const weight = (column: string) => {
        const key = column.toLowerCase();
        if (/remark|problem|complaint|description|work performed|details|purpose/.test(key)) return 2.5;
        if (/ptc id|site|status|date|time|priority|unit|qty|quantity/.test(key)) return 1;
        return 1.35;
      };
      const totalWeight = columns.reduce((sum, column) => sum + weight(column), 0);
      const colgroup = "<colgroup>" + columns.map(column => "<col style='width:" + (weight(column) / totalWeight * 100).toFixed(3) + "%'>").join("") + "</colgroup>";
      return "<section class='report-section'><h2>" + esc(title) + "</h2><table>" + colgroup + "<thead><tr>" + columns.map(c => "<th>" + esc(c) + "</th>").join("") + "</tr></thead><tbody>" +
        (rows.length ? rows.map(row => "<tr>" + columns.map(c => "<td>" + esc(row[c]) + "</td>").join("") + "</tr>").join("") : "<tr><td colspan='" + columns.length + "'>No records in selected period</td></tr>") + "</tbody></table></section>";
    };
    const html = "<!doctype html><html><head><meta charset='utf-8'><title>PTC " + esc(reportTypeLabel) + " Report</title><style>" +
      "@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font:9pt Arial,sans-serif;color:#172033;margin:0;padding:18px}h1{font-size:18pt;margin:0 0 8px}h2{font-size:11pt;margin:16px 0 6px;page-break-after:avoid;break-after:avoid}p{color:#475569;font-size:8pt;margin:4px 0 8px}.summary{padding:8px;background:#f1f5f9;border:1px solid #cbd5e1;margin:8px 0 14px;line-height:1.5}.report-section{margin:0 0 12px;break-inside:auto}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 10px;font-size:7.2pt}thead{display:table-header-group}tfoot{display:table-footer-group}th,td{border:0.5pt solid #94a3b8;padding:3.2pt 3pt;text-align:left;vertical-align:top;white-space:normal;overflow-wrap:anywhere;word-break:normal;line-height:1.25}th{background:#e8eef5;font-weight:700}tr{break-inside:avoid;page-break-inside:avoid}.toolbar{display:flex;gap:10px;padding:10px 0 14px;border-bottom:1px solid #cbd5e1;margin-bottom:16px}.toolbar button{border:0;border-radius:6px;padding:9px 16px;background:#173b5e;color:#fff;font-weight:700;cursor:pointer}.toolbar .close{background:#e2e8f0;color:#17324d}@media print{body{padding:0}.toolbar{display:none!important}.report-section{break-inside:auto}h2{break-after:avoid}table{page-break-inside:auto}thead{display:table-header-group}tr{page-break-inside:avoid;break-inside:avoid}th{background:#e8eef5!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.summary{background:#f1f5f9!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}}" +
      "</style></head><body><div class='toolbar'><button onclick='window.print()'>Print / Save as PDF</button><button class='close' onclick='window.close()'>Close Preview</button></div><main><h1>PTC Garage - " + esc(reportTypeLabel) + "</h1><p>Period: " + esc(formatDate(from)) + " to " + esc(formatDate(to)) + " | Site: " + esc(siteId === "all" ? "All Sites" : siteName(sites, siteId)) + "</p>" +
      "<div class='summary'>Total Vehicles: " + totalVehicles + " | Breakdowns: " + data.breakdowns.length + " | In Garage: " + inGarage + " | Released: " + released + " | Parts Requests: " + data.orders.length + " | Pending Requests: " + openOrders + " | Purchase Cost: " + esc(totalCost) + "</div>" +
      filteredExportSheets.map(([name, rows]) => makeTable(name, rows)).join("") + "</main></body></html>";
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
  }


  function downloadWord() {
    const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] || c));
    const makeGroupedMaintenance = (rows: any[]) => {
      const groups = new Map<string, any[]>();
      rows.forEach((row:any, index:number) => {
        const key = String(row["Visit Summary"] || "Unlinked entry " + (index + 1));
        const items = groups.get(key) || [];
        items.push(row);
        groups.set(key, items);
      });
      return "<section class='report-section'><h2>Daily Maintenance History</h2>" + Array.from(groups.entries()).map(([summary, items]) => {
        const columns = ["Work Type", "Work / Spare Parts", "Quantity", "Unit", "Mechanic"];
        return "<div class='visit-group'><div class='visit-heading'><strong>" + esc(summary) + "</strong><strong>" + items.length + " work(s) · 1 visit</strong></div><table><thead><tr>" + columns.map(col => "<th>" + esc(col) + "</th>").join("") + "</tr></thead><tbody>" + items.map(row => "<tr>" + columns.map(col => "<td>" + esc(row[col]) + "</td>").join("") + "</tr>").join("") + "</tbody></table></div>";
      }).join("") + "</section>";
    };
    const makeTable = (title: string, rows: any[]) => {
      if (title === "Daily Maintenance History" && rows.length) return makeGroupedMaintenance(rows);
      const columns = rows.length ? Object.keys(rows[0]) : ["Information"];
      const weight = (column: string) => {
        const key = column.toLowerCase();
        if (/remark|problem|complaint|description|work performed|details|purpose/.test(key)) return 2.5;
        if (/ptc id|site|status|date|time|priority|unit|qty|quantity/.test(key)) return 1;
        return 1.35;
      };
      const totalWeight = columns.reduce((sum, col) => sum + weight(col), 0);
      const colgroup = "<colgroup>" + columns.map(col => "<col style='width:" + (weight(col) / totalWeight * 100).toFixed(3) + "%'>").join("") + "</colgroup>";
      return "<section class='report-section'><h2>" + esc(title) + "</h2><table>" + colgroup + "<thead><tr>" + columns.map(col => "<th>" + esc(col) + "</th>").join("") + "</tr></thead><tbody>" +
        (rows.length ? rows.map(row => "<tr>" + columns.map(col => "<td>" + esc(row[col]) + "</td>").join("") + "</tr>").join("") : "<tr><td colspan='" + columns.length + "'>No records in selected period</td></tr>") + "</tbody></table></section>";
    };
    const html = "<!doctype html><html><head><meta charset='utf-8'><title>PTC " + esc(reportTypeLabel) + " Report</title><style>" +
      "@page Section1{size:841.9pt 595.3pt;mso-page-orientation:landscape;margin:28pt}div.Section1{page:Section1}*{box-sizing:border-box}body{font:9pt Arial,sans-serif;color:#172033;margin:0}h1{font-size:18pt;color:#173b5e;margin:0 0 8pt}h2{font-size:11pt;color:#173b5e;margin:16pt 0 6pt;page-break-after:avoid}p{color:#475569;font-size:8pt;margin:4pt 0 8pt}.summary{padding:8pt;background:#f1f5f9;border:1px solid #cbd5e1;margin:8pt 0 14pt;line-height:1.5}.report-section{margin:0 0 12pt}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 10pt;font-size:7.2pt}th,td{border:.5pt solid #94a3b8;padding:3.2pt 3pt;text-align:left;vertical-align:top;white-space:normal;overflow-wrap:anywhere;line-height:1.25}th{background:#e8eef5;font-weight:700}.visit-group{margin:0 0 9pt;page-break-inside:avoid}.visit-heading{display:flex;justify-content:space-between;gap:8pt;padding:6pt 8pt;background:#eff6ff;border:.5pt solid #bfdbfe;font-size:7.5pt;color:#1e3a5f}.visit-group table{margin-bottom:0}tr{page-break-inside:avoid}" +
      "</style></head><body><div class='Section1'><h1>PTC Garage - " + esc(reportTypeLabel) + "</h1><p>Period: " + esc(formatDate(from)) + " to " + esc(formatDate(to)) + " | Site: " + esc(siteId === "all" ? "All Sites" : siteName(sites, siteId)) + "</p>" +
      "<div class='summary'>Total Vehicles: " + totalVehicles + " | Breakdowns: " + data.breakdowns.length + " | In Garage: " + inGarage + " | Released: " + released + " | Parts Requests: " + data.orders.length + " | Pending Requests: " + openOrders + " | Purchase Cost: " + esc(totalCost) + "</div>" +
      filteredExportSheets.map(([name, rows]) => makeTable(name, rows)).join("") + "</div></body></html>";
    const blob = new Blob(["\ufeff", html], { type: "application/msword;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "PTC_" + reportType + "_Report_" + from + "_to_" + to + ".doc";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const uniqueVehicleRows = visitRows.filter((row, index, all) => row["PTC ID"] && all.findIndex(other => other["PTC ID"] === row["PTC ID"]) === index);
  const breakdownVisitRows = visitRows.filter(row => String(row["Purpose"] || "").toLowerCase().includes("breakdown"));
  const inGarageRows = data.openVehicles.map(v => ({ "PTC ID": v.ptc_id || "—", "Vehicle / Equipment": v.vehicle_type || "—", "Site": siteName(sites,v.site_id), "Purpose": v.purpose_of_visit || "—", "Problem": v.complaint || "—", "IN Date/Time": v.in_at ? formatDateTime(v.in_at) : "—", "Status": v.status || "IN" }));
  const releasedRows = visitRows.filter(row => String(row["Status"] || "").toUpperCase() === "OUT");
  const partsRequestRows = orderRows;
  const purchaseRows = orderRows.filter((row:any) => row["Invoice Cost"] !== "" || row["Invoice Number"] !== "");
  const breakdownRecordRows = data.breakdowns.map(r => ({ "PTC ID": r.ptc_id || "—", "Site": r.source_site || siteName(sites,r.site_id), "Category": r.problem_category || "—", "Problem": r.complaint || "—", "Status": r.status || "—", "Priority": r.priority || "—", "Assigned To": r.assigned_to || "—", "Reported Date": r.reported_date ? formatDate(r.reported_date) : r.created_at ? formatDate(r.created_at) : "—", "Remarks": r.remarks || "—" }));
  const metricCards = [
    { key:"ptc", label: "Total Vehicles", value: totalVehicles, icon: CarFront, note: "Distinct PTC IDs in Asset Master", rows: data.assets.map((a:any) => ({ "PTC ID": a.ptc_id || "—", "Asset": a.asset_name || "—", "Type": a.asset_type || a.vehicle_category || "—", "Site": siteName(sites,a.site_id) })) },
    { key:"breakdown-visits", label: "Breakdowns", value: data.breakdowns.length, icon: AlertTriangle, note: "Breakdown Management records in selected period", rows: breakdownRecordRows },
    { key:"garage", label: "Currently in Garage", value: inGarage, icon: Clock3, note: "Vehicles with IN status", rows: inGarageRows },
    { key:"released", label: "Vehicles Released", value: released, icon: Wrench, note: "Vehicles with OUT status", rows: releasedRows },
    { key:"orders", label: "Parts Requests", value: data.orders.length, icon: Package, note: openOrders + " pending / open", rows: partsRequestRows },
    { key:"cost", label: "Purchase Cost", value: totalCost, icon: DollarSign, note: "Invoice cost in recorded currency values", rows: purchaseRows },
    { key:"overdue-pm", label: "Overdue PM", value: overdueSchedules.length, icon: CalendarDays, note: "Past due date and not completed", rows: overduePmRows },
    { key:"pm-schedules", label: "PM Schedules", value: data.schedules.length, icon: CalendarDays, note: "All preventive maintenance schedules", rows: scheduleRows },
    { key:"parts-receipts", label: "Parts Receipts", value: data.receipts.length, icon: PackageCheck, note: "Receipt transactions in selected period", rows: receiptRows },
    { key:"general-stock", label: "General Store Items", value: data.stores.length, icon: PackageSearch, note: "Current stock snapshot across selected site", rows: storeRows },
    { key:"tasks", label: "Tasks & Projects", value: data.tasks.length, icon: ClipboardList, note: "All assigned tasks and project records", rows: taskRows },
    { key:"breakdown-records", label: "Breakdown Records", value: data.breakdowns.length, icon: AlertTriangle, note: "Management register entries in selected period", rows: breakdownRecordRows },
    { key:"daily-maintenance", label: "Daily Maintenance", value: data.maintenance.length, icon: Wrench, note: "Daily Maintenance history entries in selected period", rows: historyRows },
    { key:"breakdown-history", label: "Breakdown Status Changes", value: data.breakdownStatusHistory.length, icon: ClipboardList, note: "Recorded status transitions", rows: data.breakdownStatusHistory.map((r:any)=>({ "Breakdown ID":r.breakdown_job_id,"Status":r.status,"Changed At":r.changed_at?formatDateTime(r.changed_at):"—" })) },
    { key:"vehicle-history", label: "Vehicle Status Changes", value: data.vehicleStatusHistory.length, icon: Clock3, note: "Vehicle status history entries", rows: data.vehicleStatusHistory.map((r:any)=>({ "Vehicle Visit ID":r.vehicle_visit_id,"Site":siteName(sites,r.site_id),"Status":r.vehicle_status,"Reason":r.reason||"—","Changed At":r.changed_at?formatDateTime(r.changed_at):"—" })) },
    { key:"store-history", label: "General Store Changes", value: data.storeHistory.length, icon: Package, note: "Stock quantity / detail change history", rows: data.storeHistory.map((r:any)=>({ "Item ID":r.item_id,"Site":siteName(sites,r.site_id),"Action":r.action,"Old Values":JSON.stringify(r.old_values||{}),"New Values":JSON.stringify(r.new_values||{}),"Changed At":r.changed_at?formatDateTime(r.changed_at):"—" })) }
  ];
  const selectedMetric = metricCards.find(card => card.key === selectedMetricCard);

  const sectionTable = (title: string, rows: any[], empty: string) => {
    const sectionThemes = [
      { bg: "#eff6ff", border: "#bfdbfe", text: "#1d4ed8" }, { bg: "#fff7ed", border: "#fed7aa", text: "#c2410c" },
      { bg: "#f5f3ff", border: "#ddd6fe", text: "#6d28d9" }, { bg: "#ecfeff", border: "#a5f3fc", text: "#0e7490" },
      { bg: "#ecfdf5", border: "#a7f3d0", text: "#047857" }, { bg: "#fdf2f8", border: "#fbcfe8", text: "#be185d" }
    ];
    const themeIndex = Math.abs(title.split("").reduce((n, ch) => n + ch.charCodeAt(0), 0)) % sectionThemes.length;
    const theme = sectionThemes[themeIndex];
    const displayColumns = rows.length ? Object.keys(rows[0]).filter(k => title !== "Daily Maintenance History" || k !== "Visit Summary") : ["Information"];
    const visitCounts = new Map<string, number>();
    if (title === "Daily Maintenance History") rows.forEach((row:any) => { const key = String(row["Visit Summary"] || "Unlinked entry"); visitCounts.set(key, (visitCounts.get(key) || 0) + 1); });
    return (
    <details open={!!expandedSections[title]} onToggle={(event) => { const isOpen = (event.currentTarget as HTMLDetailsElement).open; setExpandedSections(previous => previous[title] === isOpen ? previous : { ...previous, [title]: isOpen }); }} style={{ ...panel, padding: 0, overflow: "hidden", borderColor: theme.border }}>
      <summary style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 15px", cursor: "pointer", listStyle: "none", background: theme.bg }}>
        <span style={{ color: theme.text, fontSize: 13, fontWeight: 800 }}>{title}</span>
        <span style={{ color: theme.text, fontSize: 11, whiteSpace: "nowrap", fontWeight: 700 }}>{rows.length} records　⌄</span>
      </summary>
      <div style={{ padding: "0 12px 12px" }}>
        {rows.length ? <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 11, minWidth: 700 }}><thead><tr>{displayColumns.map(k => <th key={k} style={{ textAlign: "left", padding: "8px 10px", background: "#f1f5f9", borderBottom: "1px solid #dbe3ec", whiteSpace: "nowrap" }}>{k}</th>)}</tr></thead><tbody>{rows.slice(0, 40).map((row:any, i:number) => { const summary = String(row["Visit Summary"] || "Unlinked entry"); const firstInGroup = title === "Daily Maintenance History" && (i === 0 || summary !== String(rows[i-1]["Visit Summary"] || "Unlinked entry")); return <>{firstInGroup && <tr key={"visit-"+i}><td colSpan={displayColumns.length} style={{ padding: "9px 10px", background: "#eff6ff", color: "#1e3a5f", fontWeight: 800, borderBottom: "1px solid #bfdbfe" }}>{summary} · {visitCounts.get(summary) || 1} work(s)</td></tr>}<tr key={"row-"+i}>{displayColumns.map(k => <td key={k} style={{ padding: "8px 10px", borderBottom: "1px solid #edf1f5", verticalAlign: "middle", whiteSpace: "nowrap" }}>{text(row[k])}</td>)}</tr></>; })}</tbody></table>{rows.length > 40 && <p style={{ color: "#64748b", fontSize: 11 }}>Showing first 40 rows. Excel/PDF export includes all loaded rows.</p>}</div> : <p style={{ color: "#64748b", margin: 0, fontSize: 12 }}>{empty}</p>}
      </div>
    </details>
    );
  };

  return <main style={{ display: "grid", gap: 10 }}>
    {profile.role !== "project_manager" && <>
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, padding: "17px 19px", borderRadius: 17, background: "linear-gradient(115deg,#e0f2fe 0%,#ede9fe 52%,#fce7f3 100%)", border: "1px solid #dbeafe", boxShadow: "0 5px 18px rgba(59,130,246,.08)" }}>
      <div><span className="managerNameBadge" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 14px", borderRadius: 10, background: "linear-gradient(110deg,#fffdf5 0%,#fff4d6 100%)", border: "1px solid #e8cf91", color: "#263b52", fontSize: 13, fontWeight: 800, letterSpacing: ".25px", boxShadow: "0 2px 8px rgba(125,95,35,.08)" }}><span style={{ color: "#b68a35", fontSize: 15 }}>✦</span>{showExports ? "ADMIN REPORT CENTRE" : "Nour EL Houda"}<span style={{ color: "#b68a35", fontSize: 15 }}>✦</span></span><h1 style={{ margin: "7px 0 5px", color: "#172554", fontSize: 23 }}>{showExports ? "Report Creation" : "Manager Dashboard"}</h1><p style={{ margin: 0, color: "#475569" }}>{showExports ? "Generate the same detailed operational report format with Excel and PDF exports." : "All-site daily operations, maintenance, parts and purchasing reports. Welcome, Nour EL Houda."}</p></div>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "#dcfce7", color: "#166534", border: "1px solid #86efac", borderRadius: 999, padding: "8px 12px", fontSize: 12, fontWeight: 700 }}><ShieldCheck size={15}/> View only</span>
    </header>
    <section style={{ ...panel, background: "linear-gradient(135deg,#ffffff,#f0f9ff)", borderColor: "#bae6fd" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, color: "#075985", fontWeight: 800 }}><span style={{ display: "inline-flex", padding: 7, borderRadius: 9, background: "#dbeafe" }}><CalendarDays size={17}/></span> Dashboard Filters</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
        <label><span style={label}>From Date</span><DateInput style={field} value={from} max={to} onChange={setFrom}/></label>
        <label><span style={label}>To Date</span><DateInput style={field} value={to} min={from} onChange={value => { setTo(value); setToDateManuallyEdited(true); }}/></label>
        <label><span style={label}>Site</span><select style={field} value={siteId} onChange={e => setSiteId(e.target.value)}><option value="all">All Sites</option>{sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        {showExports && <label><span style={label}>Report Type</span><select style={field} value={reportType} onChange={e => setReportType(e.target.value as "all" | "breakdown" | "maintenance")}><option value="all">All Reports</option><option value="breakdown">Breakdown Only</option><option value="maintenance">Maintenance Only</option></select></label>}
        {showExports && <label><span style={label}>Fleet Type</span><select style={field} value={fleetCategory} onChange={e => { setFleetCategory(e.target.value); setFleetPtcId("all"); }}><option value="all">All Fleet Types</option>{fleetCategories.map(category => <option key={category} value={category}>{category}</option>)}</select></label>}
        {showExports && <label><span style={label}>PTC ID / Vehicle</span><select style={field} value={fleetPtcId} onChange={e => setFleetPtcId(e.target.value)}><option value="all">All PTC IDs</option>{fleetPtcOptions.map(ptc => <option key={ptc} value={ptc}>{ptc}</option>)}</select></label>}
        <div style={{ display: "flex", alignItems: "flex-end", gap: 8, flexWrap: "wrap" }}>
          <button style={{ ...button, background: "#173b5e", borderColor: "#173b5e", color: "#fff" }} onClick={() => void load()} disabled={loading}><RefreshCw size={15}/> {loading ? "Refreshing..." : showExports ? "Generate Report" : "Refresh Dashboard"}</button>{showExports && <><button style={button} onClick={downloadExcel} disabled={loading}><FileSpreadsheet size={15}/> Excel</button><button style={button} onClick={downloadPdf} disabled={loading}><FileText size={15}/> PDF</button><button style={button} onClick={downloadWord} disabled={loading}><FileText size={15}/> Word</button></>}
        </div>
      </div>
      <p style={{ color: "#64748b", fontSize: 11, margin: "12px 0 0" }}>Dashboard data is filtered by the selected date range and site. Report generation and Excel/PDF exports are available to Admin only. Last refreshed: {updatedAt || "—"}</p>
      {error && <p role="alert" style={{ color: "#b91c1c", marginBottom: 0 }}>{error}</p>}
    </section>
    </>}
    {String(profile.role) === "project_manager" && <section style={{ ...panel, display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, flexWrap:"wrap", background:"#fff", borderColor:"#dbe3ec" }}>
      <div><strong style={{color:"#17324d",fontSize:14}}>Breakdown Management Dashboard</strong><p style={{color:"#64748b",fontSize:11,margin:"3px 0 0"}}>Filter the dashboard by site. View-only access.</p></div>
      <label style={{minWidth:220}}><span style={label}>Select Site</span><select style={field} value={siteId} onChange={e=>setSiteId(e.target.value)}><option value="all">All Sites</option>{sites.filter(s=>s.is_active!==false).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    </section>}
    {profile.role !== "project_manager" && <>
    <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 9 }}>
      {metricCards.filter(item => !showExports || item.key !== "overdue-pm").map((item, index) => { const Icon = item.icon; const theme = metricPalette[index % metricPalette.length]; const active = selectedMetricCard === item.key; return <button key={item.key} type="button" className="managerMetricCard" aria-pressed={active} onClick={() => setSelectedMetricCard(active ? "" : item.key)} style={{ ...panel, width:"100%", minWidth:0, padding:12, textAlign:"left", cursor:"pointer", color:"#172033", background:active ? `linear-gradient(145deg,${theme.bg},#fff)` : `linear-gradient(145deg,${theme.bg},#ffffff)`, borderColor:active ? "#c49a3a" : theme.border, boxShadow:active ? "0 0 0 2px rgba(196,154,58,.18),0 4px 12px rgba(15,23,42,.045)" : "0 4px 12px rgba(15,23,42,.045)" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", color:theme.accent, fontSize:11, fontWeight:800 }}><span>{item.label}</span><span style={{ display:"inline-flex", padding:7, borderRadius:10, background:theme.iconBg }}><Icon size={17}/></span></div>
        <b style={{ display:"block", fontSize:23, color:"#172554", margin:"6px 0 3px" }}>{typeof item.value === "number" ? item.value.toLocaleString("en-AE") : item.value}</b>
        <small style={{ color:"#64748b", fontSize:10 }}>{active ? "Selected · click to clear" : item.note}</small>
      </button>; })}
    </section>
    {selectedMetric && <section style={{ ...panel, padding:0, overflow:"hidden", borderColor:"#cbd5e1", background:"#fff" }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:10, flexWrap:"wrap", padding:"12px 15px", background:"#f1f5f9", borderBottom:"1px solid #e2e8f0" }}>
        <div><strong style={{ color:"#17324d", fontSize:14 }}>{selectedMetric.label}</strong><div style={{ color:"#64748b", fontSize:11, marginTop:3 }}>{selectedMetric.rows.length.toLocaleString("en-AE")} matching records · View only</div></div>
        <button type="button" style={button} onClick={() => setSelectedMetricCard("")}>Clear selection</button>
      </div>
      <div style={{ padding:12 }}>{selectedMetric.rows.length ? <div style={{ overflowX:"auto" }}><table style={{ borderCollapse:"collapse", width:"100%", minWidth:720, fontSize:11 }}><thead><tr>{Object.keys(selectedMetric.rows[0]).map(k=><th key={k} style={{ textAlign:"left", padding:"9px 10px", whiteSpace:"nowrap", background:"#f8fafc", borderBottom:"1px solid #e2e8f0" }}>{k}</th>)}</tr></thead><tbody>{selectedMetric.rows.slice(0,100).map((row:any,i:number)=><tr key={i}>{Object.keys(selectedMetric.rows[0]).map(k=><td key={k} style={{ padding:"8px 10px", borderBottom:"1px solid #edf1f5", whiteSpace:"nowrap" }}>{text(row[k])}</td>)}</tr>)}</tbody></table>{selectedMetric.rows.length>100&&<p style={{ color:"#64748b", fontSize:11 }}>Showing first 100 records here. Excel/PDF export includes all loaded records.</p>}</div>:<p style={{ color:"#64748b", fontSize:12, margin:0 }}>No matching records for this card in the selected date range and site.</p>}</div>
    </section>}
    </>}
    <section style={{ ...panel, borderColor: "#fed7aa", background: "linear-gradient(145deg,#fff7ed,#ffffff)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <div><h2 style={{ margin: 0, color: "#7c2d12", fontSize: 17 }}>Breakdown Management Dashboard</h2><p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 12 }}>Select any card to view its matching records. This dashboard is view-only.</p></div>
        {selectedBreakdown && <button type="button" style={button} onClick={() => setSelectedBreakdownCard("")}>Clear selection</button>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 9 }}>
        {breakdownCards.map((card,index) => {
          const theme = metricPalette[index % metricPalette.length];
          const active = selectedBreakdownCard === card.key;
          const Icon = card.icon;
          return <button className="managerMetricCard" key={card.key} type="button" aria-pressed={active} onClick={() => setSelectedBreakdownCard(active ? "" : card.key)}
            style={{ ...panel, width:"100%", minWidth:0, padding:12, textAlign:"left", cursor:"pointer", color:"#172033", background:`linear-gradient(145deg,${theme.bg},#ffffff)`, borderColor:active ? "#c49a3a" : theme.border, boxShadow:active ? "0 0 0 2px rgba(196,154,58,.18),0 4px 12px rgba(15,23,42,.045)" : "0 4px 12px rgba(15,23,42,.045)" }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", color:theme.accent, fontSize:11, fontWeight:800 }}><span>{card.label}</span><span style={{ display:"inline-flex", padding:7, borderRadius:10, background:theme.iconBg }}><Icon size={17}/></span></div>
            <b style={{ display:"block", fontSize:23, color:"#172554", margin:"6px 0 3px" }}>{card.rows.length.toLocaleString("en-AE")}</b>
            <small style={{ color:"#64748b", fontSize:10 }}>{active ? "Selected · click to clear" : "View matching records"}</small>
          </button>;
        })}
      </div>
      <div style={{ marginTop: 16 }}>
        <div className="breakdownDonutHeading" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0, color: "#17324d", fontSize: 15 }}>Breakdown Completion Overview</h3>
          <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 11 }}>Completed and pending breakdowns for the selected date range and site.</p>
        </div>
        <div className="breakdownDonutGrid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(255px,1fr))", gap: 12 }}>
          <BreakdownDonut title="Overall Breakdown" completed={overallBreakdownCompleted} pending={overallBreakdownPending} total={data.breakdowns.length} subtitle="All matching breakdown records" />
          {breakdownDonutSites.map(site => <BreakdownDonut key={site.name} title={site.name} completed={site.completed} pending={site.pending} total={site.total} subtitle="Site-wise completion" />)}
        </div>
      </div>
      {selectedBreakdown && <div style={{ marginTop:14, border:"1px solid #e2e8f0", borderRadius:12, overflow:"hidden", background:"#fff" }}>
        <div style={{ padding:"11px 13px", background:"#f8fafc", borderBottom:"1px solid #e2e8f0", color:"#17324d", fontWeight:800, fontSize:13 }}>{selectedBreakdown.label} — {selectedBreakdown.rows.length} matching records</div>
        {selectedBreakdown.rows.length ? <div style={{ overflowX:"auto" }}><table style={{ borderCollapse:"collapse", width:"100%", minWidth:850, fontSize:11 }}>
          <thead><tr>{["PTC ID","Site","Category","Problem","Status","Priority","Assigned To","Parts Order Date","Parts Receiving Date","Waiting Days for Parts","Reported Date","Remarks"].map(k=><th key={k} style={{ textAlign:"left", padding:"9px 10px", whiteSpace:"nowrap", background:"#f1f5f9", borderBottom:"1px solid #e2e8f0" }}>{k}</th>)}</tr></thead>
          <tbody>{selectedBreakdown.rows.map((r:any)=><tr key={r.id}>{[
            r.ptc_id || "—", r.source_site || siteName(sites,r.site_id), r.problem_category || "—", r.complaint || "—", r.status || "—", r.priority || "—", r.assigned_to || "—", formatImportedDateTime(r.parts_order_date_text || r.parts_ordered_at), formatImportedDateTime(r.parts_received_date_text || r.parts_received_at), (calculatePartsWaitingDuration(r.parts_order_date_text || r.parts_ordered_at, r.parts_received_date_text || r.parts_received_at, r.waiting_days_for_parts)), r.reported_date ? formatDate(r.reported_date) : r.created_at ? formatDate(r.created_at) : "—", r.remarks || "—"
          ].map((v:any,i)=><td key={i} style={{ padding:"9px 10px", borderBottom:"1px solid #edf1f5", whiteSpace:"nowrap", verticalAlign:"top" }}>{text(v)}</td>)}</tr>)}</tbody>
        </table></div> : <p style={{ padding:13, margin:0, color:"#64748b", fontSize:12 }}>No records match this card for the selected date range and site.</p>}
      </div>}
    </section>
    {profile.role !== "project_manager" && <>
    {loading && <p style={{ color: "#64748b" }}>Loading report data...</p>}
    {sectionTable("Daily Maintenance History", showExports ? historyRows.filter(matchesFleetFilter) : historyRows, "No Daily Maintenance history found for this period.")}
    {sectionTable("Daily Breakdown Summary", breakdownDailyRows, "No breakdown visits found for this period.")}
    {sectionTable("Repair Duration Bands", repairDurationRows, "No calculable repair durations found for this period.")}
    {sectionTable("Breakdown Details (Open & Closed)", showExports ? breakdownDetailRows.filter(matchesFleetFilter) : breakdownDetailRows, "No breakdown visits found for this period.")}
    {sectionTable("Breakdown Management Status", breakdownStatusRows, "No breakdown management records found for this period.")}
    {sectionTable("Pending Parts Request Ageing", pendingAgeRows, "No pending parts requests.")}
    {!showExports && sectionTable("Overdue Preventive Maintenance", overdueSchedules.map(m => ({ "PTC ID": m.ptc_id || "—", "Vehicle": m.vehicle_type || "—", "Maintenance Work": m.maintenance_work || "—", "Due Date": formatDate(m.expected_due_date), "Responsible Person": m.responsible_person || "—", "Status": m.status || "—", "Site": siteName(sites,m.site_id) })), "No overdue preventive maintenance.")}
    {sectionTable("Parts Requests & Purchasing", orderRows, "No parts requests found for this period.")}
    {sectionTable("Parts Received", receiptRows, "No parts receipts found for this period.")}
    {!showExports && sectionTable("Breakdown Status Change History", data.breakdownStatusHistory.map((r:any)=>({ "Breakdown ID":r.breakdown_job_id,"Status":r.status,"Changed At":r.changed_at?formatDateTime(r.changed_at):"—" })), "No breakdown status changes found for this period.")}
    {!showExports && sectionTable("Vehicle Status Change History", data.vehicleStatusHistory.map((r:any)=>({ "Vehicle Visit ID":r.vehicle_visit_id,"Site":siteName(sites,r.site_id),"Status":r.vehicle_status,"Reason":r.reason||"—","Changed At":r.changed_at?formatDateTime(r.changed_at):"—" })), "No vehicle status changes found for this period.")}
    {sectionTable("Tasks & Projects", taskRows, "No tasks or projects found.")}
    {sectionTable("General Store Inventory (Current Stock)", storeRows, "No General Store stock items found.")}
    {sectionTable("General Stores Change History", data.storeHistory.map((r:any)=>({ "Item ID":r.item_id,"Site":siteName(sites,r.site_id),"Action":r.action,"Old Values":JSON.stringify(r.old_values||{}),"New Values":JSON.stringify(r.new_values||{}),"Changed At":r.changed_at?formatDateTime(r.changed_at):"—" })), "No General Stores change history found for this period.")}
    {!showExports && sectionTable("Preventive Maintenance", scheduleRows, "No preventive maintenance records found for this period.")}
    {sectionTable("Site-wise Performance", sitesSummary, "No site data found.")}
    {sectionTable("General Stores Snapshot", storeRows, "No general store updates found in this period.")}
    <p style={{ color: "#64748b", fontSize: 11, display: "flex", alignItems: "center", gap: 6 }}><MapPin size={13}/> Report access is read-only. Your account cannot create, edit or delete operational records.</p>
    </>}
  </main>;
}
