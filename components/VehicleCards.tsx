"use client";

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/date-format";
import { Search, RefreshCw, Download, FileText, CarFront, Truck, BusFront, Container, Tractor, Wrench, AlertTriangle, Package, CalendarDays, X, Printer } from "lucide-react";

type Profile = { user_id: string; role: "admin" | "supervisor" | "manager" | "project_manager" };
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

function VehicleCategoryIcon({ type }: { type: string }) {
  const value = norm(type);
  if (value.includes("TRAILER")) return <Container size={17}/>;
  if (value.includes("BUS")) return <BusFront size={17}/>;
  if (value.includes("TRACTOR") || value.includes("EXCAVATOR") || value.includes("LOADER") || value.includes("EQUIPMENT")) return <Tractor size={17}/>;
  if (value.includes("TRUCK") || value.includes("RECOVERY") || value.includes("CRANE")) return <Truck size={17}/>;
  return <CarFront size={17}/>;
}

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
  const [maintenance, setMaintenance] = useState<AnyRow[]>([]);
  const [breakdownHistory, setBreakdownHistory] = useState<AnyRow[]>([]);
  const [assets, setAssets] = useState<AnyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [siteFilter, setSiteFilter] = useState("all");
  const [selected, setSelected] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [historyType, setHistoryType] = useState<"all" | "maintenance" | "breakdown">("all");

  async function load() {
    if (!supabase || profile.role !== "admin") return;
    setLoading(true); setError(""); setNotice("");
    try {
      const [assetRows, historyRows, breakdownRows] = await Promise.all([fetchAll("ptc_assets"), fetchAll("maintenance_history"), fetchAll("breakdown_jobs")]);
      const m = historyRows.filter(row => row.source_sheet === "Daily Maintenance");
      const b = breakdownRows.filter(row => norm(row.ptc_id));
      setAssets(assetRows.filter(row => norm(row.ptc_id)));
      setMaintenance(m);
      setBreakdownHistory(b);
      if (!selected) {
        const first = assetRows.map(x => norm(x.ptc_id)).find(Boolean) || m.map(x => norm(x.ptc_id)).find(Boolean) || b.map(x => norm(x.ptc_id)).find(Boolean);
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
    const map = new Map<string, { ptc: string; type: string; name: string; plate: string; chassis: string; sites: Set<string>; asset: AnyRow | null }>();
    // Historical imports sometimes contain only a numeric ID (123), while the asset master has TR-123.
    // Resolve it only when exactly one asset has that numeric suffix, so different categories never merge.
    const assetsBySuffix = new Map<string, string[]>();
    assets.forEach(asset => {
      const id = String(asset.ptc_id || "").trim();
      const match = id.match(/^[A-Z]+-(\d+)$/i);
      if (match) assetsBySuffix.set(match[1], [...(assetsBySuffix.get(match[1]) || []), id]);
    });
    const canonicalPtc = (value: any) => {
      const raw = String(value ?? "").trim();
      if (/^\d+$/.test(raw)) {
        const matches = assetsBySuffix.get(raw) || [];
        if (matches.length === 1) return matches[0];
      }
      return raw;
    };
    const add = (row: AnyRow, ptcValue: any, typeValue: any, siteId: any, fallbackSite = "") => {
      const canonical = canonicalPtc(ptcValue);
      const key = norm(canonical); if (!key) return;
      const current = map.get(key) || { ptc: canonical, type: "", name: "", plate: "", chassis: "", sites: new Set<string>(), asset: null };
      if (!current.type && typeValue) current.type = String(typeValue);
      if (!current.name && row.asset_name) current.name = String(row.asset_name);
      if (!current.plate && row.registration_number) current.plate = String(row.registration_number);
      if (!current.chassis && row.chassis_number) current.chassis = String(row.chassis_number);
      const name = siteName(siteId, fallbackSite);
      if (name && name !== "Unknown site") current.sites.add(name);
      if (!current.asset && row.asset_name) current.asset = row;
      map.set(key, current);
    };
    assets.forEach(r => add(r, r.ptc_id, r.asset_type || r.fleet_category || r.vehicle_category, r.site_id, r.site_name));
    maintenance.forEach(r => add(r, r.ptc_id, r.vehicle_type || r.vehicle_number, r.site_id, r.source_site));
    breakdownHistory.forEach(r => add(r, r.ptc_id, r.vehicle_type, r.site_id, r.source_site));
    return [...map.values()].sort((a, b) => a.ptc.localeCompare(b.ptc, undefined, { numeric: true }));
  }, [assets, maintenance, breakdownHistory, sites]);

  const filteredVehicles = useMemo(() => vehicleKeys.filter(v => {
    const q = search.trim().toLowerCase();
    const hit = !q || [v.ptc, v.type, v.name, ...v.sites].some(x => String(x || "").toLowerCase().includes(q));
    const siteHit = siteFilter === "all" || v.sites.has(siteFilter);
    return hit && siteHit;
  }), [vehicleKeys, search, siteFilter]);

  const selectedVehicle = vehicleKeys.find(v => norm(v.ptc) === selected) || null;

  const timeline = useMemo(() => {
    if (!selected) return [];
    // Match historical numeric PTC IDs to a prefixed fleet ID only when unique.
    const matchesPtc = (value: any) => {
      const raw = String(value ?? "").trim();
      if (norm(raw) === selected) return true;
      if (!/^\d+$/.test(raw)) return false;
      const matches = assets.filter(asset => {
        const match = String(asset.ptc_id || "").trim().match(/^[A-Z]+-(\d+)$/i);
        return match?.[1] === raw;
      });
      return matches.length === 1 && norm(matches[0].ptc_id) === selected;
    };
    const dailyItems = maintenance.filter(r => matchesPtc(r.ptc_id)).map(r => {
      const details = Array.isArray(r.work_details) ? r.work_details : [];
      // Work title and mechanic are already shown separately on the card; keep only supplementary detail here.
      const detailText = details.map((d: any) => [
        d.quantity ? [d.quantity, d.unit].filter(Boolean).join(" ") : "",
        d.reference_number,
        d.remarks
      ].filter(Boolean).join(" · ")).filter(Boolean);
      const isBreakdown = r.work_type === "Breakdown";
      const title = r.work_description || r.work_spare_parts || "Maintenance work";
      const descriptionParts = [
        r.work_spare_parts,
        r.parts,
        ...detailText,
        r.remark,
        isBreakdown ? "Breakdown date: " + (r.breakdown_date || r.maintenance_date || "—") : "",
        isBreakdown ? "Work completed: " + (r.work_completed_date || "Pending") : ""
      ];
      const seenDescription = new Set<string>();
      const description = descriptionParts.filter((value: any) => {
        const text = String(value ?? "").trim();
        const key = text.toLocaleLowerCase();
        if (!text || key === String(title).trim().toLocaleLowerCase() || key === String(r.mechanic_name || "").trim().toLocaleLowerCase() || seenDescription.has(key)) return false;
        seenDescription.add(key);
        return true;
      }).join(" · ");
      return {
        id: "daily-" + r.id,
        date: isBreakdown ? (r.breakdown_date || r.maintenance_date || r.created_at) : (r.maintenance_date || r.created_at),
        category: isBreakdown ? "Breakdown Repair" : "Daily Maintenance",
        title,
        description,
        site: siteName(r.site_id, r.source_site),
        status: isBreakdown ? (r.work_completed_date ? "Completed" : "Open") : "Recorded",
        mechanic: r.mechanic_name || "",
        quantity: r.quantity !== null && r.quantity !== undefined ? [r.quantity, r.unit].filter(Boolean).join(" ") : "",
        cost: money(r.price),
        reference: r.work_reference || r.ref_number || "",
        supplier: "",
        source: "Daily Maintenance"
      } as TimelineItem;
    });
    const legacyBreakdownItems = breakdownHistory.filter(r => matchesPtc(r.ptc_id)).map(r => {
      const cleanComplaint = String(r.complaint || "").replace(/^Summary:\s*/m, "").replace(/^Fault type:\s*/m, "").trim();
      return {
      id: "breakdown-" + r.id,
      date: r.reported_date || r.entry_time_text || r.created_at || "",
      category: "Breakdown Repair",
      title: cleanComplaint || "Breakdown reported",
      description: [
        r.entry_time_text ? "Entry time: " + formatDateTime(r.entry_time_text) : "",
        r.completed_time_text ? "Completed time: " + formatDateTime(r.completed_time_text) : "",
        r.remarks ? "Remarks: " + r.remarks : "",

      ].filter(Boolean).join("  |  "),
      site: siteName(r.site_id, r.source_site).replace(/\\b\\w/g, (letter: string) => letter.toUpperCase()),
      status: r.status || "Recorded",
      mechanic: r.assigned_to || "",
      quantity: "",
      cost: "—",
      reference: r.vehicle_visit_id || r.source_vehicle_visit_id || "",
      supplier: "",
      source: r.source_file || "Breakdown Management"
    } as TimelineItem;
    });
    return [...dailyItems, ...legacyBreakdownItems].sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
  }, [selected, maintenance, breakdownHistory, sites, assets]);

  const dateFilteredTimeline = useMemo(() => timeline.filter(r => {
    const d = r.date ? String(r.date).slice(0, 10) : "";
    return (!from || d >= from) && (!to || d <= to);
  }), [timeline, from, to]);

  const filteredTimeline = useMemo(() => dateFilteredTimeline.filter(r =>
    historyType === "all" ||
    (historyType === "maintenance" && r.category === "Daily Maintenance") ||
    (historyType === "breakdown" && r.category === "Breakdown Repair")
  ), [dateFilteredTimeline, historyType]);

  const counts = useMemo(() => ({
    daily: dateFilteredTimeline.filter(x => x.category === "Daily Maintenance").length,
    breakdown: dateFilteredTimeline.filter(x => x.category === "Breakdown Repair").length,
    cost: maintenance.filter(r => norm(r.ptc_id) === selected).reduce((sum, r) => sum + Number(r.price || 0), 0)
  }), [dateFilteredTimeline, maintenance, selected]);

  function exportExcel() {
    const reportType = historyType === "maintenance" ? "Maintenance Only" : historyType === "breakdown" ? "Breakdown Only" : "All History";
    const reportMaintenance = filteredTimeline.filter(r => r.category === "Daily Maintenance").length;
    const reportBreakdowns = filteredTimeline.filter(r => r.category === "Breakdown Repair").length;
    const summary = [{ "PTC ID": selectedVehicle?.ptc || selected, "Vehicle Type": selectedVehicle?.type || "", "Plate Number": selectedVehicle?.plate || "", "Chassis Number": selectedVehicle?.chassis || "", "Sites": [...(selectedVehicle?.sites || [])].join(", "), "Report Filter": reportType, "Records Included": filteredTimeline.length, "Maintenance Entries Included": reportMaintenance, "Breakdown Events Included": reportBreakdowns, "Known Cost (AED)": counts.cost }];
    const historyRows = filteredTimeline.map(r => ({ Date: r.date ? formatDateTime(r.date) : "—", Category: r.category, Title: r.title, Description: r.description, Site: r.site, Status: r.status, Mechanic: r.mechanic, Quantity: r.quantity, Cost: r.cost }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), "Vehicle Summary");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(historyRows), "Filtered History");
    XLSX.writeFile(wb, "PTC_Vehicle_" + (selectedVehicle?.ptc || selected).replace(/[^a-z0-9_-]/gi, "_") + "_History.xlsx");
    setNotice("Excel history exported.");
  }

  function exportPdf() {
    const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const reportType = historyType === "maintenance" ? "Maintenance Only" : historyType === "breakdown" ? "Breakdown Only" : "All History";
    const reportMaintenance = filteredTimeline.filter(r => r.category === "Daily Maintenance").length;
    const reportBreakdowns = filteredTimeline.filter(r => r.category === "Breakdown Repair").length;
    const rows = filteredTimeline.map(r => "<tr><td>" + esc(r.date ? formatDateTime(r.date) : "—") + "</td><td>" + esc(r.category) + "</td><td>" + esc(r.title) + "</td><td>" + esc(r.description) + "</td><td>" + esc(r.site) + "</td><td>" + esc(r.status) + "</td><td>" + esc(r.mechanic) + "</td><td>" + esc(r.cost) + "</td></tr>").join("");
    const w = window.open("", "_blank");
    if (!w) { setError("Please allow pop-ups to create the printable PDF report."); return; }
    w.document.write("<!doctype html><html><head><title>Vehicle History - " + esc(selected) + "</title><style>body{font:12px Arial,sans-serif;color:#172b3a;padding:24px}h1{margin:0 0 6px}p{color:#526475}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #d8e0e8;padding:7px;text-align:left;vertical-align:top}th{background:#edf2f7}tr{page-break-inside:avoid}@media print{body{padding:8mm}}</style></head><body><h1>PTC Vehicle History — " + esc(selectedVehicle?.ptc || selected) + "</h1><p>Plate Number: " + esc(selectedVehicle?.plate || "—") + " · Chassis Number: " + esc(selectedVehicle?.chassis || "—") + " · Vehicle Type: " + esc(selectedVehicle?.type || "—") + "</p><p>" + esc([...(selectedVehicle?.sites || [])].join(", ")) + "</p><p>Report type: " + esc(reportType) + "</p><p>Report period: " + esc(from || "All dates") + " to " + esc(to || "Present") + "</p><p>Records included: " + filteredTimeline.length + (historyType === "maintenance" ? " · Maintenance entries: " + reportMaintenance : historyType === "breakdown" ? " · Breakdown repairs: " + reportBreakdowns : " · Maintenance entries: " + reportMaintenance + " · Breakdown repairs: " + reportBreakdowns) + "</p><table><thead><tr><th>Date</th><th>Category</th><th>Work / Event</th><th>Details</th><th>Site</th><th>Status</th><th>Mechanic</th><th>Cost</th></tr></thead><tbody>" + rows + "</tbody></table><script>window.onload=()=>window.print()</script></body></html>");
    w.document.close();
  }

  if (profile.role !== "admin") return null;

  return <section className="sitePage vehicleCardsPage">
    <div className="siteIntro"><div><span className="eyebrow dark">ADMIN · VEHICLE WORK RECORDS</span><h1>Vehicle Work History</h1><p>Search a PTC ID to view only the work entries saved through Daily Maintenance, plus the full imported Breakdown Management history, including reported, entry and completion details.</p></div><div className="siteActions"><button className="refreshBtn" onClick={() => void load()} disabled={loading}><RefreshCw size={16}/> Refresh history</button></div></div>
    {error && <div className="siteError">{error}</div>}{notice && <div className="siteSuccess">{notice}</div>}
    <div className="vehicleCardsLayout">
      <aside className="vehicleCardsDirectory">
        <div className="vehicleCardsDirectoryHead"><b>Vehicle Records</b><span>{filteredVehicles.length} Vehicles</span></div>
        <div className="vehicleCardsSearch"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search vehicle ID..."/></div>
        <select className="vehicleCardsSiteFilter" value={siteFilter} onChange={e=>setSiteFilter(e.target.value)}><option value="all">All sites</option>{sites.map(s=><option key={s.id} value={s.name}>{s.name}</option>)}</select>
        <div className="vehicleCardsList">{filteredVehicles.map(v=><button type="button" key={norm(v.ptc)} className={selected===norm(v.ptc)?"vehicleFileCard active":"vehicleFileCard"} onClick={()=>{setSelected(norm(v.ptc));setFrom("");setTo("");setHistoryType("all");setNotice("");}}><span className="vehicleFileIcon"><VehicleCategoryIcon type={v.type}/></span><span className="vehicleFileText"><b>{v.ptc}</b><small className="vehicleFileType">{v.name || v.type || "Vehicle / Equipment"}</small><small className="vehicleFileSite">{[...v.sites].join(", ") || "Site not assigned in asset master"}</small></span></button>)}{!loading&&filteredVehicles.length===0&&<div className="siteEmpty">No vehicle files found. Try another search or refresh the records.</div>}</div>
      </aside>
      <div className="vehicleCardsDetail">
        {!selectedVehicle ? <div className="siteEmpty">{loading ? "Loading vehicle files..." : "Select a PTC ID to open its complete history file."}</div> : <>
          <div className="vehicleFileHeader"><div className="vehicleFileIdentity"><span className="eyebrow dark">VEHICLE PROFILE · WORK HISTORY</span><h2>{selectedVehicle.ptc}</h2><p className="vehicleAssetName">{display(selectedVehicle.name || selectedVehicle.type)}</p><div className="vehicleAssetMeta"><span><small>Plate Number</small><b>{display(selectedVehicle.plate)}</b></span><span><small>Chassis Number</small><b>{display(selectedVehicle.chassis)}</b></span><span><small>Vehicle Type</small><b>{display(selectedVehicle.type)}</b></span></div><p className="vehicleAssetSite">{[...selectedVehicle.sites].join(", ") || "Site not assigned in asset master"}</p></div><div className="vehicleFileActions"><button className="secondaryBtn" onClick={exportExcel}><Download size={15}/> Excel</button><button className="primaryBtn siteSave" onClick={exportPdf}><Printer size={15}/> PDF</button></div></div>
          <div className="vehicleFileStats"><article><small>Maintenance Entries</small><b>{counts.daily}</b><span>Routine work records</span></article><article><small>Breakdown Repairs</small><b>{counts.breakdown}</b><span>Repair history records</span></article><article><small>Known Cost</small><b>{money(counts.cost)}</b><span>Recorded maintenance cost</span></article></div>
          <div className="vehicleHistoryFilters"><label>From date<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To date<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><button className="secondaryBtn" onClick={()=>{setFrom("");setTo("");}}><X size={14}/> Clear dates</button><span>{filteredTimeline.length} history record(s)</span></div>
          <div className="vehicleHistoryTypeFilters" role="group" aria-label="Filter work history">
            <button type="button" className={historyType==="all"?"active":""} onClick={()=>setHistoryType("all")}>All History <b>{dateFilteredTimeline.length}</b></button>
            <button type="button" className={historyType==="maintenance"?"active":""} onClick={()=>setHistoryType("maintenance")}>Maintenance Only <b>{counts.daily}</b></button>
            <button type="button" className={historyType==="breakdown"?"active":""} onClick={()=>setHistoryType("breakdown")}>Breakdown Only <b>{counts.breakdown}</b></button>
          </div>
          <div className="vehicleTimeline">{filteredTimeline.map(r=><article className="vehicleTimelineItem" key={r.id}><div className="vehicleTimelineRail"><span className={"vehicleTimelineIcon "+(r.category==="Breakdown Repair"?"breakdown":false?"parts":r.category==="Daily Maintenance"?"maintenance":"vehicle")}>{r.category==="Breakdown Repair"?<AlertTriangle size={16}/>:r.category.includes("Parts")?<Package size={16}/>:r.category==="Daily Maintenance"?<Wrench size={16}/>:r.category.includes("Preventive")?<CalendarDays size={16}/>:<CarFront size={16}/>}</span></div><div className="vehicleTimelineBody"><div className="vehicleTimelineTop"><div><small>{r.category} · {r.site}</small><h3>{r.title}</h3></div><time>{r.date ? formatDateTime(r.date) : "—"}</time></div>{r.description&&<p>{r.description}</p>}<div className="vehicleTimelineMeta">{r.status&&<span>{r.status}</span>}{r.mechanic&&<span>Mechanic: {r.mechanic}</span>}{r.quantity&&<span>Qty: {r.quantity}</span>}{r.cost!=="—"&&<span>Cost: {r.cost}</span>}{r.reference&&<span>Ref: {r.reference}</span>}{r.supplier&&<span>Supplier: {r.supplier}</span>}<span>Source: {r.source}</span></div></div></article>)}{filteredTimeline.length===0&&<div className="siteEmpty">No history found for this PTC ID in the selected date range.</div>}</div>
        </>}
      </div>
    </div>
    <div className="siteFootnote">Vehicle files are grouped by the official fleet ID from PTC Assets. Numeric-only historical IDs are matched to a full fleet ID only when the match is unique.</div>
  </section>;
}
