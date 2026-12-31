import React,{useState,useRef} from 'react';
import {listPurchaseOriginals,savePurchaseOriginal,downloadPurchaseOriginal} from './purchaseOriginal.mjs';
export default function PurchaseOriginalPanel({supabase,documentId}){
 const [open,setOpen]=useState(false),[files,setFiles]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false),fileInput=useRef(null);
 async function refresh(){setFiles(await listPurchaseOriginals(supabase,documentId));}
 async function run(fn){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn()}catch(e){setError(e.message||'Original bill unavailable')}finally{lock.current=false;setBusy(false)}}
 async function toggle(){if(open){setOpen(false);return}setOpen(true);await run(refresh)}
 async function attach(file){if(!file)return;await run(async()=>{await savePurchaseOriginal(supabase,documentId,file);await refresh()});if(fileInput.current)fileInput.current.value=''}
 async function download(name){await run(async()=>{const blob=await downloadPurchaseOriginal(supabase,documentId,name),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Purchase-bill-'+name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)})}
 return <div style={{marginTop:10}}><button type="button" disabled={busy} onClick={toggle}>Original bill / मूळ बिल</button>{open&&<div><p>Owner only • PDF/JPG/PNG • 15 MB</p>{error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}{busy&&<p role="status">Checking original bill…</p>}{!busy&&!error&&!files.length&&<p>Original bill not attached.</p>}{files.map((f,i)=><p key={f.name}>Original {i+1} ({f.name.split('.').pop().toUpperCase()}) <button type="button" disabled={busy} onClick={()=>download(f.name)}>Download verified copy</button></p>)}<input ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={busy} onChange={e=>attach(e.target.files?.[0])}/></div>}</div>
}
