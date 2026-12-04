"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import DateInput from "@/components/DateInput";
import { CalendarDays, Plus, Trash2, Save, History } from "lucide-react";

type Profile = { user_id: string; role: "admin" | "supervisor" | "storekeeper" | "manager"; site_id: string | null; full_name?: string };
type Site = { id: string; name: string; is_active: boolean };
type WorkLine = { work: string; mechanic: string; unit: string; quantity: string; reference: string; remarks: string };
const blankLine = (): WorkLine => ({ work: "", mechanic: "", unit: "Pcs", quantity: "", reference: "", remarks: "" });
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-"); };

export default function GeneralMaintenance({ profile, sites, onNavigate }: { profile: Profile; sites: Site[]; onNavigate: (section: string) => void }) {
  const [assignedSiteName, setAssignedSiteName] = useState("");
  const [date, setDate] = useState(today());
  const [siteId, setSiteId] = useState(profile.site_id || "");
  const [ptcId, setPtcId] = useState("");
  const [vehicleType, setVehicleType] = useState("");
  const [overallWork, setOverallWork] = useState("");
  const [remark, setRemark] = useState("");
  const [lines, setLines] = useState<WorkLine[]>([blankLine()]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const isAdmin = profile.role === "admin";
  const activeSites = useMemo(() => sites.filter(s => s.is_active), [sites]);
  const selectedSite = sites.find(s => s.id === siteId);
  useEffect(() => { if (!isAdmin && profile.site_id && supabase) { void supabase.from("sites").select("name").eq("id", profile.site_id).maybeSingle().then(({data}) => setAssignedSiteName(data?.name || "")); } }, [isAdmin, profile.site_id]);
  const updateLine = (index: number, patch: Partial<WorkLine>) => setLines(current => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !["admin", "supervisor"].includes(profile.role)) return;
    setSaving(true); setNotice(""); setError("");
    try {
      if (!siteId) throw new Error("Select a site.");
      if (!ptcId.trim()) throw new Error("Enter the PTC ID.");
      if (!vehicleType.trim()) throw new Error("Enter the vehicle or equipment type.");
      if (!lines.length || lines.some(x => !x.work.trim() || !x.mechanic.trim())) throw new Error("Each work entry needs Work Description and Mechanic Name.");
      const payload = lines.map((line, index) => ({
        maintenance_date: date,
        ptc_id: ptcId.trim(),
        vehicle_number: vehicleType.trim(),
        vehicle_type: vehicleType.trim(),
        site_id: siteId,
        source_site: selectedSite?.name || assignedSiteName || "",
        work_spare_parts: line.work.trim(),
        work_description: line.work.trim(),
        unit: line.unit.trim() || null,
        quantity: line.quantity.trim() ? Number(line.quantity) : null,
        mechanic_name: line.mechanic.trim(),
        ref_number: null,
        work_reference: line.reference.trim() || null,
        remark: [overallWork.trim() ? "Overall work: " + overallWork.trim() : "", line.remarks.trim()].filter(Boolean).join(" | ") || remark.trim() || null,
        source_sheet: "Daily Maintenance",
        source_file: "PTC Garage App",
        created_by: profile.user_id,
        work_details: [{ work_done: line.work.trim(), name: line.mechanic.trim(), unit: line.unit.trim(), quantity: line.quantity.trim(), reference_number: line.reference.trim(), remarks: line.remarks.trim() }],
      }));
      const { error: insertError } = await supabase.from("maintenance_history").insert(payload);
      if (insertError) throw insertError;
      setNotice(payload.length + " Daily Maintenance work entr" + (payload.length === 1 ? "y" : "ies") + " saved successfully. Records are now visible in Maintenance History.");
      setDate(today()); setPtcId(""); setVehicleType(""); setOverallWork(""); setRemark(""); setLines([blankLine()]);
    } catch (e: any) {
      setError(e?.message || "Could not save Daily Maintenance records.");
    } finally { setSaving(false); }
  }
  return <section className="sitePage">
    <div className="siteIntro"><div><span className="eyebrow dark">WORKSHOP & MAINTENANCE</span><h1>Daily Maintenance</h1><p>Record routine repairs and maintenance separately from Breakdown Management. Each work line is saved as its own history record.</p></div><div className="siteActions"><button className="secondaryBtn" type="button" onClick={() => onNavigate("maintenance-history")}><History size={16}/> Maintenance History</button></div></div>
    {notice && <div className="siteSuccess">{notice}</div>}
    {error && <div className="siteError">{error}</div>}
    <div className="siteFormCard">
      <div className="siteFormTitle"><div className="siteIcon"><CalendarDays size={20}/></div><div><h3>New Daily Maintenance Entry</h3><p>This form does not create a Breakdown job or change Vehicle IN / OUT status.</p></div></div>
      <form className="siteForm" onSubmit={save}>
        <div className="siteFields">
          <label>Maintenance Date<DateInput value={date} onChange={setDate} required/></label>
          {isAdmin ? <label>Site<select value={siteId} onChange={e=>setSiteId(e.target.value)} required><option value="">Select site</option>{activeSites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label> : <label>Assigned Site<input value={selectedSite?.name || assignedSiteName || "Assigned site"} readOnly/></label>}
          <label>PTC ID<input value={ptcId} onChange={e=>setPtcId(e.target.value)} placeholder="Enter PTC ID" required/></label>
          <label>Vehicle / Equipment Type<input value={vehicleType} onChange={e=>setVehicleType(e.target.value)} placeholder="e.g. Truck, Trailer, Excavator" required/></label>
          <label className="siteAddress">Overall Work Description<input value={overallWork} onChange={e=>setOverallWork(e.target.value)} placeholder="Optional summary of this maintenance visit"/></label>
          <label className="siteAddress">General Remarks<input value={remark} onChange={e=>setRemark(e.target.value)} placeholder="Optional remarks"/></label>
        </div>
        <div className="workTeamHeading"><div><b>Work entries</b><p className="workEntryHint">Add separate rows for multiple jobs, mechanics, units or references.</p></div><button type="button" className="secondaryBtn" onClick={()=>setLines(current=>[...current,blankLine()])}><Plus size={15}/> Add work entry</button></div>
        {lines.map((line,index)=><div className="workTeamRow" key={index}>
          <label>Work / Spare Parts Description<input value={line.work} onChange={e=>updateLine(index,{work:e.target.value})} placeholder="Describe maintenance work" required/></label>
          <label>Mechanic Name(s)<input value={line.mechanic} onChange={e=>updateLine(index,{mechanic:e.target.value})} placeholder="Mechanic name" required/></label>
          <div className="workEntryExtras">
            <label>Unit<input value={line.unit} onChange={e=>updateLine(index,{unit:e.target.value})} placeholder="Pcs / Set / Litre"/></label>
            <label>Quantity<input type="number" min="0" step="any" value={line.quantity} onChange={e=>updateLine(index,{quantity:e.target.value})} placeholder="Optional"/></label>
            <label>Reference Number<input value={line.reference} onChange={e=>updateLine(index,{reference:e.target.value})} placeholder="Optional"/></label>
            <label>Work Remarks<input value={line.remarks} onChange={e=>updateLine(index,{remarks:e.target.value})} placeholder="Optional"/></label>
          </div>
          {lines.length>1 && <button type="button" className="iconAction deactivate" onClick={()=>setLines(current=>current.filter((_,i)=>i!==index))}><Trash2 size={14}/> Remove entry</button>}
        </div>)}
        <div className="siteFormActions"><button className="primaryBtn siteSave" disabled={saving}>{saving ? "Saving entries..." : "Save Daily Maintenance"} <Save size={16}/></button></div>
      </form>
    </div>
    <div className="siteFootnote">Daily Maintenance entries are stored in Maintenance History and remain separate from Breakdown jobs. Existing records are not modified.</div>
  </section>;
}
