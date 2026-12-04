"use client";

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/date-format";
import { Search, RefreshCw, Download, FileText, CarFront, Wrench, AlertTriangle, Package, CalendarDays, X, Printer } from "lucide-react";

type Profile = { user_id: string; role: "admin" | "supervisor" | "storekeeper" | "manager" };
type Site = { id: string; name: string; is_active: boolean };
type AnyRow = Record<string, any>;
type TimelineItem = {
  id: string; date: string; category: string; title: string; description: string;
  site: string; status: string; mechanic: string; quantity: string; cost: string;
  reference: string; supplier: string; source: string;
};

const norm = (v: any) => String(v ?? "").trim().toUpperCase();
const display = (v: any) => v === null || v === undefined || v === "" ? "—" : String(v);
const money = (v: any, currency = "AED") => v === null || v === undefined || v === "" ? "—" : Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }) + " " + currency;

async function fetchAll(table: string): Promise<AnyRow[]> {
  if (!supabase) return [];
  const rows: AnyRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from(table as any).select("*").range(offset, offset + 999);
    if (error) throw new Error(table + ": " + error.message);
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

export default function VehicleCards({ profile, sites }: { profile: Profile; sites: Site[] }) {
  const [assets, setAssets] = useState<AnyRow[]>([]);
  const [visits, setVisits] = useState<AnyRow[]>([]);
  const [breakdowns, setBreakdowns] = useState<AnyRow[]>([]);
  const [maintenance, setMaintenance] = useState<AnyRow[]>([]);
  const [orders, setOrders] = useState<AnyRow[]>([]);
  const [receipts, setReceipts] = useState<AnyRow[]>([]);
  const [statusHistory, setStatusHistory] = useState<AnyRow[]>([]);
  const [pmPlans, setPmPlans] = useState<AnyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [siteFilter, setSiteFilter] = useState("all");
  const [selected, setSelected] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  async function load() {
    if (!supabase || profile.role !== "admin") return;
    setLoading(true); setError(""); setNotice("");
    try {
      const [a, v, b, m, o, r, sh, pm] = await Promise.all([
        fetchAll("ptc_assets"), fetchAll("vehicle_visits"), fetchAll("breakdown_jobs"),
        fetchAll("maintenance_history"), fetchAll("parts_orders"), fetchAll("parts_receipts"),
        fetchAll("vehicle_status_history"), fetchAll("preventive_maintenance")
      ]);
      setAssets(a); setVisits(v); setBreakdowns(b); setMaintenance(m); setOrders(o);
      setReceipts(r); setStatusHistory(sh); setPmPlans(pm);
      if (!selected) {
        const first = [...a, ...v, ...b, ...m, ...o].map(x => norm(x.ptc_id || x.vehicle_ptc_id)).find(Boolean);
        if (first) setSelected(first);
      }
    } catch (e: any) {
      setError(e?.message || "Could not load vehicle history. Check Admin database permissions.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, [profile.role]);

  const siteName = (id: string | null | undefined, fallback = "") =>
    sites.find(s => s.id === id)?.name || fallback || "Unknown site";

  const vehicleKeys = useMemo(() => {
    const map = new Map<string, { ptc: string; type: string; sites: Set<string>; asset: AnyRow | null }>();
    const add = (row: AnyRow, ptcValue: any, typeValue: any, siteId: any, fallbackSite = "") => {
      const key = norm(ptcValue); if (!key) return;
      const current = map.get(key) || { ptc: String(ptcValue).trim(), type: "", sites: new Set<string>(), asset: null };
      if (!current.type && typeValue) current.type = String(typeValue);
      const name = siteName(siteId, fallbackSite);
      if (name && name !== "Unknown site") current.sites.add(name);
      if (!current.asset && row.asset_name) current.asset = row;
      map.set(key, current);
    };
    assets.forEach(r => add(r, r.ptc_id, r.vehicle_category || r.fleet_category || r.asset_type || r.asset_name, r.site_id));
    visits.forEach(r => add(r, r.ptc_id, r.vehicle_type, r.site_id));
    breakdowns.forEach(r => add(r, r.ptc_id, r.vehicle_type, r.site_id, r.source_site));
    maintenance.forEach(r => add(r, r.ptc_id, r.vehicle_type || r.vehicle_number, r.site_id, r.source_site));
    orders.forEach(r => add(r, r.vehicle_ptc_id, r.vehicle_type, r.site_id));
    pmPlans.forEach(r => add(r, r.ptc_id, r.vehicle_type, r.site_id));
    return [...map.values()].sort((a, b) => a.ptc.localeCompare(b.ptc, undefined, { numeric: true }));
  }, [assets, visits, breakdowns, maintenance, orders, pmPlans, sites]);

  const filteredVehicles = useMemo(() => vehicleKeys.filter(v => {
    const q = search.trim().toLowerCase();
    const hit = !q || [v.ptc, v.type, ...v.sites].some(x => String(x || "").toLowerCase().includes(q));
    const siteHit = siteFilter === "all" || v.sites.has(siteFilter);
    return hit && siteHit;
  }), [vehicleKeys, search, siteFilter]);

  const selectedVehicle = vehicleKeys.find(v => norm(v.ptc) === selected) || null;

  const timeline = useMemo(() => {
    if (!selected) return [];
    const items: TimelineItem[] = [];
    const add = (item: TimelineItem) => items.push(item);
    maintenance.filter(r => norm(r.ptc_id) === selected).forEach(r => {
      const details = Array.isArray(r.work_details) ? r.work_details : [];
      const detailText = details.map((d: any) => [d.work_done, d.name, d.quantity ? [d.quantity, d.unit].filter(Boolean).join(" ") : "", d.reference_number, d.remarks].filter(Boolean).join(" · ")).filter(Boolean).join(" | ");
      add({ id: "maint-" + r.id, date: r.maintenance_date || r.created_at, category: "Daily Maintenance",
        title: r.work_description || r.work_spare_parts || "Maintenance work",
        description: [r.work_spare_parts, r.parts, detailText, r.remark].filter(Boolean).join(" · "),
        site: siteName(r.site_id, r.source_site), status: "Recorded", mechanic: r.mechanic_name || "",
        quantity: r.quantity !== null && r.quantity !== undefined ? [r.quantity, r.unit].filter(Boolean).join(" ") : "",
        cost: money(r.price), reference: r.work_reference || r.ref_number || "", supplier: "", source: r.source_sheet || "Daily Maintenance" });
    });
    breakdowns.filter(r => norm(r.ptc_id) === selected).forEach(r => {
      add({ id: "break-" + r.id, date: r.reported_date || r.created_at, category: "Breakdown",
        title: r.complaint || "Breakdown reported", description: [r.remarks, r.problem_category, r.assigned_to ? "Assigned: " + r.assigned_to : ""].filter(Boolean).join(" · "),
        site: siteName(r.site_id, r.source_site), status: r.status || "", mechanic: r.assigned_to || "",
        quantity: "", cost: "—", reference: "", supplier: "", source: "Breakdown Management" });
    });
    visits.filter(r => norm(r.ptc_id) === selected).forEach(r => {
      add({ id: "in-" + r.id, date: r.in_at || r.created_at, category: "Vehicle IN",
        title: r.purpose_of_visit || "Vehicle received", description: [r.complaint, r.in_remark].filter(Boolean).join(" · "),
        site: siteName(r.site_id), status: r.status === "IN" ? "Currently IN" : "Received", mechanic: r.received_by_name || "",
        quantity: "", cost: "—", reference: "", supplier: "", source: "Vehicle IN / OUT" });
      if (r.out_at) add({ id: "out-" + r.id, date: r.out_at, category: "Vehicle OUT",
        title: r.final_work_description || r.work_description || "Vehicle released",
        description: [r.out_remark, r.parts_used, r.work_completed_by, ...(Array.isArray(r.work_details) ? r.work_details.map((d: any) => [d.name, d.designation, d.work_done].filter(Boolean).join(" · ")) : [])].filter(Boolean).join(" · "),
        site: siteName(r.site_id), status: "Released", mechanic: r.work_completed_by || "", quantity: "", cost: "—", reference: "", supplier: "", source: "Vehicle IN / OUT" });
    });
    const selectedOrders = orders.filter(r => norm(r.vehicle_ptc_id) === selected || visits.some(v => v.id === r.vehicle_visit_id && norm(v.ptc_id) === selected));
    selectedOrders.forEach(r => {
      add({ id: "order-" + r.id, date: r.ordered_at || r.request_date || r.created_at, category: "Parts Request",
        title: r.part_name || "Parts requested", description: [r.part_number, "Qty: " + display(r.quantity) + " " + display(r.unit), r.notes, r.invoice_number ? "Invoice: " + r.invoice_number : ""].filter(Boolean).join(" · "),
        site: siteName(r.site_id), status: r.status || "", mechanic: "", quantity: [r.quantity, r.unit].filter(Boolean).join(" "),
        cost: money(r.total_cost ?? r.invoice_cost, r.invoice_currency || "AED"), reference: r.request_number || "",
        supplier: r.supplier_company_name || "", source: "Parts & Purchasing" });
      receipts.filter(x => x.order_id === r.id).forEach(x => add({
        id: "receipt-" + x.id, date: x.received_at || x.created_at, category: "Parts Received",
        title: r.part_name || "Parts received", description: [x.remarks, "Received quantity: " + display(x.quantity_received) + " " + display(r.unit)].filter(Boolean).join(" · "),
        site: siteName(r.site_id), status: "Received", mechanic: "", quantity: [x.quantity_received, r.unit].filter(Boolean).join(" "),
        cost: "—", reference: r.request_number || "", supplier: r.supplier_company_name || "", source: "Parts Received" }));
    });
    statusHistory.filter(r => visits.some(v => v.id === r.vehicle_visit_id && norm(v.ptc_id) === selected)).forEach(r => add({
      id: "status-" + r.id, date: r.changed_at, category: "Vehicle Status Update",
      title: r.vehicle_status || "Status updated", description: r.reason || "", site: siteName(r.site_id),
      status: r.vehicle_status || "", mechanic: "", quantity: "", cost: "—", reference: "", supplier: "", source: "Vehicle Status History"
    }));
    pmPlans.filter(r => norm(r.ptc_id) === selected).forEach(r => add({
      id: "pm-" + r.id, date: r.updated_at || r.created_at, category: "Preventive Maintenance Plan",
      title: r.maintenance_work || "Preventive maintenance", description: ["Due: " + display(r.expected_due_date), "Repeat: " + display(r.repeat_interval) + " " + display(r.repeat_by), r.remarks].filter(Boolean).join(" · "),
      site: siteName(r.site_id), status: r.status || "", mechanic: r.responsible_person || "", quantity: "", cost: "—", reference: "", supplier: "", source: "Preventive Maintenance"
    }));
    return items.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
  }, [selected, maintenance, breakdowns, visits, orders, receipts, statusHistory, pmPlans, sites]);

  const filteredTimeline = useMemo(() => timeline.filter(r => {
    const d = r.date ? String(r.date).slice(0, 10) : "";
    return (!from || d >= from) && (!to || d <= to);
  }), [timeline, from, to]);

  const counts = useMemo(() => ({
    daily: filteredTimeline.filter(x => x.category === "Daily Maintenance").length,
    breakdown: filteredTimeline.filter(x => x.category === "Breakdown").length,
    visits: filteredTimeline.filter(x => x.category === "Vehicle IN" || x.category === "Vehicle OUT").length,
    parts: filteredTimeline.filter(x => x.category === "Parts Request" || x.category === "Parts Received").length,
    cost: maintenance.filter(r => norm(r.ptc_id) === selected).reduce((sum, r) => sum + Number(r.price || 0), 0) +
      orders.filter(r => norm(r.vehicle_ptc_id) === selected).reduce((sum, r) => sum + Number(r.total_cost ?? r.invoice_cost ?? 0), 0)
  }), [filteredTimeline, maintenance, orders, selected]);

  function exportExcel() {
    const summary = [{ "PTC ID": selectedVehicle?.ptc || selected, "Vehicle Type": selectedVehicle?.type || "", "Sites": [...(selectedVehicle?.sites || [])].join(", "), "Daily Maintenance Entries": counts.daily, "Breakdown Events": counts.breakdown, "Vehicle IN/OUT Events": counts.visits, "Parts Events": counts.parts, "Known Cost (AED)": counts.cost }];
    const historyRows = filteredTimeline.map(r => ({ Date: r.date ? formatDateTime(r.date) : "—", Category: r.category, Title: r.title, Description: r.description, Site: r.site, Status: r.status, Mechanic: r.mechanic, Quantity: r.quantity, Cost: r.cost, Reference: r.reference, Supplier: r.supplier, Source: r.source }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), "Vehicle Summary");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(historyRows), "Complete History");
    XLSX.writeFile(wb, "PTC_Vehicle_" + (selectedVehicle?.ptc || selected).replace(/[^a-z0-9_-]/gi, "_") + "_History.xlsx");
    setNotice("Excel history exported.");
  }

  function exportPdf() {
    const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const rows = filteredTimeline.map(r => "<tr><td>" + esc(r.date ? formatDateTime(r.date) : "—") + "</td><td>" + esc(r.category) + "</td><td>" + esc(r.title) + "</td><td>" + esc(r.description) + "</td><td>" + esc(r.site) + "</td><td>" + esc(r.status) + "</td><td>" + esc(r.mechanic) + "</td><td>" + esc(r.cost) + "</td></tr>").join("");
    const w = window.open("", "_blank");
    if (!w) { setError("Please allow pop-ups to create the printable PDF report."); return; }
    w.document.write("<!doctype html><html><head><title>Vehicle History - " + esc(selected) + "</title><style>body{font:12px Arial,sans-serif;color:#172b3a;padding:24px}h1{margin:0 0 6px}p{color:#526475}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #d8e0e8;padding:7px;text-align:left;vertical-align:top}th{background:#edf2f7}tr{page-break-inside:avoid}@media print{body{padding:8mm}}</style></head><body><h1>PTC Vehicle History — " + esc(selectedVehicle?.ptc || selected) + "</h1><p>" + esc(selectedVehicle?.type || "Vehicle / Equipment") + " · " + esc([...(selectedVehicle?.sites || [])].join(", ")) + "</p><p>Report period: " + esc(from || "All dates") + " to " + esc(to || "Present") + "</p><p>Daily maintenance: " + counts.daily + " · Breakdowns: " + counts.breakdown + " · Vehicle IN/OUT: " + counts.visits + " · Parts events: " + counts.parts + "</p><table><thead><tr><th>Date</th><th>Category</th><th>Work / Event</th><th>Details</th><th>Site</th><th>Status</th><th>Mechanic</th><th>Cost</th></tr></thead><tbody>" + rows + "</tbody></table><script>window.onload=()=>window.print()</script></body></html>");
    w.document.close();
  }

  if (profile.role !== "admin") return null;

  return <section className="sitePage vehicleCardsPage">
    <div className="siteIntro"><div><span className="eyebrow dark">ADMINISTRATION · FLEET RECORDS</span><h1>Vehicle Cards</h1><p>One complete digital file for every PTC ID, combining work and service history from the existing modules.</p></div><div className="siteActions"><button className="refreshBtn" onClick={() => void load()} disabled={loading}><RefreshCw size={16}/> Refresh history</button></div></div>
    {error && <div className="siteError">{error}</div>}{notice && <div className="siteSuccess">{notice}</div>}
    <div className="vehicleCardsLayout">
      <aside className="vehicleCardsDirectory">
        <div className="vehicleCardsDirectoryHead"><b>Vehicle Files</b><span>{filteredVehicles.length} PTC IDs</span></div>
        <div className="vehicleCardsSearch"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search PTC ID or vehicle..."/></div>
        <select className="vehicleCardsSiteFilter" value={siteFilter} onChange={e=>setSiteFilter(e.target.value)}><option value="all">All sites</option>{sites.map(s=><option key={s.id} value={s.name}>{s.name}</option>)}</select>
        <div className="vehicleCardsList">{filteredVehicles.map(v=><button type="button" key={norm(v.ptc)} className={selected===norm(v.ptc)?"vehicleFileCard active":"vehicleFileCard"} onClick={()=>{setSelected(norm(v.ptc));setFrom("");setTo("");setNotice("");}}><span className="vehicleFileIcon"><CarFront size={18}/></span><span className="vehicleFileText"><b>PTC ID {v.ptc}</b><small>{v.type || "Vehicle / Equipment"} · {[...v.sites].join(", ") || "Site not recorded"}</small></span></button>)}{!loading&&filteredVehicles.length===0&&<div className="siteEmpty">No vehicle files found. Try another search or refresh the records.</div>}</div>
      </aside>
      <div className="vehicleCardsDetail">
        {!selectedVehicle ? <div className="siteEmpty">{loading ? "Loading vehicle files..." : "Select a PTC ID to open its complete history file."}</div> : <>
          <div className="vehicleFileHeader"><div><span className="eyebrow dark">VEHICLE HISTORY FILE</span><h2>PTC ID {selectedVehicle.ptc}</h2><p>{selectedVehicle.type || "Vehicle / Equipment"} · {[...selectedVehicle.sites].join(", ") || "Site not recorded"}</p></div><div className="vehicleFileActions"><button className="secondaryBtn" onClick={exportExcel}><Download size={15}/> Excel</button><button className="primaryBtn siteSave" onClick={exportPdf}><Printer size={15}/> PDF</button></div></div>
          <div className="vehicleFileStats"><article><small>Daily Maintenance</small><b>{counts.daily}</b></article><article><small>Breakdown Events</small><b>{counts.breakdown}</b></article><article><small>Vehicle IN / OUT</small><b>{counts.visits}</b></article><article><small>Parts Events</small><b>{counts.parts}</b></article><article><small>Known Cost</small><b>{money(counts.cost)}</b></article></div>
          <div className="vehicleHistoryFilters"><label>From date<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To date<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><button className="secondaryBtn" onClick={()=>{setFrom("");setTo("");}}><X size={14}/> Clear dates</button><span>{filteredTimeline.length} history record(s)</span></div>
          <div className="vehicleTimeline">{filteredTimeline.map(r=><article className="vehicleTimelineItem" key={r.id}><div className="vehicleTimelineRail"><span className={"vehicleTimelineIcon "+(r.category==="Breakdown"?"breakdown":r.category.includes("Parts")?"parts":r.category==="Daily Maintenance"?"maintenance":"vehicle")}>{r.category==="Breakdown"?<AlertTriangle size={16}/>:r.category.includes("Parts")?<Package size={16}/>:r.category==="Daily Maintenance"?<Wrench size={16}/>:r.category.includes("Preventive")?<CalendarDays size={16}/>:<CarFront size={16}/>}</span></div><div className="vehicleTimelineBody"><div className="vehicleTimelineTop"><div><small>{r.category} · {r.site}</small><h3>{r.title}</h3></div><time>{r.date ? formatDateTime(r.date) : "—"}</time></div>{r.description&&<p>{r.description}</p>}<div className="vehicleTimelineMeta">{r.status&&<span>{r.status}</span>}{r.mechanic&&<span>Mechanic: {r.mechanic}</span>}{r.quantity&&<span>Qty: {r.quantity}</span>}{r.cost!=="—"&&<span>Cost: {r.cost}</span>}{r.reference&&<span>Ref: {r.reference}</span>}{r.supplier&&<span>Supplier: {r.supplier}</span>}<span>Source: {r.source}</span></div></div></article>)}{filteredTimeline.length===0&&<div className="siteEmpty">No history found for this PTC ID in the selected date range.</div>}</div>
        </>}
      </div>
    </div>
    <div className="siteFootnote">Vehicle Cards are read-only. They display existing records from Daily Maintenance, Breakdown Management, Vehicle IN/OUT, Parts & Services and Preventive Maintenance. No duplicate entries are created and no existing operational records are changed.</div>
  </section>;
}
