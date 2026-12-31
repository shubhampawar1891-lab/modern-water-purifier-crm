import React,{useState,useRef,useEffect} from 'react';
import {normalize,suggestions} from './purchaseParser.mjs';
import {readPurchaseFile} from './readPurchaseFile.mjs';
import {inspectPurchaseFile,savePurchaseOriginal} from './purchaseOriginal.mjs';
const input={width:'100%',boxSizing:'border-box',padding:10,border:'1px solid #cbd5e1',borderRadius:8,fontSize:16,background:'#fff',color:'#172033'};
const box={padding:14,border:'1px solid #dbe4ec',borderRadius:10,margin:'12px 0'};
const grid={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,180px),1fr))',gap:10};
const button={padding:'10px 14px',borderRadius:8,border:'1px solid #117b96',background:'#fff',color:'#117b96',fontWeight:700,cursor:'pointer'};
const money=n=>'₹'+Number(n).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const blank=()=>({original_name:'',quantity:'1',rate:'',product_id:'',new_name:'',search:'',update_purchase_price:false});
const Field=({label,children})=><label style={{display:'block',margin:'8px 0',fontWeight:600}}>{label}{children}</label>;
export default function PurchaseImport({supabase,catalog,docs,onSaved}){
 const [draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(false),[progress,setProgress]=useState(''),[extraSuppliers,setExtraSuppliers]=useState([]),[newSupplier,setNewSupplier]=useState(''),[preview,setPreview]=useState('');
 const suppliers=[...catalog.suppliers,...extraSuppliers.filter(s=>!catalog.suppliers.some(p=>p.id===s.id))];
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview]);
 const lock=useRef(false),fileRef=useRef(null),originalRef=useRef(null);
 const [documentSaved,setDocumentSaved]=useState(false);
 const revise=(fn)=>{setConfirmed(false);setDraft(d=>fn(d))};
 const patch=(k,v)=>revise(d=>({...d,[k]:v}));
 const row=(i,k,v)=>revise(d=>({...d,lines:d.lines.map((l,j)=>i===j?{...l,[k]:v,...(k==='original_name'?{product_id:'',new_name:''}:k==='product_id'&&v==='new'?{new_name:l.new_name||l.original_name}:{})}:l)}));
 function exactRows(lines,party){
  return lines.map(l=>{
   if(l.product_id||!l.original_name)return l;
   const historical=docs.filter(d=>d.kind==='purchase'&&d.supplier_id===party).flatMap(d=>d.lines||[]).filter(v=>normalize(v.original_name)===normalize(l.original_name)).map(v=>v.product_id);
   const matched=suggestions(l.original_name,catalog.products,historical).filter(p=>!p.differentSize&&(p.alias||p.score===1));
   return matched.length===1?{...l,product_id:matched[0].id}:l;
  })
 }
 async function read(file){
  if(!file||lock.current)return;lock.current=true;setBusy(true);setError('');setDraft(null);setConfirmed(false);setProgress('Reading file...');
  setPreview('');setNewSupplier('');setDocumentSaved(false);originalRef.current=null;
  try{
   const checked=await inspectPurchaseFile(file);const parsed=await readPurchaseFile(file,setProgress);
   if(checked.hash!==parsed.hash)throw Error('Original bill changed');originalRef.current=file;
   if(parsed.lines.length>50)throw Error('Bill contains more than 50 material lines. This CRM limit requires a manual review.');
   const matched=suppliers.filter(s=>normalize(s.name)===normalize(parsed.dealer)),party=matched.length===1?matched[0].id:'';
   setPreview(URL.createObjectURL(file));
   setDraft({...parsed,reference:parsed.reference||'NO-BILL-'+parsed.hash.slice(0,20).toUpperCase(),missingRef:!parsed.reference,id:crypto.randomUUID(),fileName:file.name,party_id:party,location:'shop',lines:exactRows((parsed.lines.length?parsed.lines:[blank()]).map(l=>({...blank(),...l})),party)});
   setNewSupplier(parsed.dealer||'');
  }catch(e){setError(e.message||'File read failed')}finally{setBusy(false);setProgress('');lock.current=false;if(fileRef.current)fileRef.current.value=''}
 }
 async function addSupplier(){
  if(lock.current||!newSupplier.trim())return;
  const name=newSupplier.trim(),exists=suppliers.find(s=>normalize(s.name)===normalize(name));
  if(exists){patch('party_id',exists.id);return}
  lock.current=true;setBusy(true);setError('');
  try{const {data,error}=await supabase.rpc('crm_stock_action',{p_request_id:crypto.randomUUID(),p_action:'supplier',p_data:{name,phone:'',address:''}});if(error)throw error;setExtraSuppliers(a=>[...a,data]);revise(d=>({...d,party_id:data.id,lines:exactRows(d.lines,data.id)}));}
  catch(e){setError(e.message||'Supplier save failed')}finally{setBusy(false);lock.current=false}
 }
 const total=draft?.lines.reduce((n,l)=>n+Math.round(Number(l.quantity)*Number(l.rate)*100)/100,0)||0;
 const duplicate=draft&&docs.some(d=>d.kind==='purchase'&&d.supplier_id===draft.party_id&&String(d.reference).trim().toLowerCase()===draft.reference.trim().toLowerCase());
 const mismatch=draft?.total!=null&&Math.abs(draft.total-total)>.011;
 function history(name){return docs.filter(d=>d.kind==='purchase'&&d.supplier_id===draft.party_id).flatMap(d=>d.lines||[]).filter(l=>normalize(l.original_name)===normalize(name)).map(l=>l.product_id)}
 async function save(e){e.preventDefault();if(lock.current||(!documentSaved&&(!confirmed||duplicate||mismatch)))return;lock.current=true;setBusy(true);setError('');try{
  if(!documentSaved){const {error}=await supabase.rpc('crm_trade_action',{p_id:draft.id,p_action:'document',p_data:{kind:'purchase',party_id:draft.party_id,date:draft.date,due_date:draft.due_date,reference:draft.reference,location:draft.location,lines:draft.lines.map(l=>({product_id:l.product_id==='new'?null:l.product_id,new_name:l.product_id==='new'?l.new_name:null,original_name:l.original_name,quantity:l.quantity,rate:l.rate,update_purchase_price:l.update_purchase_price}))}});if(error)throw error;setDocumentSaved(true);}
  if(!originalRef.current)throw Error('Original file unavailable; attach it to the saved purchase bill.');
  await savePurchaseOriginal(supabase,draft.id,originalRef.current,draft.hash);originalRef.current=null;setDraft(null);setPreview('');setDocumentSaved(false);await onSaved();
 }catch(e){setError(e.message||'Import failed')}finally{setBusy(false);lock.current=false}}
 return <div style={box}><h3>Smart Bill Import / खरेदी बिल आयात</h3><input ref={fileRef} style={{...input,padding:7}} type="file" accept="application/pdf,.pdf,image/jpeg,image/png,.jpg,.jpeg,.png" disabled={busy||documentSaved} onChange={e=>read(e.target.files?.[0])}/><p>PDF, JPG किंवा PNG निवडा. फोटो/स्कॅनसाठी OCR वापरले जाते. ओळखलेली माहिती मूळ बिलाशी तपासा आणि Confirm करा.</p>
 {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}{busy&&<p role="status">{progress||'Processing...'}</p>}
 {draft&&<form onSubmit={save}><fieldset disabled={busy||documentSaved} style={{border:0,padding:0,minWidth:0}}><b>{draft.fileName}</b> {preview&&<a href={preview} target="_blank" rel="noreferrer">View original bill</a>}<p>Dealer in bill: {draft.dealer||'Not detected'}</p><p><b>{draft.lines.length} material lines · {draft.lines.reduce((n,l)=>n+Number(l.quantity||0),0)} Qty · {money(total)}</b> · {draft.lines.filter(l=>l.product_id).length} selected</p>{draft.usedOCR&&<p style={{color:'#a16207'}}>OCR reading – प्रत्येक नाव, दर आणि Quantity मूळ फोटोशी तपासा.</p>}{draft.skipped?.length>0&&<p style={{color:'#a16207'}}>Zero quantity: {draft.skipped.map(l=>l.name).join(', ')} (stock मध्ये समाविष्ट नाही)</p>}{draft.missingRef&&<p style={{color:'#a16207'}}>Bill number ओळखला नाही. Duplicate तपासण्यासाठी अंतर्गत file reference तयार केला आहे; मूळ Bill Number असल्यास तो टाका.</p>}
 {draft.warning&&<p style={{color:'#a16207'}}>काही माहिती वाचता आली नसेल किंवा OCR त्रुटी असू शकतात. मूळ बिलाशी सर्व ओळी तपासा; आवश्यक असल्यास हाताने जोडा.</p>}
 <div style={grid}><Field label="Supplier / Dealer"><select style={input} required value={draft.party_id} onChange={e=>revise(d=>({...d,party_id:e.target.value,lines:exactRows(d.lines,e.target.value)}))}><option value="">Select supplier</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>{!draft.party_id&&<div><Field label="New dealer name"><input style={input} maxLength={250} value={newSupplier} onChange={e=>setNewSupplier(e.target.value)}/></Field><button type="button" style={button} onClick={addSupplier} disabled={!newSupplier.trim()||busy}>+ Save Dealer</button></div>}<Field label="Bill number / Reference"><input style={input} required maxLength={250} value={draft.reference} onChange={e=>patch('reference',e.target.value)}/></Field><Field label="Bill date"><input style={input} type="date" required value={draft.date} onChange={e=>patch('date',e.target.value)}/></Field><Field label="Due date"><input style={input} type="date" min={draft.date} value={draft.due_date} onChange={e=>patch('due_date',e.target.value)}/></Field><Field label="Stock location"><select style={input} value={draft.location} onChange={e=>patch('location',e.target.value)}><option value="shop">Shop</option><option value="godown">Godown</option></select></Field></div>
 {draft.lines.map((l,i)=>{const matches=suggestions(l.original_name,catalog.products,history(l.original_name));const selected=catalog.products.find(p=>p.id===l.product_id);return <div key={i} style={box}><Field label="Dealer bill material"><input style={input} required maxLength={250} value={l.original_name} onChange={e=>row(i,'original_name',e.target.value)}/></Field>
 {matches.length>0&&<><b>Suggested correction / सुझवलेले नाव</b><div style={{display:'flex',flexWrap:'wrap',gap:6,marginTop:6}}>{matches.map(p=><button type="button" key={p.id} style={{...button,background:l.product_id===p.id?'#e1f2f5':'#fff'}} onClick={()=>row(i,'product_id',p.id)}>{p.name} {p.alias?'· Saved match':''} {p.differentSize?'· Check size/model':''}</button>)}</div></>}
 <Field label="Search other CRM material"><input style={input} type="search" value={l.search} onChange={e=>row(i,'search',e.target.value)}/></Field><Field label="Confirm material"><select style={input} required value={l.product_id} onChange={e=>row(i,'product_id',e.target.value)}><option value="">Select matching material</option>{catalog.products.filter(p=>p.id===l.product_id||normalize(p.name+' '+p.sku).includes(normalize(l.search))).map(p=><option key={p.id} value={p.id}>{p.name} · {p.sku}</option>)}<option value="new">+ Create new material</option></select></Field>
 {selected&&normalize(selected.name)!==normalize(l.original_name)&&<p style={{color:'#a16207'}}>Correction: {l.original_name} → {selected.name}. Size / model तपासा.</p>}
 {l.product_id==='new'&&<Field label="New CRM material name"><input style={input} required maxLength={250} value={l.new_name} onChange={e=>row(i,'new_name',e.target.value)}/></Field>}
 <div style={grid}><Field label="Quantity"><input type="number" min=".001" max="1000000" step=".001" style={input} required value={l.quantity} onChange={e=>row(i,'quantity',e.target.value)}/></Field><Field label="Purchase rate ₹"><input type="number" min="0" max="10000000" step=".01" style={input} required value={l.rate} onChange={e=>row(i,'rate',e.target.value)}/></Field></div>
 <p><b>{money(Number(l.quantity)*Number(l.rate))}</b>{selected?.purchase_price!=null&&' · Previous purchase rate '+money(selected.purchase_price)}</p><label><input type="checkbox" checked={l.update_purchase_price} onChange={e=>row(i,'update_purchase_price',e.target.checked)}/> Update default purchase price</label><br/>{draft.lines.length>1&&<button style={button} type="button" onClick={()=>revise(d=>({...d,lines:d.lines.filter((_,j)=>j!==i)}))}>Remove</button>}</div>})}
 <button type="button" style={button} disabled={draft.lines.length>=50} onClick={()=>revise(d=>({...d,lines:[...d.lines,blank()]}))}>+ Add row</button>
 <p><b>Import total: {money(total)}</b>{draft.total!=null?' · Bill total: '+money(draft.total):''}</p>{draft.received>0&&<p>Bill received: {money(draft.received)}. Record actual payment separately after import.</p>}
 {draft.total==null&&<p style={{color:'#a16207'}}>Bill total ओळखला नाही; मूळ बिलाशी बेरीज तपासा.</p>}{mismatch&&<p role="alert" style={{color:'#b91c1c'}}>Bill total आणि ओळींची बेरीज जुळत नाही. कृपया तपासा.</p>}{duplicate&&<p role="alert" style={{color:'#b91c1c'}}>Same supplier bill number already exists.</p>}
 <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> मी मूळ बिल, Material, Quantity, दर आणि location तपासले आहेत. Confirm stock update.</label><div style={{display:'flex',gap:8,marginTop:10}}><button style={{...button,background:'#117b96',color:'white',opacity:(!confirmed||duplicate||mismatch)?0.5:1}} type="submit" disabled={!confirmed||duplicate||mismatch||busy}>Confirm Import</button><button style={button} type="button" onClick={()=>{setDraft(null);setPreview('');originalRef.current=null;}}>Cancel</button></div></fieldset>{documentSaved&&<div role="status" style={box}><p>Purchase saved / स्टॉक अपडेट झाला. मूळ बिल अजून पडताळलेले नाही. Retry केल्याने Stock पुन्हा वाढणार नाही.</p><button type="submit" style={button} disabled={busy}>Retry original bill upload</button><button type="button" style={button} disabled={busy} onClick={async()=>{originalRef.current=null;setDraft(null);setPreview('');setDocumentSaved(false);await onSaved();}}>Finish; attach original from purchase record later</button></div>}</form>}
 </div>
}
