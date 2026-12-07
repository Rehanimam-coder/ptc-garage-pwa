"use client";

import { useMemo, useState } from "react";
import { LayoutDashboard, ClipboardPaste, ClipboardList, ShieldCheck, Truck, PackageCheck, ReceiptText, History, FileSpreadsheet, Plus, Search, ArrowRight, LockKeyhole } from "lucide-react";

type Profile = { role: "admin" | "supervisor" | "storekeeper" | "manager"; full_name: string };
type Tab = "dashboard" | "whatsapp-import" | "requests" | "approvals" | "suppliers" | "purchases" | "pending" | "invoices" | "history" | "reports";

const tabs: {id:Tab;label:string;icon:any;description:string}[] = [
  {id:"dashboard",label:"Dashboard",icon:LayoutDashboard,description:"Procurement overview and key activity."},
  {id:"whatsapp-import",label:"WhatsApp Order Import",icon:ClipboardPaste,description:"Paste a supervisor's WhatsApp order and review the detected vehicle and part lines."},
  {id:"requests",label:"Purchase Requests",icon:ClipboardList,description:"Review request references, dates, vehicle details and requested parts."},
  {id:"approvals",label:"Approval Tracking",icon:ShieldCheck,description:"Track approval decisions and approval history."},
  {id:"suppliers",label:"Supplier Management",icon:Truck,description:"Maintain the approved supplier directory."},
  {id:"purchases",label:"Part-wise Purchase",icon:PackageCheck,description:"Record supplier, invoice and purchased quantity separately for each part."},
  {id:"pending",label:"Partial Purchase / Pending Items",icon:History,description:"Track ordered, purchased and remaining quantities."},
  {id:"invoices",label:"Invoice & Cost Management",icon:ReceiptText,description:"Review invoice references, currency and actual purchase costs."},
  {id:"history",label:"Purchase History",icon:History,description:"Search completed and in-progress procurement records."},
  {id:"reports",label:"Reports & Export",icon:FileSpreadsheet,description:"Prepare vehicle-wise, supplier-wise, site-wise and part-wise reports."}
];

const sampleMessage = "222 - Sandhook\nNeed Part\nWheel Hub Cap - 1\nAir Filter - 2\nOil Filter - 3";

