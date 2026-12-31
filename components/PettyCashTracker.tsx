"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/date-format";
import * as XLSX from "xlsx";
import { Plus, Pencil, Trash2, RefreshCw, Download, Printer, Wallet, TrendingUp, TrendingDown, IndianRupee } from "lucide-react";

type Receipt = { id:string; received_date:string; received_from:string|null; amount:number; remarks:string|null; created_at:string };
type Expense = { id:string; expense_date:string; description:string; invoice_for:string|null; remark:string|null; amount:number; created_at:string };
type Handover = { id:string; handover_date:string; handed_to:string; purpose:string; amount:number; remarks:string|null; created_at:string };
type Draft = { date:string; description:string; remark:string; amount:string; receivedFrom:string; invoiceFor:string };
const today = () => { const d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const money = (n:number) => "AED "+Number(n||0).toLocaleString("en-AE",{minimumFractionDigits:2,maximumFractionDigits:2});
const emptyExpense = ():Draft => ({date:today(),description:"",remark:"",amount:"",receivedFrom:"",invoiceFor:""});

export default function PettyCashTracker({profile}:{profile:{user_id:string;full_name:string}}) {
  const [receipts,setReceipts]=useState<Receipt[]>([]);
  const [expenses,setExpenses]=useState<Expense[]>([]);
  const [handovers,setHandovers]=useState<Handover[]>([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  const [tab,setTab]=useState<"expense"|"received"|"handover">("expense");
  const [expenseDraft,setExpenseDraft]=useState<Draft>(emptyExpense);
  const [receiptDraft,setReceiptDraft]=useState<Draft>(emptyExpense);
  const [handoverDraft,setHandoverDraft]=useState<Draft>(emptyExpense);
  const [editing,setEditing]=useState<{kind:"expense"|"receipt"|"handover";id:string}|null>(null);
  const [editDraft,setEditDraft]=useState<Draft>(emptyExpense);
  const [expensePersonNew,setExpensePersonNew]=useState(false);
  const [handoverPersonNew,setHandoverPersonNew]=useState(false);
  const [editPersonNew,setEditPersonNew]=useState(false);
  const [from,setFrom]=useState(new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString().slice(0,10));
  const [to,setTo]=useState(today());

  async function load(){
    if(!supabase)return;
    setLoading(true);setMessage("");
    const [r,e,h]=await Promise.all([
      supabase.from("petty_cash_receipts").select("*").order("received_date",{ascending:false}).limit(5000),
      supabase.from("petty_cash_expenses").select("*").order("expense_date",{ascending:false}).limit(5000),
      supabase.from("petty_cash_handovers").select("*").order("handover_date",{ascending:false}).limit(5000)
    ]);
    if(r.error||e.error||h.error)setMessage("Could not load petty cash records: "+(r.error?.message||e.error?.message||h.error?.message));
    else {setReceipts((r.data||[]) as Receipt[]);setExpenses((e.data||[]) as Expense[]);setHandovers((h.data||[]) as Handover[]);}
    setLoading(false);
  }
  useEffect(()=>{void load();},[]);

  const visibleReceipts=useMemo(()=>receipts.filter(x=>x.received_date>=from&&x.received_date<=to),[receipts,from,to]);
  const visibleExpenses=useMemo(()=>expenses.filter(x=>x.expense_date>=from&&x.expense_date<=to),[expenses,from,to]);
  const visibleHandovers=useMemo(()=>handovers.filter(x=>x.handover_date>=from&&x.handover_date<=to),[handovers,from,to]);
  const totalReceived=visibleReceipts.reduce((s,x)=>s+Number(x.amount),0);
  const totalExpenses=visibleExpenses.reduce((s,x)=>s+Number(x.amount),0);
  const totalHandovers=visibleHandovers.reduce((s,x)=>s+Number(x.amount),0);
  const allReceived=receipts.reduce((s,x)=>s+Number(x.amount),0);
  const allHandovers=handovers.reduce((s,x)=>s+Number(x.amount),0);
  const balance=allReceived-allHandovers;
  const pendingReconciliation=totalHandovers-totalExpenses;
  const personNames=useMemo(()=>{const names=new Map<string,string>();for(const h of handovers){const n=(h.handed_to||"").trim();if(n)names.set(n.toLowerCase(),n);}for(const e of expenses){const n=(e.invoice_for||"").trim();if(n)names.set(n.toLowerCase(),n);}return [...names.values()].sort((a,b)=>a.localeCompare(b));},[handovers,expenses]);
  const personReconciliation=useMemo(()=>{const people=new Map();const key=(v:string)=>v.trim().toLowerCase().replace(/\s+/g,' ');for(const h of visibleHandovers){const k=key(h.handed_to);const p=people.get(k)||{name:h.handed_to.trim(),handed:0,invoiced:0};p.handed+=Number(h.amount);people.set(k,p);}for(const e of visibleExpenses){const name=(e.invoice_for||'').trim();if(!name)continue;const k=key(name);const p=people.get(k)||{name,handed:0,invoiced:0};p.invoiced+=Number(e.amount);people.set(k,p);}return [...people.values()].map(p=>({...p,pending:p.handed-p.invoiced})).sort((a,b)=>b.pending-a.pending);},[visibleHandovers,visibleExpenses]);

  async function saveExpense(e:React.FormEvent){
    e.preventDefault();if(!supabase)return;
    const amount=Number(expenseDraft.amount);
    if(!expenseDraft.date||!expenseDraft.description.trim()||!Number.isFinite(amount)||amount<=0){setMessage("Enter expense date, description and a valid amount greater than zero.");return;}
    setSaving(true);setMessage("");
    const {error}=await supabase.from("petty_cash_expenses").insert({expense_date:expenseDraft.date,description:expenseDraft.description.trim(),invoice_for:expenseDraft.invoiceFor.trim()||null,remark:expenseDraft.remark.trim()||null,amount,created_by:profile.user_id});
    if(error)setMessage("Could not save expense: "+error.message);
    else {setMessage("Expense saved successfully.");setExpenseDraft(emptyExpense());setExpensePersonNew(false);await load();}
    setSaving(false);
  }
  async function saveReceipt(e:React.FormEvent){
    e.preventDefault();if(!supabase)return;
    const amount=Number(receiptDraft.amount);
    if(!receiptDraft.date||!Number.isFinite(amount)||amount<=0){setMessage("Enter received date and a valid amount greater than zero.");return;}
    setSaving(true);setMessage("");
    const {error}=await supabase.from("petty_cash_receipts").insert({received_date:receiptDraft.date,received_from:receiptDraft.receivedFrom.trim()||null,amount,remarks:receiptDraft.remark.trim()||null,created_by:profile.user_id});
    if(error)setMessage("Could not save cash received: "+error.message);
    else {setMessage("Cash received recorded successfully.");setReceiptDraft(emptyExpense());await load();}
    setSaving(false);
  }
  async function saveHandover(e:React.FormEvent){
    e.preventDefault();if(!supabase)return;
    const amount=Number(handoverDraft.amount);
    if(!handoverDraft.date||!handoverDraft.receivedFrom.trim()||!handoverDraft.description.trim()||!Number.isFinite(amount)||amount<=0){setMessage("Enter handover date, person name, purpose and a valid amount.");return;}
    if(amount>balance){setMessage("Handover amount cannot exceed available cash balance.");return;}
    setSaving(true);setMessage("");
    const {error}=await supabase.from("petty_cash_handovers").insert({handover_date:handoverDraft.date,handed_to:handoverDraft.receivedFrom.trim(),purpose:handoverDraft.description.trim(),amount,remarks:handoverDraft.remark.trim()||null,created_by:profile.user_id});
    if(error)setMessage("Could not save cash handover: "+error.message);
    else{setMessage("Cash handover recorded successfully.");setHandoverDraft(emptyExpense());setHandoverPersonNew(false);await load();}
    setSaving(false);
  }
  function beginEdit(kind:"expense"|"receipt"|"handover",row:Expense|Receipt|Handover){
    setEditing({kind,id:row.id});
    setEditPersonNew(false);
    setEditDraft(kind==="expense"?{...emptyExpense(),date:(row as Expense).expense_date,description:(row as Expense).description,invoiceFor:(row as Expense).invoice_for||'',remark:(row as Expense).remark||"",amount:String(row.amount)}:kind==="receipt"?{...emptyExpense(),date:(row as Receipt).received_date,receivedFrom:(row as Receipt).received_from||"",remark:(row as Receipt).remarks||"",amount:String(row.amount)}:{...emptyExpense(),date:(row as Handover).handover_date,receivedFrom:(row as Handover).handed_to,description:(row as Handover).purpose,remark:(row as Handover).remarks||"",amount:String(row.amount)});
    setMessage("");
  }
  async function saveEdit(e:React.FormEvent){
    e.preventDefault();if(!supabase||!editing)return;
    const amount=Number(editDraft.amount);
    if(!editDraft.date||!Number.isFinite(amount)||amount<=0||((editing.kind==="expense"||editing.kind==="handover")&&!editDraft.description.trim())||(editing.kind==="handover"&&!editDraft.receivedFrom.trim())){setMessage("Complete the required fields and enter a valid amount.");return;}
    if(editing.kind==="handover"){
      const oldAmount=handovers.find(x=>x.id===editing.id)?.amount||0;
      if(amount>balance+Number(oldAmount)){setMessage("Handover amount cannot exceed available cash balance.");return;}
    }
    setSaving(true);
    const payload=editing.kind==="expense"?{expense_date:editDraft.date,description:editDraft.description.trim(),invoice_for:editDraft.invoiceFor.trim()||null,remark:editDraft.remark.trim()||null,amount}:editing.kind==="receipt"?{received_date:editDraft.date,received_from:editDraft.receivedFrom.trim()||null,remarks:editDraft.remark.trim()||null,amount}:{handover_date:editDraft.date,handed_to:editDraft.receivedFrom.trim(),purpose:editDraft.description.trim(),remarks:editDraft.remark.trim()||null,amount};
    const table=editing.kind==="expense"?"petty_cash_expenses":editing.kind==="receipt"?"petty_cash_receipts":"petty_cash_handovers";
    const {error}=await supabase.from(table).update(payload).eq("id",editing.id);
    if(error)setMessage("Could not update record: "+error.message);else{setEditing(null);setEditPersonNew(false);setMessage("Record updated successfully.");await load();}
    setSaving(false);
  }
  async function remove(kind:"expense"|"receipt"|"handover",id:string){
    if(!supabase||!window.confirm("Delete this petty cash record? This cannot be undone."))return;
    const table=kind==="expense"?"petty_cash_expenses":kind==="receipt"?"petty_cash_receipts":"petty_cash_handovers";
    const {error}=await supabase.from(table).delete().eq("id",id);
    if(error)setMessage("Could not delete record: "+error.message);else{setMessage("Record deleted.");await load();}
  }
  function exportExcel(){
    const wb=XLSX.utils.book_new();
    const receiptRows=visibleReceipts.map(x=>({"Date":formatDate(x.received_date),"Received From":x.received_from||"Office","Amount (AED)":Number(x.amount),"Remarks":x.remarks||""}));
    const expenseRows=visibleExpenses.map(x=>({"SL NO":0,"DATE":formatDate(x.expense_date),"DESCRIPTION":x.description,"INVOICE FOR":x.invoice_for||"Not specified","Remark":x.remark||"","PRICE (AED)":Number(x.amount)})).map((x,i)=>({...x,"SL NO":i+1}));
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(receiptRows.length?receiptRows:[{"Date":"","Received From":"","Amount (AED)":0,"Remarks":""}]),"Cash Received");
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(expenseRows.length?expenseRows:[{"SL NO":"","DATE":"","DESCRIPTION":"","Remark":"","PRICE (AED)":0}]),"Expense Statement");
    const handoverRows=visibleHandovers.map((x,i)=>({"SL NO":i+1,"DATE":formatDate(x.handover_date),"HANDED OVER TO":x.handed_to,"PURPOSE":x.purpose,"AMOUNT (AED)":Number(x.amount),"REMARKS":x.remarks||""}));
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(handoverRows.length?handoverRows:[{"SL NO":"","DATE":"","HANDED OVER TO":"","PURPOSE":"","AMOUNT (AED)":0,"REMARKS":""}]),"Cash Handover Register");
    const data=XLSX.write(wb,{bookType:"xlsx",type:"array"});
    const blob=new Blob([data],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download="PTC_Petty_Cash_"+from+"_to_"+to+".xlsx";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return <section className="sitePage pettyCashPage">
    <style>{`
      .pettyCashPage .pcStats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin:18px 0}
      .pettyCashPage .pcStat{background:#fff;border:1px solid #e3eaf1;border-radius:14px;padding:16px;min-width:0}
      .pettyCashPage .pcStat small{display:block;color:#64748b;font-weight:700;font-size:11px;letter-spacing:.06em}
      .pettyCashPage .pcStat strong{display:block;font-size:23px;margin-top:8px;color:#10243e}
      .pettyCashPage .pcStat span{display:block;margin-top:7px;color:#8190a0;font-size:10px;line-height:1.4}
      .pettyCashPage .pcTools,.pettyCashPage .pcTabs{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:16px 0}
      .pettyCashPage .pcTools label{font-size:12px;color:#475569;font-weight:700}
      .pettyCashPage .pcTools input{display:block;margin-top:5px}
      .pettyCashPage .pcTabs button{border:1px solid #d8e1eb;border-radius:9px;padding:10px 14px;background:#fff;font-weight:700;color:#334155}
      .pettyCashPage .pcTabs button.active{background:#10243e;color:#fff;border-color:#10243e}
      .pettyCashPage .pcTableWrap{overflow:auto;background:#fff;border:1px solid #e3eaf1;border-radius:12px}
      .pettyCashPage table{width:100%;border-collapse:collapse;min-width:700px}
      .pettyCashPage th,.pettyCashPage td{padding:11px 12px;text-align:left;border-bottom:1px solid #edf1f5;font-size:13px}
      .pettyCashPage th{background:#f5f8fb;color:#475569;font-size:11px;letter-spacing:.04em}
      .pettyCashPage .pcActions{display:flex;gap:6px}
      .pettyCashPage .pcActions button{display:inline-flex;align-items:center;gap:5px;border:1px solid #dce4ed;background:white;border-radius:7px;padding:7px 9px;color:#334155;font-size:12px;font-weight:700}.pettyCashPage .pcActions button.delete{color:#b42318;border-color:#f0c9c6}
      .pettyCashPage .pcFormGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
      .pettyCashPage .pcFormGrid label{font-size:12px;font-weight:700;color:#475569}
      .pettyCashPage .pcFormGrid input,.pettyCashPage .pcFormGrid select{display:block;width:100%;margin-top:6px}
      .pettyCashPage .pcFormGrid .wide{grid-column:span 2}
      .pettyCashPage .pcSubmit{margin-top:14px}
      .pettyCashPage .pcBalance{font-weight:800;color:#087a4b}
      .pettyCashPage .pcPrintHeader{display:none}
      @media(max-width:1100px){.pettyCashPage .pcStats{grid-template-columns:repeat(3,minmax(0,1fr))}}
      @media(max-width:850px){.pettyCashPage .pcStats{grid-template-columns:repeat(2,minmax(0,1fr))}.pettyCashPage .pcFormGrid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:520px){.pettyCashPage .pcFormGrid{grid-template-columns:1fr}.pettyCashPage .pcFormGrid .wide{grid-column:auto}}
      @media print{
        @page{size:A4 landscape;margin:10mm}
        body{background:#fff!important}
        body *{visibility:hidden!important}
        .pettyCashPage .pcPrintArea,.pettyCashPage .pcPrintArea *{visibility:visible!important}
        .pettyCashPage .pcPrintArea{position:absolute;left:0;top:0;width:100%;padding:0!important;border:0!important;box-shadow:none!important}
        .pettyCashPage .pcPrintHeader{display:block!important;text-align:center;margin-bottom:12px}
        .pettyCashPage .pcPrintArea table{min-width:0;width:100%;table-layout:fixed}
        .pettyCashPage .pcPrintArea th,.pettyCashPage .pcPrintArea td{font-size:10px;padding:6px;overflow-wrap:anywhere}
        .pettyCashPage .pcPrintArea th:nth-child(1),.pettyCashPage .pcPrintArea td:nth-child(1){width:7%}
        .pettyCashPage .pcPrintArea th:nth-child(2),.pettyCashPage .pcPrintArea td:nth-child(2){width:15%}
        .pettyCashPage .pcPrintArea th:nth-child(3),.pettyCashPage .pcPrintArea td:nth-child(3){width:37%}
        .pettyCashPage .pcPrintArea th:nth-child(4),.pettyCashPage .pcPrintArea td:nth-child(4){width:25%}
        .pettyCashPage .pcPrintArea th:nth-child(5),.pettyCashPage .pcPrintArea td:nth-child(5){width:16%}
        .pettyCashPage .pcNoPrint{display:none!important}
      }

      /* Petty Cash Tracker — focused visual refresh only */
      .pettyCashPage{max-width:1280px;color:#182b40}
      .pettyCashPage .siteIntro{align-items:center;margin-bottom:22px;padding:4px 0 18px;border-bottom:1px solid #e8edf2}
      .pettyCashPage .siteIntro .eyebrow{font-size:10px;letter-spacing:1.7px;font-weight:800;color:#16845b}
      .pettyCashPage .siteIntro h1{font-size:29px;letter-spacing:-1.1px;margin:7px 0 5px;color:#10243e}
      .pettyCashPage .siteIntro p{font-size:13px;color:#778697}
      .pettyCashPage .refreshBtn{border:1px solid #dce5eb;border-radius:10px;padding:10px 14px;font-size:12px;font-weight:700;box-shadow:0 2px 5px #10243e08}
      .pettyCashPage .pcStats{gap:14px;margin:20px 0}
      .pettyCashPage .pcStat{position:relative;overflow:hidden;border:1px solid #e5ebf0;border-radius:14px;padding:18px 18px 17px;box-shadow:0 3px 12px #10243e06;min-height:112px}
      .pettyCashPage .pcStat:before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:#94a3b8}
      .pettyCashPage .pcStat:nth-child(1):before{background:#159568}
      .pettyCashPage .pcStat:nth-child(2):before{background:#3478c8}
      .pettyCashPage .pcStat:nth-child(3):before{background:#d18b36}
      .pettyCashPage .pcStat:nth-child(4):before{background:#7c68c8}
      .pettyCashPage .pcStat:nth-child(5):before{background:#d18b36}
      .pettyCashPage .pcStat small{font-size:10px;letter-spacing:.075em;color:#718096}
      .pettyCashPage .pcStat strong{font:800 24px Manrope,'DM Sans',sans-serif;letter-spacing:-.5px;margin-top:10px;color:#182b40}
      .pettyCashPage .pcStat span{display:block;margin-top:7px;color:#8190a0;font-size:10px;line-height:1.4}
      .pettyCashPage .pcTools{background:#fff;border:1px solid #e6ecf1;border-radius:12px;padding:13px 15px;gap:13px;margin:18px 0}
      .pettyCashPage .pcTools label{font-size:10px;letter-spacing:.04em;text-transform:uppercase;color:#667789}
      .pettyCashPage .pcTools input{height:38px;min-width:145px;background:#fbfcfd;border:1px solid #dce5ec;border-radius:8px;padding:0 10px;color:#24384d;font-size:12px}
      .pettyCashPage .pcTools .secondaryBtn{height:38px;border-radius:8px;padding:0 13px;font-size:11px}
      .pettyCashPage .pcTabs{gap:7px;margin:18px 0 14px;padding:5px;background:#eaf0f4;border-radius:12px;width:max-content;max-width:100%}
      .pettyCashPage .pcTabs button{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1px solid transparent;border-radius:9px;padding:11px 17px;background:transparent;color:#637487;font-size:12px;transition:all .18s}
      .pettyCashPage .pcTabs button:hover{background:#fff;color:#173654}
      .pettyCashPage .pcTabs button.active{background:#102f4b;color:#fff;border-color:#102f4b;box-shadow:0 3px 8px #10243e20}
      .pettyCashPage .siteFormCard{border:1px solid #e3eaf0;border-radius:14px;padding:22px;box-shadow:0 5px 18px #10243e07}
      .pettyCashPage .siteFormTitle{padding-bottom:15px;border-bottom:1px solid #edf1f4;margin-bottom:18px}
      .pettyCashPage .siteFormTitle h3{font-size:15px;color:#172d43}
      .pettyCashPage .siteFormTitle p{font-size:11px;color:#7a8998}
      .pettyCashPage .siteIcon{width:42px;height:42px;border-radius:11px;background:#eaf6ef;color:#16845b}
      .pettyCashPage .pcFormGrid{gap:15px}
      .pettyCashPage .pcFormGrid label{font-size:10px;letter-spacing:.035em;color:#536579}
      .pettyCashPage .pcFormGrid input,.pettyCashPage .pcFormGrid select{height:42px;border:1px solid #dce5ec;border-radius:8px;background:#fbfcfd;padding:0 11px;color:#20364b;font-size:12px;outline:none;transition:border-color .15s,box-shadow .15s}
      .pettyCashPage .pcFormGrid input:focus,.pettyCashPage .pcFormGrid select:focus{border-color:#36a879;background:#fff;box-shadow:0 0 0 3px #22a06b18}
      .pettyCashPage .pcSubmit{height:42px;min-width:155px;border-radius:9px;background:#123653;font-size:12px;box-shadow:0 3px 8px #10243e16}
      .pettyCashPage .pcSubmit:hover{background:#1b496b}
      .pettyCashPage .siteListHeader{margin:26px 0 11px}
      .pettyCashPage .siteListHeader h3{font-size:14px;color:#193149}
      .pettyCashPage .siteListHeader p{font-size:11px;color:#7b8998}
      .pettyCashPage .pcTableWrap{border:1px solid #e3eaf0;border-radius:12px;box-shadow:0 3px 12px #10243e05}
      .pettyCashPage table{min-width:760px}
      .pettyCashPage th{padding:13px 14px;background:#f3f6f9;color:#617286;font-size:9px;letter-spacing:.075em;text-transform:uppercase;white-space:nowrap}
      .pettyCashPage td{padding:13px 14px;border-bottom:1px solid #edf1f4;color:#42566a;font-size:11px;vertical-align:middle}
      .pettyCashPage tbody tr:hover{background:#f8fbfd}
      .pettyCashPage tbody tr:last-child td{border-bottom:0}
      .pettyCashPage .pcActions button{border-radius:7px;padding:7px 9px;font-size:10px;transition:all .15s}
      .pettyCashPage .pcActions button:hover{border-color:#9bb9aa;background:#f4faf6;color:#147b52}
      .pettyCashPage .pcActions button.delete:hover{border-color:#e7aaa5;background:#fff6f5;color:#b42318}
      .pettyCashPage .siteSuccess,.pettyCashPage .siteError{border-radius:9px;padding:12px 14px;font-size:12px;margin:12px 0}
      .pettyCashPage .pcPrintArea{box-shadow:none}
      .pettyCashPage .pcHistory{margin:14px 0;border:1px solid #e3eaf0;border-radius:10px;background:#fff;overflow:hidden}
      .pettyCashPage .pcHistory>summary{cursor:pointer;padding:13px 16px;font-size:12px;font-weight:800;color:#40566b;background:#f7f9fb;list-style-position:inside}
      .pettyCashPage .pcHistory[open]>summary{border-bottom:1px solid #e8edf2}
      .pettyCashPage .pcHistory .siteListHeader{padding:0 14px;margin:14px 0 10px}
      .pettyCashPage .pcHistory .pcTableWrap{border:0;border-radius:0;box-shadow:none}
      @media(max-width:850px){
        .pettyCashPage .siteIntro h1{font-size:25px}
        .pettyCashPage .pcTools{align-items:flex-end}
        .pettyCashPage .pcTabs{width:100%}
        .pettyCashPage .pcTabs button{flex:1;padding:10px 9px}
      }
      @media(max-width:520px){
        .pettyCashPage .siteIntro{align-items:flex-start}
        .pettyCashPage .siteIntro h1{font-size:22px}
        .pettyCashPage .pcStat{padding:14px;min-height:100px}
        .pettyCashPage .pcStat strong{font-size:19px}
        .pettyCashPage .pcTools{display:grid;grid-template-columns:1fr 1fr;align-items:end}
        .pettyCashPage .pcTools label{min-width:0}
        .pettyCashPage .pcTools input{width:100%;min-width:0}
        .pettyCashPage .pcTools .secondaryBtn{justify-content:center}
        .pettyCashPage .pcTabs button{font-size:10px;gap:5px;padding:10px 5px}
        .pettyCashPage .siteFormCard{padding:16px}
      }
      @media print{
        .pettyCashPage .pcPrintArea{border:0!important}
      }
    `}</style>
    <div className="siteIntro"><div><span className="eyebrow dark">FINANCE &amp; ACCOUNTS</span><h1>Petty Cash Tracker</h1><p>Manage office cash received and petty cash expenses.</p></div><button type="button" className="refreshBtn" onClick={()=>void load()}><RefreshCw size={16}/> Refresh</button></div>
    {message&&<div className={/successfully|deleted|updated/i.test(message)?"siteSuccess":"siteError"}>{message}</div>}
    <div className="pcTools"><label>From<DateInputShim value={from} onChange={setFrom}/></label><label>To<DateInputShim value={to} onChange={setTo}/></label><button type="button" className="secondaryBtn" onClick={exportExcel}><Download size={15}/> Export Excel</button><button type="button" className="secondaryBtn" onClick={()=>window.print()}><Printer size={15}/> Print / Save PDF</button></div>
    <div className="pcStats" aria-label="Petty cash dashboard">
      <div className="pcStat"><small>AVAILABLE CASH · ALL TIME</small><strong>{money(balance)}</strong><span>Cash received minus cash handed over</span></div>
      <div className="pcStat"><small>CASH RECEIVED · SELECTED PERIOD</small><strong>{money(totalReceived)}</strong><span>{visibleReceipts.length} cash receipt entries</span></div>
      <div className="pcStat"><small>CASH HANDED OVER · SELECTED PERIOD</small><strong>{money(totalHandovers)}</strong><span>{visibleHandovers.length} handover entries</span></div>
      <div className="pcStat"><small>INVOICE SUBMITTED · SELECTED PERIOD</small><strong>{money(totalExpenses)}</strong><span>{visibleExpenses.length} expense / invoice entries</span></div>
      <div className="pcStat"><small>PENDING INVOICE · SELECTED PERIOD</small><strong style={{color:pendingReconciliation<0?"#b42318":"#087a4b"}}>{money(pendingReconciliation)}</strong><span>Cash handed over minus invoices submitted</span></div>
    </div>
    <div className="pcTabs"><button type="button" className={tab==="expense"?"active":""} onClick={()=>setTab("expense")}><TrendingDown size={15}/> Expense Entry</button><button type="button" className={tab==="received"?"active":""} onClick={()=>setTab("received")}><Wallet size={15}/> Cash Received</button><button type="button" className={tab==="handover"?"active":""} onClick={()=>setTab("handover")}><IndianRupee size={15}/> Cash Handover</button></div>
    {tab==="expense"?<div className="siteFormCard pcNoPrint"><div className="siteFormTitle"><div className="siteIcon"><TrendingDown size={20}/></div><div><h3>New expense entry</h3><p>Enter one line for each bill or expense item, just like the office statement.</p></div></div><form onSubmit={saveExpense}><div className="pcFormGrid">
      <label>Expense Date<input type="date" value={expenseDraft.date} onChange={e=>setExpenseDraft(p=>({...p,date:e.target.value}))} required/></label><label>Description<input value={expenseDraft.description} onChange={e=>setExpenseDraft(p=>({...p,description:e.target.value}))} placeholder="e.g. Petrol Expenses" required/></label><label>Invoice For{expensePersonNew?<input value={expenseDraft.invoiceFor} onChange={e=>setExpenseDraft(p=>({...p,invoiceFor:e.target.value}))} placeholder="Enter new person name" autoFocus/>:<select value={expenseDraft.invoiceFor} onChange={e=>{if(e.target.value==="__add_new__"){setExpensePersonNew(true);setExpenseDraft(p=>({...p,invoiceFor:""}));}else setExpenseDraft(p=>({...p,invoiceFor:e.target.value}));}}><option value="">Select person</option>{personNames.map(n=><option key={n} value={n}>{n}</option>)}<option value="__add_new__">＋ Add New Person</option></select>}{expensePersonNew&&<button type="button" className="secondaryBtn" style={{marginTop:5}} onClick={()=>{setExpensePersonNew(false);setExpenseDraft(p=>({...p,invoiceFor:""}));}}>Choose existing person</button>}</label><label>Remark / Vendor<input value={expenseDraft.remark} onChange={e=>setExpenseDraft(p=>({...p,remark:e.target.value}))} placeholder="e.g. ENOC"/></label><label>Amount (AED)<input type="number" min="0.01" step="0.01" value={expenseDraft.amount} onChange={e=>setExpenseDraft(p=>({...p,amount:e.target.value}))} required/></label></div><button className="primaryBtn pcSubmit" disabled={saving}>{saving?"Saving...":"Save Expense"} <Plus size={16}/></button></form></div>:tab==="received"?<div className="siteFormCard pcNoPrint"><div className="siteFormTitle"><div className="siteIcon"><Wallet size={20}/></div><div><h3>Cash received from office</h3><p>Record the total cash amount only when it has actually reached the garage.</p></div></div><form onSubmit={saveReceipt}><div className="pcFormGrid">
      <label>Received Date<input type="date" value={receiptDraft.date} onChange={e=>setReceiptDraft(p=>({...p,date:e.target.value}))} required/></label><label>Received From<input value={receiptDraft.receivedFrom} onChange={e=>setReceiptDraft(p=>({...p,receivedFrom:e.target.value}))} placeholder="Office / sender"/></label><label>Remarks<input value={receiptDraft.remark} onChange={e=>setReceiptDraft(p=>({...p,remark:e.target.value}))} placeholder="Optional"/></label><label>Total Amount (AED)<input type="number" min="0.01" step="0.01" value={receiptDraft.amount} onChange={e=>setReceiptDraft(p=>({...p,amount:e.target.value}))} required/></label></div><button className="primaryBtn pcSubmit" disabled={saving}>{saving?"Saving...":"Save Cash Received"} <Plus size={16}/></button></form></div>:null}
    {tab==="handover"&&<div className="siteFormCard pcNoPrint"><div className="siteFormTitle"><div className="siteIcon"><IndianRupee size={20}/></div><div><h3>Cash handover to employee / person</h3><p>Record cash handed over for work expenses. This reduces available cash; submitted expenses are reconciled separately. Available cash: {money(balance)}</p></div></div><form onSubmit={saveHandover}><div className="pcFormGrid"><label>Handover Date<input type="date" value={handoverDraft.date} onChange={e=>setHandoverDraft(p=>({...p,date:e.target.value}))} required/></label><label>Handed Over To{handoverPersonNew?<input value={handoverDraft.receivedFrom} onChange={e=>setHandoverDraft(p=>({...p,receivedFrom:e.target.value}))} placeholder="Enter new person name" autoFocus required/>:<select value={handoverDraft.receivedFrom} onChange={e=>{if(e.target.value==="__add_new__"){setHandoverPersonNew(true);setHandoverDraft(p=>({...p,receivedFrom:""}));}else setHandoverDraft(p=>({...p,receivedFrom:e.target.value}));}} required><option value="">Select person</option>{personNames.map(n=><option key={n} value={n}>{n}</option>)}<option value="__add_new__">＋ Add New Person</option></select>}{handoverPersonNew&&<button type="button" className="secondaryBtn" style={{marginTop:5}} onClick={()=>{setHandoverPersonNew(false);setHandoverDraft(p=>({...p,receivedFrom:""}));}}>Choose existing person</button>}</label><label>Purpose / For What<input value={handoverDraft.description} onChange={e=>setHandoverDraft(p=>({...p,description:e.target.value}))} placeholder="e.g. Vehicle repair / spare parts" required/></label><label>Amount (AED)<input type="number" min="0.01" max={Math.max(0,balance)} step="0.01" value={handoverDraft.amount} onChange={e=>setHandoverDraft(p=>({...p,amount:e.target.value}))} required/></label><label className="wide">Remarks<input value={handoverDraft.remark} onChange={e=>setHandoverDraft(p=>({...p,remark:e.target.value}))} placeholder="Optional details"/></label></div><button className="primaryBtn pcSubmit" disabled={saving}>{saving?"Saving...":"Save Cash Handover"} <Plus size={16}/></button></form></div>}
    {editing&&<div className="siteFormCard pcNoPrint"><div className="siteFormTitle"><div className="siteIcon"><Pencil size={19}/></div><div><h3>Edit {editing.kind==="expense"?"expense":editing.kind==="receipt"?"cash received":"cash handover"}</h3></div></div><form onSubmit={saveEdit}><div className="pcFormGrid">
      <label>Date<input type="date" value={editDraft.date} onChange={e=>setEditDraft(p=>({...p,date:e.target.value}))} required/></label>{editing.kind==="expense"?<><label>Description<input value={editDraft.description} onChange={e=>setEditDraft(p=>({...p,description:e.target.value}))} required/></label><label>Invoice For{editPersonNew?<input value={editDraft.invoiceFor} onChange={e=>setEditDraft(p=>({...p,invoiceFor:e.target.value}))} placeholder="Enter new person name" autoFocus/>:<select value={editDraft.invoiceFor} onChange={e=>{if(e.target.value==="__add_new__"){setEditPersonNew(true);setEditDraft(p=>({...p,invoiceFor:""}));}else setEditDraft(p=>({...p,invoiceFor:e.target.value}));}}><option value="">Select person</option>{personNames.map(n=><option key={n} value={n}>{n}</option>)}<option value="__add_new__">＋ Add New Person</option></select>}</label><label>Remark / Vendor<input value={editDraft.remark} onChange={e=>setEditDraft(p=>({...p,remark:e.target.value}))}/></label></>:editing.kind==="receipt"?<><label>Received From<input value={editDraft.receivedFrom} onChange={e=>setEditDraft(p=>({...p,receivedFrom:e.target.value}))}/></label><label>Remarks<input value={editDraft.remark} onChange={e=>setEditDraft(p=>({...p,remark:e.target.value}))}/></label></>:<><label>Handed Over To{editPersonNew?<input value={editDraft.receivedFrom} onChange={e=>setEditDraft(p=>({...p,receivedFrom:e.target.value}))} placeholder="Enter new person name" autoFocus required/>:<select value={editDraft.receivedFrom} onChange={e=>{if(e.target.value==="__add_new__"){setEditPersonNew(true);setEditDraft(p=>({...p,receivedFrom:""}));}else setEditDraft(p=>({...p,receivedFrom:e.target.value}));}} required><option value="">Select person</option>{personNames.map(n=><option key={n} value={n}>{n}</option>)}<option value="__add_new__">＋ Add New Person</option></select>}</label><label>Purpose<input value={editDraft.description} onChange={e=>setEditDraft(p=>({...p,description:e.target.value}))} required/></label><label>Remarks<input value={editDraft.remark} onChange={e=>setEditDraft(p=>({...p,remark:e.target.value}))}/></label></>}<label>Amount (AED)<input type="number" min="0.01" step="0.01" value={editDraft.amount} onChange={e=>setEditDraft(p=>({...p,amount:e.target.value}))} required/></label></div><div className="siteFormActions"><button type="button" className="secondaryBtn" onClick={()=>setEditing(null)}>Cancel</button><button className="primaryBtn" disabled={saving}>{saving?"Saving...":"Save Changes"}</button></div></form></div>}
    <details className="pcHistory pcNoPrint"><summary>Cash Received History</summary><div className="siteListHeader"><div><h3>Cash Received History</h3><p>{visibleReceipts.length} entries · {money(totalReceived)}</p></div></div>
    <div className="pcTableWrap pcNoPrint"><table><thead><tr><th>Date</th><th>Received From</th><th>Remarks</th><th>Amount</th><th>Actions</th></tr></thead><tbody>{visibleReceipts.map(r=><tr key={r.id}><td>{formatDate(r.received_date)}</td><td>{r.received_from||"Office"}</td><td>{r.remarks||"—"}</td><td>{money(Number(r.amount))}</td><td><div className="pcActions"><button type="button" onClick={()=>beginEdit("receipt",r)} title="Edit cash received"><Pencil size={14}/> Edit</button><button type="button" className="delete" onClick={()=>void remove("receipt",r.id)} title="Delete cash received"><Trash2 size={14}/> Delete</button></div></td></tr>)}{!visibleReceipts.length&&<tr><td colSpan={5}>No cash received entries for this period.</td></tr>}</tbody></table></div></details>
    <details className="pcHistory pcNoPrint"><summary>Cash Handover Register</summary><div className="siteListHeader"><div><h3>Cash Handover Register</h3><p>{visibleHandovers.length} handovers · {money(totalHandovers)}</p></div></div>
    <div className="pcTableWrap pcNoPrint"><table><thead><tr><th>SL NO</th><th>Date</th><th>Handed Over To</th><th>Purpose</th><th>Remarks</th><th>Amount (AED)</th><th>Actions</th></tr></thead><tbody>{visibleHandovers.map((r,i)=><tr key={r.id}><td>{i+1}</td><td>{formatDate(r.handover_date)}</td><td>{r.handed_to}</td><td>{r.purpose}</td><td>{r.remarks||"—"}</td><td>{money(Number(r.amount))}</td><td><div className="pcActions"><button type="button" onClick={()=>beginEdit("handover",r)}><Pencil size={14}/> Edit</button><button type="button" className="delete" onClick={()=>void remove("handover",r.id)}><Trash2 size={14}/> Delete</button></div></td></tr>)}{!visibleHandovers.length&&<tr><td colSpan={7}>No handovers for this period.</td></tr>}</tbody></table></div></details>
    <div className="siteListHeader pcNoPrint"><div><h3>Person-wise Pending Invoice</h3><p>Person-wise cash and invoice reconciliation</p></div></div><div className="pcTableWrap pcNoPrint"><table><thead><tr><th>Person Name</th><th>Cash Handed Over</th><th>Invoice Submitted</th><th>Pending Invoice</th></tr></thead><tbody>{personReconciliation.map((p:any)=><tr key={p.name}><td>{p.name}</td><td>{money(p.handed)}</td><td>{money(p.invoiced)}</td><td style={{fontWeight:800,color:p.pending<0?"#b42318":"#087a4b"}}>{money(p.pending)}</td></tr>)}{personReconciliation.length>0&&<tr style={{fontWeight:800,background:"#f3f6f9"}}><td>Total</td><td>{money(personReconciliation.reduce((n:number,p:any)=>n+p.handed,0))}</td><td>{money(personReconciliation.reduce((n:number,p:any)=>n+p.invoiced,0))}</td><td>{money(personReconciliation.reduce((n:number,p:any)=>n+p.pending,0))}</td></tr>}{!personReconciliation.length&&<tr><td colSpan={4}>No records for this period.</td></tr>}</tbody></table></div>
    <details className="pcHistory pcNoPrint"><summary>Expense History</summary><div className="siteListHeader"><div><h3>Expense History</h3><p>{visibleExpenses.length} entries · {money(totalExpenses)}</p></div></div>
    <div className="pcTableWrap pcNoPrint"><table><thead><tr><th>SL NO</th><th>Date</th><th>Description</th><th>Invoice For</th><th>Remark</th><th>Amount (AED)</th><th>Actions</th></tr></thead><tbody>{visibleExpenses.map((r,i)=><tr key={r.id}><td>{i+1}</td><td>{formatDate(r.expense_date)}</td><td>{r.description}</td><td>{r.invoice_for||"—"}</td><td>{r.remark||"—"}</td><td>{money(Number(r.amount))}</td><td><div className="pcActions"><button type="button" onClick={()=>beginEdit("expense",r)} title="Edit expense"><Pencil size={14}/> Edit</button><button type="button" className="delete" onClick={()=>void remove("expense",r.id)} title="Delete expense"><Trash2 size={14}/> Delete</button></div></td></tr>)}{!visibleExpenses.length&&<tr><td colSpan={7}>No expenses for this period.</td></tr>}</tbody></table></div></details>
    <div className="siteFormCard pcPrintArea"><div className="pcPrintHeader"><h2>Port Saeed Transport &amp; Building Contracting Co LLC</h2><h3>Petty Cash Expense Statement</h3><p>DATE: {formatDate(to)}</p></div><table><thead><tr><th>SL NO</th><th>DATE</th><th>DESCRIPTION</th><th>INVOICE FOR</th><th>Remark</th><th>PRICE</th></tr></thead><tbody>{visibleExpenses.map((r,i)=><tr key={r.id}><td>{i+1}</td><td>{formatDate(r.expense_date)}</td><td>{r.description}</td><td>{r.invoice_for||"—"}</td><td>{r.remark||"—"}</td><td>{money(Number(r.amount))}</td></tr>)}<tr><td colSpan={3}></td><td><b>Total Amounts</b></td><td><b>{money(totalExpenses)}</b></td></tr><tr><td colSpan={5} style={{paddingTop:24}}>Approved by: __________________________</td></tr></tbody></table></div>
  </section>;
}

function DateInputShim({value,onChange}:{value:string;onChange:(v:string)=>void}){
  return <input type="date" value={value} onChange={e=>onChange(e.target.value)} style={{display:"block",marginTop:5,padding:"9px",border:"1px solid #d8e1eb",borderRadius:8}}/>;
}
