"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/date-format";
import DateInput from "@/components/DateInput";
import { Plus, RefreshCw, Search, Download, FileSpreadsheet, Truck, CircleCheck, Clock3, Pencil, X, Save, PackageCheck } from "lucide-react";

type Site = { id: string; name: string; is_active: boolean };
type Profile = { user_id: string; full_name: string; role: string };
type ItemDraft = { brand: string; tyre_type: string; quantity: string; unit_price: string };
type Invoice = { id: string; supplier_company: string; invoice_number: string; invoice_date: string; received_date: string; remarks: string | null; created_at: string; items: any[] };
type Fitting = { id: string; invoice_id: string; invoice_item_id: string; tyre_serial_number: string; ptc_id: string; site_id: string; fitting_date: string; remarks: string | null; brand?: string; tyre_type?: string; invoice_number?: string; supplier_company?: string; site_name?: string };

const blankItem = (): ItemDraft => ({ brand: "", tyre_type: "", quantity: "1", unit_price: "" });
const today = () => new Date().toISOString().slice(0, 10);

export default function TyreManagement({ profile, sites }: { profile: Profile; sites: Site[] }) {
  const [tab, setTab] = useState<"invoices" | "fitting" | "reports">("invoices");
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [fittings, setFittings] = useState<Fitting[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [invoiceForm, setInvoiceForm] = useState({ supplier_company: "", invoice_number: "", invoice_date: today(), received_date: today(), remarks: "" });
  const [items, setItems] = useState<ItemDraft[]>([blankItem()]);
  const [fitForm, setFitForm] = useState({ invoice_item_id: "", tyre_serial_number: "", ptc_id: "", site_id: "", fitting_date: today(), remarks: "" });
  const [editingInvoice, setEditingInvoice] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true); setMessage("");
    const [inv, fit] = await Promise.all([
      supabase.from("tyre_invoices").select("*,tyre_invoice_items(*)").order("invoice_date", { ascending: false }),
      supabase.from("tyre_fittings").select("*").order("fitting_date", { ascending: false })
    ]);
    if (inv.error || fit.error) setMessage("Could not load tyre records: " + (inv.error?.message || fit.error?.message));
    const siteMap = new Map(sites.map(s => [s.id, s.name]));
    const itemMap = new Map<string, any>();
    (inv.data || []).forEach((invoice: any) => (invoice.tyre_invoice_items || []).forEach((item: any) => itemMap.set(item.id, { ...item, invoice })));
    setInvoices((inv.data || []) as Invoice[]);
    setFittings((fit.data || []).map((row: any) => {
      const item = itemMap.get(row.invoice_item_id);
      return { ...row, brand: item?.brand, tyre_type: item?.tyre_type, invoice_number: item?.invoice?.invoice_number, supplier_company: item?.invoice?.supplier_company, site_name: siteMap.get(row.site_id) || "—" };
    }) as Fitting[]);
    setLoading(false);
  }, [sites]);

  useEffect(() => { void load(); }, [load]);

  const itemStats = useMemo(() => {
    const map = new Map<string, { total: number; fitted: number; item: any }>();
    invoices.forEach(invoice => (invoice.items || []).forEach(item => {
      const fitted = fittings.filter(f => f.invoice_item_id === item.id).length;
      map.set(item.id, { total: Number(item.quantity || 0), fitted, item });
    }));
    return map;
  }, [invoices, fittings]);

  const totalReceived = [...itemStats.values()].reduce((n, x) => n + x.total, 0);
  const totalFitted = [...itemStats.values()].reduce((n, x) => n + x.fitted, 0);
  const pending = Math.max(0, totalReceived - totalFitted);
  const filteredInvoices = invoices.filter(invoice => [invoice.invoice_number, invoice.supplier_company, ...(invoice.items || []).flatMap((x: any) => [x.brand, x.tyre_type])].some(v => String(v || "").toLowerCase().includes(search.toLowerCase())));
  const selectableItems = invoices.flatMap(invoice => (invoice.items || []).map(item => ({ ...item, invoice, remaining: Math.max(0, Number(item.quantity || 0) - fittings.filter(f => f.invoice_item_id === item.id).length) }))).filter(item => item.remaining > 0);

  async function createInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const clean = items.filter(x => x.brand.trim() && x.tyre_type.trim() && Number(x.quantity) > 0);
    if (!invoiceForm.supplier_company.trim() || !invoiceForm.invoice_number.trim() || !clean.length) { setMessage("Enter supplier, invoice number and at least one complete tyre item."); return; }
    setSaving(true); setMessage("");
    const { data: invoice, error } = await supabase.from("tyre_invoices").insert({ ...invoiceForm, supplier_company: invoiceForm.supplier_company.trim(), invoice_number: invoiceForm.invoice_number.trim(), remarks: invoiceForm.remarks.trim() || null, created_by: profile.user_id }).select().single();
    if (error || !invoice) setMessage("Could not save invoice: " + (error?.message || "No invoice returned."));
    else {
      const { error: itemError } = await supabase.from("tyre_invoice_items").insert(clean.map(x => ({ invoice_id: invoice.id, brand: x.brand.trim(), tyre_type: x.tyre_type.trim(), quantity: Number(x.quantity), unit_price: x.unit_price ? Number(x.unit_price) : null })));
      if (itemError) { setMessage("Invoice saved, but tyre items failed: " + itemError.message); }
      else { setMessage("Invoice and tyre items saved successfully."); setInvoiceForm({ supplier_company: "", invoice_number: "", invoice_date: today(), received_date: today(), remarks: "" }); setItems([blankItem()]); await load(); }
    }
    setSaving(false);
  }

  async function addFitting(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (!fitForm.invoice_item_id || !fitForm.tyre_serial_number.trim() || !fitForm.ptc_id.trim() || !fitForm.site_id) { setMessage("Select an invoice item and enter tyre serial number, PTC ID and site."); return; }
    setSaving(true); setMessage("");
    const selectedItem = invoices.flatMap(invoice => (invoice.items || []).map((item: any) => ({ ...item, invoice_id: invoice.id }))).find(item => item.id === fitForm.invoice_item_id);
    if (!selectedItem) { setMessage("Selected invoice item could not be found. Refresh and try again."); setSaving(false); return; }
    const { error } = await supabase.from("tyre_fittings").insert({ ...fitForm, invoice_id: selectedItem.invoice_id, tyre_serial_number: fitForm.tyre_serial_number.trim(), ptc_id: fitForm.ptc_id.trim(), remarks: fitForm.remarks.trim() || null, created_by: profile.user_id });
    if (error) setMessage("Could not save fitting: " + error.message);
    else { setMessage("Tyre fitting saved successfully."); setFitForm({ invoice_item_id: "", tyre_serial_number: "", ptc_id: "", site_id: "", fitting_date: today(), remarks: "" }); await load(); }
    setSaving(false);
  }

  async function saveInvoiceEdit(id: string) {
    if (!supabase) return;
    setSaving(true);
    const { error } = await supabase.from("tyre_invoices").update({ supplier_company: editDraft.supplier_company, invoice_number: editDraft.invoice_number, invoice_date: editDraft.invoice_date, received_date: editDraft.received_date, remarks: editDraft.remarks || null }).eq("id", id);
    setMessage(error ? "Could not update invoice: " + error.message : "Invoice details updated.");
    setEditingInvoice(null); setSaving(false); if (!error) await load();
  }

  function exportRows(rows: Fitting[], fileName: string) {
    const headers = ["Supplier Company", "Invoice Number", "Brand", "Tyre Type", "Tyre Serial Number", "PTC ID", "Site", "Fitting Date", "Remarks"];
    const csv = [headers, ...rows.map(r => [r.supplier_company, r.invoice_number, r.brand, r.tyre_type, r.tyre_serial_number, r.ptc_id, r.site_name, r.fitting_date, r.remarks])].map(row => row.map(v => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = fileName; a.click(); URL.revokeObjectURL(url);
  }

  const completedInvoiceIds = invoices.filter(invoice => (invoice.items || []).length > 0 && (invoice.items || []).every((item: any) => fittings.filter(f => f.invoice_item_id === item.id).length >= Number(item.quantity || 0))).map(x => x.id);
  const invoiceRows = filteredInvoices.map(invoice => {
    const total = (invoice.items || []).reduce((n: number, item: any) => n + Number(item.quantity || 0), 0);
    const fitted = (invoice.items || []).reduce((n: number, item: any) => n + fittings.filter(f => f.invoice_item_id === item.id).length, 0);
    return { invoice, total, fitted, remaining: Math.max(0, total - fitted), complete: total > 0 && fitted >= total };
  });

  return <section className="sitePage tyrePage">
    <div className="siteIntro"><div><span className="eyebrow dark">FLEET OPERATIONS · TYRE REGISTER</span><h1>Tyre Management</h1><p>Track supplier invoices, tyre quantities and each tyre fitted to a PTC vehicle.</p></div><button className="refreshBtn" onClick={() => void load()}><RefreshCw size={16}/> Refresh</button></div>
    <div className="tyreMetrics">
      <article><span><Truck size={17}/> Total tyres received</span><strong>{totalReceived}</strong><small>Across all recorded invoices</small></article>
      <article><span><PackageCheck size={17}/> Tyres fitted</span><strong>{totalFitted}</strong><small>Serial numbers recorded after fitting</small></article>
      <article><span><Clock3 size={17}/> Pending fitting</span><strong>{pending}</strong><small>Received quantity less fitted entries</small></article>
      <article><span><CircleCheck size={17}/> Completed invoices</span><strong>{completedInvoiceIds.length}</strong><small>All invoice quantities fitted</small></article>
    </div>
    <div className="tyreTabs"><button className={tab === "invoices" ? "active" : ""} onClick={() => setTab("invoices")}><FileSpreadsheet size={16}/> Invoice register</button><button className={tab === "fitting" ? "active" : ""} onClick={() => setTab("fitting")}><Truck size={16}/> Tyre fitting</button><button className={tab === "reports" ? "active" : ""} onClick={() => setTab("reports")}><Download size={16}/> Accounts reports</button></div>
    {message && <div className={message.toLowerCase().includes("success") || message.toLowerCase().includes("updated") ? "siteSuccess" : "siteError"}>{message}</div>}
    {tab === "invoices" && <>
      <div className="siteFormCard tyreFormCard"><div className="siteFormTitle"><div className="siteIcon"><Plus size={20}/></div><div><h3>New tyre invoice</h3><p>Enter the delivery information first. Tyre serial numbers are added later when each tyre is fitted.</p></div></div>
        <form className="siteForm" onSubmit={createInvoice}><div className="siteFields">
          <label>Supplier / Company<input value={invoiceForm.supplier_company} onChange={e => setInvoiceForm({ ...invoiceForm, supplier_company: e.target.value })} required placeholder="Company name"/></label>
          <label>Invoice Number<input value={invoiceForm.invoice_number} onChange={e => setInvoiceForm({ ...invoiceForm, invoice_number: e.target.value })} required placeholder="Invoice reference"/></label>
          <label>Invoice Date<DateInput value={invoiceForm.invoice_date} onChange={v => setInvoiceForm({ ...invoiceForm, invoice_date: v })}/></label>
          <label>Tyre Received Date<DateInput value={invoiceForm.received_date} onChange={v => setInvoiceForm({ ...invoiceForm, received_date: v })}/></label>
          <label className="siteAddress">Remarks<input value={invoiceForm.remarks} onChange={e => setInvoiceForm({ ...invoiceForm, remarks: e.target.value })} placeholder="Optional notes"/></label>
        </div>
        <div className="tyreItemsHeading"><div><h3>Tyre items received</h3><p>One invoice can contain different brands and tyre types.</p></div><button type="button" className="secondaryBtn" onClick={() => setItems([...items, blankItem()])}><Plus size={15}/> Add brand / type</button></div>
        {items.map((item, i) => <div className="tyreItemRow" key={i}><b>Item {i + 1}</b><label>Brand<input value={item.brand} onChange={e => setItems(items.map((x,j) => j===i?{...x,brand:e.target.value}:x))} required placeholder="Brand"/></label><label>Tyre Type<input value={item.tyre_type} onChange={e => setItems(items.map((x,j) => j===i?{...x,tyre_type:e.target.value}:x))} required placeholder="Type / pattern"/></label><label>Quantity<input type="number" min="1" step="1" value={item.quantity} onChange={e => setItems(items.map((x,j) => j===i?{...x,quantity:e.target.value}:x))} required/></label><label>Unit Price (AED)<input type="number" min="0" step="0.01" value={item.unit_price} onChange={e => setItems(items.map((x,j) => j===i?{...x,unit_price:e.target.value}:x))} placeholder="Optional"/></label>{items.length>1&&<button type="button" className="iconAction deactivate" onClick={() => setItems(items.filter((_,j)=>j!==i))} aria-label="Remove item"><X size={15}/></button>}</div>)}
        <div className="siteFormActions"><button className="primaryBtn siteSave" disabled={saving}>{saving ? "Saving..." : "Save tyre invoice"} <Save size={16}/></button></div></form>
      </div>
      <div className="siteListHeader"><div><h3>Invoice history</h3><p>{invoiceRows.length} invoice(s) · quantity and fitting balance calculated automatically</p></div><div className="tyreSearch"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search invoice, supplier, brand..."/></div></div>
      {loading ? <div className="siteEmpty">Loading tyre invoices...</div> : <div className="tyreInvoiceList">{invoiceRows.map(({invoice,total,fitted,remaining,complete}) => <article className="tyreInvoiceCard" key={invoice.id}>
        <div className="tyreInvoiceTop"><div><small>{invoice.supplier_company}</small><h3>{invoice.invoice_number}</h3><span>Invoice date {formatDate(invoice.invoice_date)} · Received {formatDate(invoice.received_date)}</span></div><span className={complete?"tyreStatus complete":"tyreStatus pending"}>{complete?"Completed":"In progress"}</span></div>
        {editingInvoice===invoice.id ? <div className="tyreEditGrid">{["supplier_company","invoice_number","invoice_date","received_date","remarks"].map(k=><label key={k}>{k.replaceAll("_"," ")}<input type={k.includes("date")?"date":"text"} value={editDraft[k]||""} onChange={e=>setEditDraft({...editDraft,[k]:e.target.value})}/></label>)}<button className="primaryBtn" onClick={()=>void saveInvoiceEdit(invoice.id)} disabled={saving}>Save</button><button className="secondaryBtn" onClick={()=>setEditingInvoice(null)}>Cancel</button></div> : <button className="iconAction" onClick={()=>{setEditingInvoice(invoice.id);setEditDraft({supplier_company:invoice.supplier_company,invoice_number:invoice.invoice_number,invoice_date:invoice.invoice_date,received_date:invoice.received_date,remarks:invoice.remarks||""});}}><Pencil size={14}/> Edit invoice</button>}
        <div className="tyreInvoiceStats"><div><small>Total quantity</small><b>{total}</b></div><div><small>Fitted</small><b>{fitted}</b></div><div><small>Remaining</small><b>{remaining}</b></div><div className="tyreProgress"><div><span style={{width:(total?Math.min(100,fitted/total*100):0)+"%"}}/></div><small>{total?Math.round(fitted/total*100):0}% fitted</small></div></div>
        <div className="tyreItemTable"><div className="tyreItemHeader"><span>Brand</span><span>Tyre Type</span><span>Received</span><span>Fitted</span><span>Pending</span></div>{(invoice.items||[]).map((item:any)=><div className="tyreItemData" key={item.id}><b>{item.brand}</b><span>{item.tyre_type}</span><span>{item.quantity}</span><span>{fittings.filter(f=>f.invoice_item_id===item.id).length}</span><span>{Math.max(0,Number(item.quantity)-fittings.filter(f=>f.invoice_item_id===item.id).length)}</span></div>)}</div>
      </article>)}{invoiceRows.length===0&&<div className="siteEmpty">No tyre invoices found.</div>}</div>}
    </>}
    {tab === "fitting" && <>
      <div className="siteFormCard tyreFormCard"><div className="siteFormTitle"><div className="siteIcon"><Truck size={20}/></div><div><h3>Record tyre fitting</h3><p>Enter the company serial number only after fitting, along with PTC ID, site and date.</p></div></div>
        <form className="siteForm" onSubmit={addFitting}><div className="siteFields">
          <label className="siteAddress">Invoice tyre item<select value={fitForm.invoice_item_id} onChange={e=>setFitForm({...fitForm,invoice_item_id:e.target.value})} required><option value="">Select supplier · invoice · brand · type</option>{selectableItems.map(x=><option key={x.id} value={x.id}>{x.invoice.supplier_company} · {x.invoice.invoice_number} · {x.brand} · {x.tyre_type} · {x.remaining} pending</option>)}</select></label>
          <label>Company Tyre Serial Number<input value={fitForm.tyre_serial_number} onChange={e=>setFitForm({...fitForm,tyre_serial_number:e.target.value})} required placeholder="Enter serial printed on tyre"/></label>
          <label>PTC ID<input value={fitForm.ptc_id} onChange={e=>setFitForm({...fitForm,ptc_id:e.target.value})} required placeholder="e.g. PTC 255"/></label>
          <label>Site<select value={fitForm.site_id} onChange={e=>setFitForm({...fitForm,site_id:e.target.value})} required><option value="">Select site</option>{sites.filter(s=>s.is_active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>Fitting Date<DateInput value={fitForm.fitting_date} onChange={v=>setFitForm({...fitForm,fitting_date:v})}/></label>
          <label>Remarks<input value={fitForm.remarks} onChange={e=>setFitForm({...fitForm,remarks:e.target.value})} placeholder="Optional"/></label>
        </div><div className="siteFormActions"><button className="primaryBtn siteSave" disabled={saving||selectableItems.length===0}>{saving?"Saving...":"Save fitting details"} <Save size={16}/></button></div>{selectableItems.length===0&&<p className="muted">No pending invoice quantities available for fitting.</p>}</form>
      </div>
      <div className="siteListHeader"><div><h3>Recent fitting entries</h3><p>{fittings.length} tyre(s) recorded against PTC vehicles</p></div></div>
      <div className="tyreFitTable"><div className="tyreFitHead"><span>Serial Number</span><span>PTC ID</span><span>Brand / Type</span><span>Site</span><span>Fitting Date</span><span>Invoice</span></div>{fittings.map(f=><div className="tyreFitRow" key={f.id}><b>{f.tyre_serial_number}</b><b>{f.ptc_id}</b><span>{f.brand} · {f.tyre_type}</span><span>{f.site_name}</span><span>{formatDate(f.fitting_date)}</span><span>{f.invoice_number}</span></div>)}{fittings.length===0&&<div className="siteEmpty">No fitting records yet.</div>}</div>
    </>}
    {tab === "reports" && <>
      <div className="siteFormCard tyreReportCard"><div className="siteFormTitle"><div className="siteIcon"><Download size={20}/></div><div><h3>Accounts report</h3><p>Export invoice-wise tyre fitting details with supplier, brand, serial number, PTC ID, site and fitting date.</p></div></div>
        <div className="tyreReportActions"><button className="primaryBtn" onClick={()=>exportRows(fittings,"PTC_Tyre_Fitting_Details.csv")} disabled={!fittings.length}><Download size={16}/> Export all fitting details</button>{completedInvoiceIds.map(id=>{const inv=invoices.find(x=>x.id===id)!;const rows=fittings.filter(f=>f.invoice_id===id);return <button className="secondaryBtn" key={id} onClick={()=>exportRows(rows,"Tyre_Invoice_"+inv.invoice_number+"_Accounts.csv")}><FileSpreadsheet size={16}/> {inv.invoice_number} · Accounts CSV</button>;})}</div>
      </div>
      <div className="siteListHeader"><div><h3>Invoice completion status</h3><p>Invoices are marked complete when every received quantity has a fitting record.</p></div></div>
      <div className="tyreInvoiceList">{invoiceRows.map(({invoice,total,fitted,remaining,complete})=><article className="tyreInvoiceCard" key={invoice.id}><div className="tyreInvoiceTop"><div><small>{invoice.supplier_company}</small><h3>{invoice.invoice_number}</h3></div><span className={complete?"tyreStatus complete":"tyreStatus pending"}>{complete?"Ready for Accounts":"Pending · "+remaining+" tyre(s)"}</span></div><div className="tyreInvoiceStats"><div><small>Received</small><b>{total}</b></div><div><small>Fitted</small><b>{fitted}</b></div><div><small>Pending</small><b>{remaining}</b></div></div></article>)}</div>
    </>}
  </section>;
}