export default function ProcurementManagement({profile}:{profile:Profile}) {
  const [tab,setTab] = useState<Tab>("dashboard");
  const [raw,setRaw] = useState("");
  const [converted,setConverted] = useState(false);
  const [supplierSearch,setSupplierSearch] = useState("");
  const [supplierForm,setSupplierForm] = useState(false);
  const [notice,setNotice] = useState("");
  const isAdmin = profile.role === "admin";
  const visibleTabs = tabs.filter(x => isAdmin || x.id !== "suppliers");
  const active = tabs.find(x=>x.id===tab)!;
  const parsed = useMemo(()=>{
    const lines=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const first=lines[0]||"";
    const match=first.match(/^(?:PTC\s*ID\s*[:#-]?\s*)?([A-Z]{0,4}-?\d+)\s*[-–:]?\s*(.*)$/i);
    const parts=lines.slice(1).filter(x=>!/^need\s+parts?$/i.test(x)&&!/^site\s*:/i.test(x)&&!/^work\s*by/i.test(x)).map(line=>{
      const m=line.match(/^(.*?)(?:\s*[-–:]\s*|\s*\()\s*(\d+(?:\.\d+)?)\s*(?:\)\s*)?(?:nos?|pcs?|pieces?|box(?:es)?|rolls?|drums?|bundles?)?$/i);
      return {name:m?m[1].trim():line,qty:m?m[2]:""};
    }).filter(x=>x.name);
    return {ptcId:match?.[1]?.toUpperCase()||"",vehicle:match?.[2]?.trim()||"",parts};
  },[raw]);
  const styles:Record<string,React.CSSProperties> = {
    page:{padding:"4px 2px 30px",color:"#172b3a"},
    intro:{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:16,flexWrap:"wrap",marginBottom:20},
    eyebrow:{fontSize:11,fontWeight:800,letterSpacing:".1em",color:"#087a46",textTransform:"uppercase"},
    title:{fontSize:27,fontWeight:800,margin:"5px 0",letterSpacing:"-.03em"},
    muted:{fontSize:13,color:"#718096",margin:0,lineHeight:1.6},
    nav:{display:"flex",gap:8,overflowX:"auto",padding:"5px 2px 13px",marginBottom:18,borderBottom:"1px solid #e5ebef"},
    navBtn:{display:"inline-flex",alignItems:"center",gap:8,whiteSpace:"nowrap",border:"1px solid #e3e9ee",borderRadius:10,padding:"10px 13px",background:"#fff",color:"#425466",fontSize:13,fontWeight:700,cursor:"pointer"},
    card:{background:"#fff",border:"1px solid #e5ebef",borderRadius:15,padding:17,boxShadow:"0 4px 15px rgba(18,38,54,.035)"},
    grid:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,220px),1fr))",gap:13},
    stat:{fontSize:26,fontWeight:800,marginTop:7,color:"#172b3a"},
    label:{display:"block",fontSize:12,fontWeight:700,color:"#425466",marginBottom:6},
    input:{width:"100%",border:"1px solid #d8e0e6",borderRadius:9,padding:"11px 12px",fontSize:14,color:"#172b3a",background:"#fff"},
    primary:{border:0,borderRadius:9,padding:"11px 15px",background:"#087a46",color:"#fff",fontWeight:750,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:8},
    secondary:{border:"1px solid #d8e0e6",borderRadius:9,padding:"10px 13px",background:"#fff",color:"#34495a",fontWeight:700,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:8},
    table:{width:"100%",borderCollapse:"collapse",fontSize:13},
    th:{textAlign:"left",padding:"10px 9px",color:"#718096",fontSize:11,textTransform:"uppercase",borderBottom:"1px solid #e8edf1"},
    td:{padding:"12px 9px",borderBottom:"1px solid #edf1f4",color:"#34495a",verticalAlign:"top"}
  };
  const metric=(label:string,value:string,sub:string)=> <article style={styles.card}><div style={{fontSize:12,color:"#718096",fontWeight:700}}>{label}</div><div style={styles.stat}>{value}</div><div style={{fontSize:11,color:"#8a98a5",marginTop:4}}>{sub}</div></article>;
  const tablePlaceholder=(headers:string[],message:string)=><div style={styles.card}><div style={{overflowX:"auto"}}><table style={styles.table}><thead><tr>{headers.map(h=><th style={styles.th} key={h}>{h}</th>)}</tr></thead></table></div><div style={{padding:"25px 8px",textAlign:"center",color:"#7b8995",fontSize:13}}>{message}</div></div>;
  return <section style={styles.page}>
    <div style={styles.intro}><div><span style={styles.eyebrow}>PROCUREMENT WORKSPACE</span><h1 style={styles.title}>Procurement Management</h1><p style={styles.muted}>Manage WhatsApp orders, approvals, suppliers, part-wise purchases and reporting from one workspace.</p></div><span style={{fontSize:12,fontWeight:750,color:"#087a46",background:"#eaf7ef",borderRadius:20,padding:"7px 11px"}}>Role: {profile.role==="admin"?"Administrator":profile.role==="storekeeper"?"Storekeeper":profile.role==="supervisor"?"Supervisor":"Manager"}</span></div>
    <nav aria-label="Procurement sections" style={styles.nav}>{visibleTabs.map(item=>{const Icon=item.icon;return <button key={item.id} type="button" onClick={()=>{setTab(item.id);setNotice("");}} style={{...styles.navBtn,...(tab===item.id?{background:"#eaf7ef",borderColor:"#a9d8bc",color:"#087a46"}:{})}}><Icon size={16}/>{item.label}</button>;})}</nav>
    <div style={{marginBottom:17}}><h2 style={{fontSize:20,fontWeight:800,margin:"0 0 4px"}}>{active.label}</h2><p style={styles.muted}>{active.description}</p></div>
    {notice&&<div role="status" style={{padding:12,borderRadius:10,background:"#fff8e8",color:"#805b12",fontSize:13,marginBottom:14}}>{notice}</div>}
    {tab==="dashboard"&&<><div style={styles.grid}>{metric("WhatsApp Orders","—","Order import totals appear after database setup.")}{metric("Awaiting Approval","—","Requests awaiting decision.")}{metric("Purchase Pending","—","Parts not fully purchased.")}{metric("Purchase Value","AED —","Actual recorded purchase costs.")}</div><div style={{...styles.grid,marginTop:15}}><div style={styles.card}><h3 style={{margin:"0 0 8px",fontSize:15}}>Procurement workflow</h3><ol style={{margin:0,paddingLeft:20,color:"#536575",fontSize:13,lineHeight:2}}><li>Paste WhatsApp order</li><li>Review vehicle and multiple part lines</li><li>Enter Request Number and Request Date</li><li>Admin records approval decision</li><li>Record supplier and cost per part</li><li>Track partial purchases and export reports</li></ol></div><div style={styles.card}><h3 style={{margin:"0 0 8px",fontSize:15}}>Quick access</h3><div style={{display:"grid",gap:8}}>{visibleTabs.slice(1).map(x=><button key={x.id} style={{...styles.secondary,justifyContent:"space-between"}} onClick={()=>setTab(x.id)}>{x.label}<ArrowRight size={15}/></button>)}</div></div></div></>}
    {tab==="whatsapp-import"&&<div style={styles.card}><label style={styles.label}>Paste supervisor WhatsApp order</label><textarea style={{...styles.input,minHeight:150,resize:"vertical",fontFamily:"inherit"}} value={raw} onChange={e=>{setRaw(e.target.value);setConverted(false);}} placeholder={sampleMessage}/><div style={{display:"flex",gap:9,flexWrap:"wrap",marginTop:12}}><button style={styles.primary} onClick={()=>setConverted(Boolean(raw.trim()))} disabled={!raw.trim()}><ClipboardPaste size={16}/> Convert order</button><button style={styles.secondary} onClick={()=>{setRaw(sampleMessage);setConverted(false);}}>Load sample</button><button style={styles.secondary} onClick={()=>{setRaw("");setConverted(false);}}>Clear</button></div>{converted&&<div style={{marginTop:18}}><h3 style={{fontSize:15}}>Review converted order</h3><div style={styles.grid}><div><label style={styles.label}>PTC ID</label><input style={styles.input} value={parsed.ptcId} readOnly/></div><div><label style={styles.label}>Vehicle / Description</label><input style={styles.input} value={parsed.vehicle} readOnly/></div></div><h4 style={{fontSize:14,margin:"18px 0 8px"}}>Detected part lines ({parsed.parts.length})</h4><div style={{overflowX:"auto"}}><table style={styles.table}><thead><tr><th style={styles.th}>Part</th><th style={styles.th}>Ordered quantity</th></tr></thead><tbody>{parsed.parts.map((p,i)=><tr key={i}><td style={styles.td}>{p.name}</td><td style={styles.td}>{p.qty||"Review quantity"}</td></tr>)}</tbody></table></div><p style={{...styles.muted,marginTop:12}}>This is a conversion preview only. Saving orders and attaching Request Numbers will be enabled when the procurement database workflow is implemented.</p></div>}</div>}
    {tab==="suppliers"&&<><div style={{...styles.card,marginBottom:14}}><div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><h3 style={{margin:"0 0 4px",fontSize:15}}>Supplier Directory</h3><p style={styles.muted}>Only Admin can add, edit or deactivate supplier records.</p></div><button style={styles.primary} onClick={()=>setSupplierForm(v=>!v)}><Plus size={16}/> Add supplier</button></div>{supplierForm&&<div style={{marginTop:16,display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:10}}>{["Company name","Contact person","Phone","Email","TRN / Tax number","Address","Payment terms"].map(x=><label key={x} style={styles.label}>{x}<input style={styles.input} placeholder={x}/></label>)}<button style={styles.primary} onClick={()=>setNotice("Supplier form preview only — records are not saved until supplier database setup is completed.")}>Save supplier</button></div>}</div><div style={{...styles.card,display:"flex",gap:10,alignItems:"center"}}><Search size={17} color="#718096"/><input style={{...styles.input,border:0,padding:5}} value={supplierSearch} onChange={e=>setSupplierSearch(e.target.value)} placeholder="Search suppliers"/></div><div style={{marginTop:14}}>{tablePlaceholder(["Supplier","Contact","Phone","Email","Status"],"Supplier records will appear here after database setup.")}</div></>}
    {tab==="requests"&&tablePlaceholder(["Request no.","Date","PTC ID","Vehicle","Site","Part lines","Status"],"Purchase requests will appear here after WhatsApp order records are connected.")}
    {tab==="approvals"&&tablePlaceholder(["Request no.","PTC ID","Requested parts","Approval","Approved by","Date"],"Approval queue will appear here. Admin approval actions will be available in this section.")}
    {tab==="purchases"&&tablePlaceholder(["Request no.","Part","Ordered","Purchased","Supplier","Invoice","Unit cost","Total"],"Each part will have its own supplier, invoice and purchase quantities, including multiple suppliers under one request.")}
    {tab==="pending"&&tablePlaceholder(["Request no.","Part","Ordered qty","Purchased qty","Remaining qty","Status"],"Partial purchases and remaining quantities will be tracked part by part.")}
    {tab==="invoices"&&tablePlaceholder(["Invoice","Supplier","Purchase date","PTC ID","Part","Quantity","Cost","Currency"],"Invoice and actual purchase cost records will appear here.")}
    {tab==="history"&&tablePlaceholder(["Date","Request no.","PTC ID","Site","Part lines","Total cost","Status"],"All procurement records will be searchable here.")}
    {tab==="reports"&&<div style={styles.card}><div style={styles.grid}><label style={styles.label}>From date<input style={styles.input} type="date"/></label><label style={styles.label}>To date<input style={styles.input} type="date"/></label><label style={styles.label}>Site<select style={styles.input}><option>All sites</option></select></label><label style={styles.label}>Supplier<select style={styles.input}><option>All suppliers</option></select></label><label style={styles.label}>Report type<select style={styles.input}><option>Complete procurement report</option><option>Vehicle-wise</option><option>Supplier-wise</option><option>Part-wise</option><option>Site-wise</option><option>Pending purchases</option></select></label></div><div style={{display:"flex",gap:9,marginTop:15,flexWrap:"wrap"}}><button style={styles.primary} onClick={()=>setNotice("Report export will be activated after the procurement records are connected.")}><FileSpreadsheet size={16}/> Export Excel</button><button style={styles.secondary} onClick={()=>setNotice("PDF export will be activated after the procurement records are connected.")}>Export PDF</button></div></div>}
    <div style={{display:"flex",alignItems:"center",gap:8,marginTop:18,padding:12,borderRadius:10,background:"#f4f7f9",color:"#617282",fontSize:12}}><LockKeyhole size={15}/> Procurement pages are laid out. Database saving, approval actions and exports require the next implementation stage; existing Parts & Services records are not changed.</div>
  </section>;
}
