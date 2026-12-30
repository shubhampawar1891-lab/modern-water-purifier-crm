import React,{useState,useRef} from 'react';
import {normalize,suggestions,parsePages} from './purchaseParser.mjs';
const input={width:'100%',boxSizing:'border-box',padding:10,border:'1px solid #cbd5e1',borderRadius:8,fontSize:16,background:'#fff',color:'#172033'};
const box={padding:14,border:'1px solid #dbe4ec',borderRadius:10,margin:'12px 0'};
const grid={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,180px),1fr))',gap:10};
const button={padding:'10px 14px',borderRadius:8,border:'1px solid #117b96',background:'#fff',color:'#117b96',fontWeight:700,cursor:'pointer'};
const money=n=>'₹'+Number(n).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const blank=()=>({original_name:'',quantity:'1',rate:'',product_id:'',new_name:'',search:'',update_purchase_price:false});
const Field=({label,children})=><label style={{display:'block',margin:'8px 0',fontWeight:600}}>{label}{children}</label>;
export default function PurchaseImport({supabase,catalog,docs,onSaved}){
 const [draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(false);
 const lock=useRef(false),fileRef=useRef(null);
 const revise=(fn)=>{setConfirmed(false);setDraft(d=>fn(d))};
 const patch=(k,v)=>revise(d=>({...d,[k]:v}));
 const row=(i,k,v)=>revise(d=>({...d,lines:d.lines.map((l,j)=>i===j?{...l,[k]:v,...(k==='original_name'?{product_id:'',new_name:''}:{})}:l)}));
 async function read(file){
  if(!file||lock.current)return;lock.current=true;setBusy(true);setError('');setDraft(null);setConfirmed(false);
  try{
   if(file.size>15*1024*1024)throw Error('PDF 15 MB पेक्षा लहान असावी.');
   const pdfjs=await import('pdfjs-dist/build/pdf.mjs');
   const worker=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;pdfjs.GlobalWorkerOptions.workerSrc=worker;
   const doc=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false}).promise;
   let parsed;try{if(doc.numPages>20)throw Error('Maximum 20 pages per bill');const pages=[];for(let i=1;i<=doc.numPages;i++)pages.push((await (await doc.getPage(i)).getTextContent()).items);parsed=parsePages(pages);}finally{await doc.destroy()}
   const suppliers=catalog.suppliers.filter(s=>normalize(s.name)===normalize(parsed.dealer));
   setDraft({...parsed,id:crypto.randomUUID(),fileName:file.name,party_id:suppliers.length===1?suppliers[0].id:'',location:'shop',lines:(parsed.lines.length?parsed.lines:[blank()]).map(l=>({...blank(),...l}))});
  }catch(e){setError(e.message||'PDF read failed')}finally{setBusy(false);lock.current=false;if(fileRef.current)fileRef.current.value=''}
 }
 const total=draft?.lines.reduce((n,l)=>n+Math.round(Number(l.quantity)*Number(l.rate)*100)/100,0)||0;
 const duplicate=draft&&docs.some(d=>d.kind==='purchase'&&d.supplier_id===draft.party_id&&String(d.reference).trim().toLowerCase()===draft.reference.trim().toLowerCase());
 const mismatch=draft?.total!=null&&Math.abs(draft.total-total)>.011;
 function history(name){return docs.filter(d=>d.kind==='purchase'&&d.supplier_id===draft.party_id).flatMap(d=>d.lines||[]).filter(l=>normalize(l.original_name)===normalize(name)).map(l=>l.product_id)}
 async function save(e){e.preventDefault();if(lock.current||!confirmed||duplicate||mismatch)return;lock.current=true;setBusy(true);setError('');try{
  const {error}=await supabase.rpc('crm_trade_action',{p_id:draft.id,p_action:'document',p_data:{kind:'purchase',party_id:draft.party_id,date:draft.date,due_date:draft.due_date,reference:draft.reference,location:draft.location,lines:draft.lines.map(l=>({product_id:l.product_id==='new'?null:l.product_id,new_name:l.product_id==='new'?l.new_name:null,original_name:l.original_name,quantity:l.quantity,rate:l.rate,update_purchase_price:l.update_purchase_price}))}});if(error)throw error;setDraft(null);await onSaved();
 }catch(e){setError(e.message||'Import failed')}finally{setBusy(false);lock.current=false}}
 return <div style={box}><h3>Import Purchase PDF / खरेदी बिल आयात</h3><input ref={fileRef} style={{...input,padding:7}} type="file" accept="application/pdf,.pdf" disabled={busy} onChange={e=>read(e.target.files?.[0])}/><p>PDF मधील साहित्य तपासा, CRM मधील नाव निवडा आणि Confirm करा. स्कॅन केलेल्या बिलासाठी हाताने माहिती भरा.</p>
 {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}{busy&&<p>Processing...</p>}
 {draft&&<form onSubmit={save}><fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}><b>{draft.fileName}</b><p>Dealer in PDF: {draft.dealer||'Not detected'}</p>
 {draft.warning&&<p style={{color:'#a16207'}}>PDF मधील काही माहिती वाचता आली नाही. मूळ बिलाशी सर्व ओळी तपासा, आवश्यक असल्यास हाताने जोडा.</p>}
 <div style={grid}><Field label="Supplier / Dealer"><select style={input} required value={draft.party_id} onChange={e=>patch('party_id',e.target.value)}><option value="">Select supplier</option>{catalog.suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field><Field label="Bill number"><input style={input} required maxLength={250} value={draft.reference} onChange={e=>patch('reference',e.target.value)}/></Field><Field label="Bill date"><input style={input} type="date" required value={draft.date} onChange={e=>patch('date',e.target.value)}/></Field><Field label="Due date"><input style={input} type="date" min={draft.date} value={draft.due_date} onChange={e=>patch('due_date',e.target.value)}/></Field><Field label="Stock location"><select style={input} value={draft.location} onChange={e=>patch('location',e.target.value)}><option value="shop">Shop</option><option value="godown">Godown</option></select></Field></div>
 {draft.lines.map((l,i)=>{const matches=suggestions(l.original_name,catalog.products,history(l.original_name));const selected=catalog.products.find(p=>p.id===l.product_id);return <div key={i} style={box}><Field label="Dealer bill material"><input style={input} required maxLength={250} value={l.original_name} onChange={e=>row(i,'original_name',e.target.value)}/></Field>
 {matches.length>0&&<><b>Suggested correction / सुझवलेले नाव</b><div style={{display:'flex',flexWrap:'wrap',gap:6,marginTop:6}}>{matches.map(p=><button type="button" key={p.id} style={{...button,background:l.product_id===p.id?'#e1f2f5':'#fff'}} onClick={()=>row(i,'product_id',p.id)}>{p.name} {p.alias?'· Saved match':''} {p.differentSize?'· Check size/model':''}</button>)}</div></>}
 <Field label="Search other CRM material"><input style={input} type="search" value={l.search} onChange={e=>row(i,'search',e.target.value)}/></Field><Field label="Confirm material"><select style={input} required value={l.product_id} onChange={e=>row(i,'product_id',e.target.value)}><option value="">Select matching material</option>{catalog.products.filter(p=>p.id===l.product_id||normalize(p.name+' '+p.sku).includes(normalize(l.search))).map(p=><option key={p.id} value={p.id}>{p.name} · {p.sku}</option>)}<option value="new">+ Create new material</option></select></Field>
 {selected&&normalize(selected.name)!==normalize(l.original_name)&&<p style={{color:'#a16207'}}>Correction: {l.original_name} → {selected.name}. Size / model तपासा.</p>}
 {l.product_id==='new'&&<Field label="New CRM material name"><input style={input} required maxLength={250} value={l.new_name} onChange={e=>row(i,'new_name',e.target.value)}/></Field>}
 <div style={grid}><Field label="Quantity"><input type="number" min=".001" max="1000000" step=".001" style={input} required value={l.quantity} onChange={e=>row(i,'quantity',e.target.value)}/></Field><Field label="Purchase rate ₹"><input type="number" min="0" max="10000000" step=".01" style={input} required value={l.rate} onChange={e=>row(i,'rate',e.target.value)}/></Field></div>
 <p><b>{money(Number(l.quantity)*Number(l.rate))}</b>{selected?.purchase_price!=null&&' · Previous purchase rate '+money(selected.purchase_price)}</p><label><input type="checkbox" checked={l.update_purchase_price} onChange={e=>row(i,'update_purchase_price',e.target.checked)}/> Update default purchase price</label><br/>{draft.lines.length>1&&<button style={button} type="button" onClick={()=>revise(d=>({...d,lines:d.lines.filter((_,j)=>j!==i)}))}>Remove</button>}</div>})}
 <button type="button" style={button} disabled={draft.lines.length>=50} onClick={()=>revise(d=>({...d,lines:[...d.lines,blank()]}))}>+ Add row</button>
 <p><b>Import total: {money(total)}</b>{draft.total!=null?' · PDF total: '+money(draft.total):''}</p>{draft.received>0&&<p>PDF received: {money(draft.received)}. Record actual payment separately after import.</p>}
 {mismatch&&<p role="alert" style={{color:'#b91c1c'}}>PDF total आणि ओळींची बेरीज जुळत नाही. कृपया तपासा.</p>}{duplicate&&<p role="alert" style={{color:'#b91c1c'}}>Same supplier bill number already exists.</p>}
 <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> मी PDF, Material, Quantity, दर आणि location तपासले आहेत. Confirm stock update.</label><div style={{display:'flex',gap:8,marginTop:10}}><button style={{...button,background:'#117b96',color:'white',opacity:(!confirmed||duplicate||mismatch)?0.5:1}} type="submit" disabled={!confirmed||duplicate||mismatch||busy}>Confirm Import</button><button style={button} type="button" onClick={()=>setDraft(null)}>Cancel</button></div></fieldset></form>}
 </div>
}
