import React,{useState,useEffect,useRef} from 'react';
import {CARD_BUCKET,CARD_TYPES,blankCard,blankCoverage,blankVisit,cardPhone,reviewCard,readCardFile,prepareCardFile,readCardOCR,readCloudCardOCR,parseServiceCardOCR,cardPath,manualCardHash} from './serviceCardImport.mjs';
const panel={border:'1px solid #c9dce5',borderRadius:12,padding:14,margin:'14px 0',background:'#f5fafb',minWidth:0,overflowWrap:'anywhere'};
const input={display:'block',width:'100%',maxWidth:'100%',minWidth:0,boxSizing:'border-box',padding:10,fontSize:16,border:'1px solid #bacbd6',borderRadius:8,color:'#142d43',background:'#fff'};
const btn={minHeight:44,padding:'9px 13px',borderRadius:8,border:'1px solid #9cb9c9',background:'#fff',color:'#16445a',fontWeight:650,cursor:'pointer'};
const primary={...btn,background:'#117b96',borderColor:'#117b96',color:'#fff'};
const grid={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,210px),1fr))',gap:10,margin:'12px 0'};
const rowStyle={border:'1px solid #d5e5ec',background:'#fff',padding:10,borderRadius:8,marginBottom:8};
const fields=[['name','ग्राहक नाव / Name'],['phone','मुख्य मोबाईल / Primary mobile'],['alternate','दुसरा मोबाईल / Alternate'],['area','परिसर / Area'],['address','पत्ता / Address'],['model','मॉडेल / Model'],['installation','Installation date'],['lastService','Last Service / शेवटची सेवा'],['nextService','Next Service / पुढील बाकी सेवा'],['note','नोंद / Notes']];
const listFields='id,created_at,created_by,source_sha256,source_kind,photo_mime,photo_size,photo_path,card_data,status,customer_id,imported_at';
function Field({label,value,onChange,type='text',maxLength,disabled=false,textarea=false}){
 return <label style={{display:'block',fontSize:14,fontWeight:650,minWidth:0}}>{label}{textarea?<textarea style={input} rows={2} value={value??''} onChange={e=>onChange(e.target.value)} disabled={disabled} maxLength={maxLength}/>:<input style={input} type={type} value={value??''} onChange={e=>onChange(e.target.value)} maxLength={maxLength} disabled={disabled}/>}</label>;
}
const choices={coverage:['','Warranty','AMC'],visits:['','Installation','Free Service','One-time Service','AMC Contract','Other']};
function Select({label,value,onChange,options,disabled}){return <label style={{fontSize:14,fontWeight:650}}>{label}<select aria-label={label} style={input} value={value??''} onChange={e=>onChange(e.target.value)} disabled={disabled}>{options.map(v=><option key={v} value={v}>{v||'Select / निवडा'}</option>)}</select></label>}
export default function ServiceCardImport({supabase,role,customers=[],onImported}){
 const [expanded,setExpanded]=useState(false),[source,setSource]=useState(null),[manual,setManual]=useState(false),[preview,setPreview]=useState(''),[rotation,setRotation]=useState(0),[card,setCard]=useState(blankCard),[ocr,setOCR]=useState(null),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[progress,setProgress]=useState(''),[records,setRecords]=useState([]),[selected,setSelected]=useState(null),[photo,setPhoto]=useState(null),[existing,setExisting]=useState(''),[shared,setShared]=useState(false),[finalChecked,setFinalChecked]=useState(false),[page,setPage]=useState(0),[hasMore,setHasMore]=useState(false);
 const camera=useRef(null),gallery=useRef(null),lock=useRef(false),previewUrl=useRef(''),photoUrl=useRef('');
 const allowed=['owner','manager','staff'].includes(role);const owner=role==='owner'; const previewOnly=!['crm.modernwaterpurifier.in','modern-water-purifier-crm.pages.dev'].includes(window.location.hostname);
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);if(photoUrl.current)URL.revokeObjectURL(photoUrl.current);}},[]);
 const op=async fn=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');setMessage('');try{await fn()}catch(e){if(alive.current)setError(e.message||'कार्ड आयात पूर्ण झाली नाही.');}finally{lock.current=false;if(alive.current){setBusy(false);setProgress('')}}};
 async function load(p=0){if(previewOnly){setRecords([]);setPage(0);setHasMore(false);return;}const {data,error}=await supabase.from('crm_service_card_imports').select(listFields).order('created_at',{ascending:false}).order('id').range(p*50,p*50+49);if(error)throw Error('Card Import backend तयार नसल्यास administrator शी संपर्क साधा. '+error.message);if(alive.current){setRecords(data||[]);setPage(p);setHasMore((data||[]).length===50);}}
 async function choose(e){const f=e.target.files?.[0];e.target.value='';if(!f)return;await op(async()=>{if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);previewUrl.current="";setPreview("");setSource(null);setManual(false);setRotation(0);setCard(blankCard());setOCR(null);setChecked(false);setSelected(null);setPhoto(null);setProgress("फोटो तयार करत आहे…");const x=await prepareCardFile(f);if(!alive.current)return;previewUrl.current=URL.createObjectURL(x.file);setPreview(previewUrl.current);setSource(x);})}
 function startManual(){if(busy)return;if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);previewUrl.current='';setPreview('');setSource(null);setManual(true);setExpanded(true);setRotation(0);setCard(blankCard());setOCR(null);setChecked(false);setSelected(null);setPhoto(null);setError('');setMessage('');op(()=>load(0));}
 function patch(k,v){setChecked(false);setCard(old=>({...old,[k]:v}));}
 function patchRow(k,i,field,v){setChecked(false);setCard(old=>({...old,[k]:old[k].map((r,j)=>{if(i!==j)return r;const next={...r,[field]:v};if(k==='visits'){if(field==='kind'&&v==='Free Service')return {...next,charged:r.charged||'0',paid:r.paid||'0',paidDate:Number(r.paid)>0?r.paidDate||'':''};if(field==='kind'&&r.kind==='Free Service'&&v!=='Free Service'&&Number(r.charged||0)===0&&Number(r.paid||0)===0)return {...next,charged:'',paid:'',paidDate:''};if(field==='paid'&&(!v.trim()||Number(v)===0))next.paidDate='';}return next;})}));}
 function addRow(k){setChecked(false);setCard(old=>({...old,[k]:[...old[k],k==='coverage'?blankCoverage():blankVisit()]}));}
 function removeRow(k,i){setChecked(false);setCard(old=>({...old,[k]:old[k].filter((_,j)=>i!==j)}));}
 async function recognize(cloud=false){if(!source)return;await op(async()=>{setOCR(null);setChecked(false);if(cloud)setProgress("Cloudflare: हस्ताक्षर वाचत आहे…");const r=cloud?await readCloudCardOCR(supabase,source.file,rotation):await readCardOCR(source.file,rotation,setProgress);setOCR(r);const proposed=parseServiceCardOCR(r.text);
 setCard(old=>({...old,...Object.fromEntries(Object.entries(proposed).filter(([k,v])=>Array.isArray(v)?v.length>0&&!old[k].length:v&&!old[k])),}));setMessage('OCR च्या सूचना भरल्या आहेत. मूळ कार्ड पाहून प्रत्येक ओळ तपासा; न वाचलेली माहिती हाताने भरा.');});}
 async function verifyBytes(path,hash){const {data,error}=await supabase.storage.from(CARD_BUCKET).download(path);if(error||!data)throw Error('कार्ड फोटो पडताळता आला नाही.');const found=await readCardFile(data);if(found.hash!==hash)throw Error('फोटो checksum जुळला नाही.');return data;}
 async function saveReview(){if(previewOnly||(!source&&!manual)||!checked)return;const validated=reviewCard(card);if(!validated.ok){setError(validated.errors.join(' · '));return;}
 await op(async()=>{
  const session=await supabase.auth.getUser();if(session.error||!session.data?.user?.id)throw Error('Login आवश्यक.');
  const user=session.data.user.id;
  const hash=manual?await manualCardHash(validated.data):source.hash;
  let {data:rec,error}=await supabase.from('crm_service_card_imports').select(listFields).eq('source_sha256',hash).maybeSingle();if(error)throw error;
  if(rec&&rec.status==='imported')throw Error('हा मूळ कार्ड फोटो आधीच import झाला आहे.');
  if(rec&&rec.created_by!==user)throw Error('हा कार्ड फोटो दुसऱ्या वापरकर्त्याने आधीच review मध्ये ठेवला आहे.');
  if(rec&&JSON.stringify(reviewCard(rec.card_data).data)!==JSON.stringify(validated.data))throw Error('हा फोटो आधीच्या review मध्ये आहे. त्यातील माहिती बदलू नका; आधीची नोंद तपासा.');
  if(!rec){
   const id=crypto.randomUUID();const created=await supabase.from('crm_service_card_imports').insert({id,source_sha256:hash,source_kind:manual?'manual':'photo',photo_mime:manual?null:source.mime,photo_size:manual?null:source.file.size,card_data:validated.data}).select(listFields).single();
   if(created.error)throw created.error;rec=created.data;
  }
  if(!manual){
  const path=cardPath(rec.id,source.mime);
  if(path!==rec.photo_path)throw Error('Invalid original path');
  const uploaded=await supabase.storage.from(CARD_BUCKET).upload(path,source.file,{contentType:source.mime,upsert:false,cacheControl:'0'});
  if(uploaded.error){try{await verifyBytes(path,source.hash)}catch{throw Error('Review जतन झाले, पण फोटो सेव्ह झाला नाही. तोच फोटो निवडून पुन्हा तपासा.');}}
  else await verifyBytes(path,source.hash);
  }
  setMessage(manual?'Manual review जतन झाला. Owner Confirm केल्यावर ग्राहक व इतिहास जोडला जाईल.':'Review आणि कार्डाची फोटो प्रत सुरक्षित जतन झाली. Owner Confirm केल्यावरच ग्राहक/इतिहास import होईल.');setManual(false);setChecked(false);setCard(blankCard());setSource(null);setOCR(null);if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);previewUrl.current='';setPreview('');await load(0);
 });}
 async function viewRecord(rec){await op(async()=>{setSelected(rec);setExisting('');setShared(false);setFinalChecked(false);setPhoto(null);if(photoUrl.current)URL.revokeObjectURL(photoUrl.current);photoUrl.current='';if(rec.source_kind==='manual')return;const data=await verifyBytes(rec.photo_path,rec.source_sha256);photoUrl.current=URL.createObjectURL(data);setPhoto({id:rec.id,url:photoUrl.current});});}
 const matched=selected?customers.filter(c=>cardPhone(c.phone)===selected.card_data.phone||selected.card_data.alternate&&cardPhone(c.phone)===selected.card_data.alternate):[];
 const primaryMatches=matched.filter(c=>cardPhone(c.phone)===selected?.card_data?.phone);
 async function confirmImport(){
  if(previewOnly||!owner||!selected||selected.status!=='reviewed'||!finalChecked||(selected.source_kind!=='manual'&&photo?.id!==selected.id)||(!existing&&matched.length&&!shared))return;
  await op(async()=>{
   const {data,error}=await supabase.rpc('crm_confirm_service_card',{p_card_id:selected.id,p_existing_customer_id:existing||null,p_allow_shared:shared});if(error)throw error;
   setMessage('ग्राहक व तपासलेला सेवा इतिहास जोडला. AMC व जुन्या पेमेंटची नोंद संबंधित विभागात स्वतंत्र इतिहास म्हणून दिसेल.');setFinalChecked(false);setSelected(null);setPhoto(null);setExisting('');await load(0);try{await onImported?.(data)}catch{setMessage('Import झाला. ग्राहक यादी Refresh करा.')}
  });
 }
 if(!allowed)return null;
 return <div style={panel} aria-label="Service Card Photo Import">
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><strong>📷 Service Card Photo Import / सेवा कार्ड आयात</strong><button type="button" style={primary} disabled={busy} onClick={startManual}>+ Old Customer – Manual Entry / जुना ग्राहक</button><button type="button" style={primary} disabled={busy} onClick={()=>{if(expanded){setExpanded(false)}else{setExpanded(true);op(()=>load(0));}}}>{expanded?'Close / बंद':'उघडा / Open'}</button></div>
  {expanded&&<div>
   <p>{previewOnly&&<strong>Test preview: फक्त चाचणी; Save/Confirm बंद. </strong>}Local OCR डिव्हाइसवर चालतो. Cloud OCR निवडल्यावर केवळ निवडलेला फोटो Cloudflare कडे वाचण्यासाठी पाठवला जातो. हस्ताक्षर अचूक असेलच असे नाही. कोणताही डेटा Confirm शिवाय सेव्ह होत नाही.</p>
   <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
    <input ref={camera} type="file" accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif" capture="environment" onChange={choose} disabled={busy} hidden/>
    <input ref={gallery} type="file" accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif" onChange={choose} disabled={busy} hidden/>
    <button type="button" style={primary} disabled={busy} onClick={()=>camera.current?.click()}>📷 Camera</button>
    <button type="button" style={btn} disabled={busy} onClick={()=>gallery.current?.click()}>Gallery / फोटो निवडा</button>
   </div><p style={{fontSize:13}}>JPG / PNG / समर्थित HEIC, 30 MB पर्यंत निवडा. मोठा फोटो किंवा HEIC फोनवरच JPG (5 MB पर्यंत) होईल. लहान JPG/PNG मूळ स्वरूपात; तयार प्रत खासगी Storage मध्ये जतन होईल.</p>
   {progress&&!source&&<p role="status">{progress}</p>}{(source||manual)&&<>
    {manual&&<h3>Old Customer – Manual Entry / फोटोशिवाय जुनी नोंद</h3>}
    {source&&<>
    {source.compressed&&<p role="status" style={{color:"#166534",fontWeight:650}}>फोटो तयार: {(source.originalSize/1048576).toFixed(1)} MB → {(source.file.size/1048576).toFixed(1)} MB JPG. मूळ फोन फोटो बदललेला नाही.</p>}
    <div style={{height:230,overflow:'hidden',display:'grid',placeItems:'center',background:'#fff',borderRadius:8}}><img src={preview} alt="Service card photo preview" style={{maxHeight:215,maxWidth:'100%',objectFit:'contain',transform:'rotate('+rotation+'deg)'}}/></div>
    <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}><button type="button" style={btn} disabled={busy} onClick={()=>{setRotation(r=>(r+90)%360);setChecked(false)}}>Rotate 90°</button><button type="button" style={primary} disabled={busy} onClick={()=>recognize(true)}>Read handwriting / Cloud OCR</button><button type="button" style={btn} disabled={busy} onClick={()=>recognize(false)}>Local OCR / डिव्हाइसवर</button></div>
    {progress&&<p role="status">{progress}</p>}{ocr&&<details><summary>OCR text · तपासणी आवश्यक</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:180,overflow:'auto'}}>{ocr.text||'No text detected. Fill manually.'}</pre></details>}</>}
    <h3>ग्राहक माहिती तपासा</h3><div style={grid}>{fields.map(([k,l])=><Field key={k} label={l} value={card[k]} onChange={v=>patch(k,v)} textarea={['address','note'].includes(k)} type={['installation','lastService','nextService'].includes(k)?'date':k==='phone'||k==='alternate'?'tel':'text'} disabled={busy}/>)}<Select label="ग्राहक प्रकार / Type (unknown allowed)" options={CARD_TYPES} value={card.customerType} onChange={v=>patch('customerType',v)} disabled={busy}/></div>
    <p style={{fontSize:13}}>शेवटची झालेली व पुढील बाकी सर्व्हिस अचूक टाका. झालेल्या सेवांच्या तारखांवरून शेवटची तारीखही येईल. जुनी बाकी तारीख चालेल.</p><h3>Warranty / AMC on original card</h3><p style={{fontSize:13}}>मूळ तारखा व रक्कम जशी लिहिली आहे तशी नोंदवा. या रकमेवरून कोणतीही नवीन थकबाकी किंवा receipt तयार होणार नाही.</p>
    {card.coverage.map((v,i)=><div key={i} style={rowStyle}><div style={grid}><Select label="Coverage type" value={v.type} options={choices.coverage} onChange={x=>patchRow('coverage',i,'type',x)} disabled={busy}/><Field label="From" value={v.start} type="date" onChange={x=>patchRow('coverage',i,'start',x)} disabled={busy}/><Field label="To" value={v.end} type="date" onChange={x=>patchRow('coverage',i,'end',x)} disabled={busy}/><Field label="Written amount ₹ (optional)" value={v.charged} onChange={x=>patchRow('coverage',i,'charged',x)} disabled={busy}/></div><button type="button" style={btn} onClick={()=>removeRow('coverage',i)} disabled={busy}>Remove</button></div>)}
    <button type="button" style={btn} disabled={busy||card.coverage.length>=12} onClick={()=>addRow('coverage')}>+ Coverage</button>
    <h3>जुना सेवा इतिहास / Visits</h3><p style={{fontSize:13}}>प्रत्येक झालेली सेवा स्वतंत्र ओळीत. रक्कम लिहिलेली व प्रत्यक्ष मिळालेली रक्कम वेगळी; पेमेंट माहीत नसेल रिकामे ठेवा. Free Service निवडल्यास शुल्क आणि प्राप्ती ₹0. अतिरिक्त पार्टचे शुल्क असेल तर रक्कम बदलता येईल; पैसे मिळाले असतील तरच Payment Date भरा.</p>
    <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBottom:8}}><button type="button" style={btn} disabled={busy||card.visits.length>=30} onClick={()=>{setChecked(false);setCard(old=>({...old,visits:[...old.visits,{...blankVisit(),date:old.installation,kind:'Installation',work:'New Machine Installation'}]}));}}>+ Installation / विक्री</button><button type="button" style={btn} disabled={busy||card.visits.length>=30} onClick={()=>{setChecked(false);setCard(old=>({...old,visits:[...old.visits,{...blankVisit(),kind:'Free Service',work:'Free Service',charged:'0',paid:'0',paidDate:''}]}));}}>+ Free Service / फ्री सर्व्हिस</button></div>
    {card.visits.map((v,i)=><div key={i} style={rowStyle}><b>{v.kind==='Installation'?'Installation / विक्री': 'Visit '+(i+1)+' / सेवा नोंद'}</b><div style={grid}><Field label="Visit date" type="date" value={v.date} onChange={x=>patchRow('visits',i,'date',x)} disabled={busy}/><Select label="Work type" value={v.kind} options={choices.visits} onChange={x=>patchRow('visits',i,'kind',x)} disabled={busy}/><Field label="Work done" textarea value={v.work} onChange={x=>patchRow('visits',i,'work',x)} disabled={busy}/><Field label="Parts changed" value={v.parts} onChange={x=>patchRow('visits',i,'parts',x)} disabled={busy}/><Field label="Written amount ₹ (optional)" value={v.charged} onChange={x=>patchRow('visits',i,'charged',x)} disabled={busy}/><Field label="Received amount ₹ / प्रत्यक्ष मिळाले (optional)" value={v.paid} onChange={x=>patchRow('visits',i,'paid',x)} disabled={busy}/><Field label="Payment date / पैसे मिळाल्याची तारीख" type="date" value={v.paidDate} onChange={x=>patchRow('visits',i,'paidDate',x)} disabled={busy||!(Number(v.paid)>0)}/>{v.paidDate&&<button type="button" style={btn} disabled={busy} onClick={()=>patchRow('visits',i,'paidDate','')}>Clear Payment Date / तारीख काढा</button>}</div><button type="button" style={btn} onClick={()=>removeRow('visits',i)} disabled={busy}>Remove</button></div>)}
    <button type="button" style={btn} disabled={busy||card.visits.length>=30} onClick={()=>addRow('visits')}>+ Visit</button>
    <p><label><input type="checkbox" checked={checked} disabled={busy} onChange={e=>setChecked(e.target.checked)}/> मूळ कार्डाशी नाव, दोन्ही मोबाइल, पत्ता, मॉडेल, वर्ष आणि सर्व सेवा तपशील तपासले आहेत.</label></p>
    <button type="button" style={primary} disabled={previewOnly||busy||!checked} onClick={saveReview}>{manual?'Save reviewed manual entry':'Save reviewed card & photo'}</button>
   </>}
   <hr/><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}><h3>Saved cards / Import review</h3><button type="button" style={btn} disabled={busy} onClick={()=>op(()=>load(0))}>Refresh</button></div>
   {records.length===0&&<p>अद्याप या पानावर कार्ड नाही.</p>}
   {records.map(r=><div key={r.id} style={rowStyle}><b>{r.card_data?.name||'Card'} · {r.source_kind==='manual'?'Manual':'Photo'} · {r.status==='imported'?'Imported':'Awaiting Owner approval'}</b><p style={{fontSize:13}}>{new Date(r.created_at).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})} · {r.card_data?.visits?.length||0} visits · {r.card_data?.coverage?.length||0} coverage entries</p><button type="button" style={btn} disabled={busy} onClick={()=>viewRecord(r)}>View card / Review</button></div>)}
   <div style={{display:'flex',gap:8}}><button type="button" style={btn} disabled={busy||page===0} onClick={()=>op(()=>load(page-1))}>Previous</button><button type="button" style={btn} disabled={busy||!hasMore} onClick={()=>op(()=>load(page+1))}>Next</button></div>
   {selected&&<div style={rowStyle}><h3>{selected.card_data.name} · {selected.status}</h3>
    {selected.source_kind==='manual'?<p>Manual entry / फोटो नाही</p>:photo?.id===selected.id?<img src={photo.url} alt="Saved service card photo" style={{maxWidth:'100%',maxHeight:550,objectFit:'contain'}}/>:<p>जतन केलेला फोटो पडताळलेला नाही. त्याच फोटोचा Upload retry करा.</p>}
    <div style={grid}>{fields.map(([k,l])=><div key={k}><b>{l}</b><br/>{String(selected.card_data[k]||'—')}</div>)}</div>
    {(selected.card_data.coverage||[]).map((v,i)=><p key={'c'+i}>{v.type} · {v.start} ते {v.end} · {v.charged?'₹'+v.charged+' (card amount)':'—'}</p>)}
    {(selected.card_data.visits||[]).map((v,i)=><p key={'v'+i}>{v.date} · {v.kind} · {v.work} · {v.parts} · {v.charged?'₹'+v.charged+' (card amount)':''} {v.paid!==undefined&&v.paid!==''?' · Received ₹'+v.paid+' '+(v.paidDate||''):' · Received unverified'}</p>)}
    {owner&&selected.status==='reviewed'&&<><h4>Final import / अंतिम पडताळणी</h4><p>नवीन ग्राहक व जुना सेवा इतिहास जोडला जाईल. जुना AMC आणि पेमेंट इतिहास स्वतंत्र दिसेल; चालू हिशोब/स्टॉक बदलणार नाही. Existing customer निवडल्यास त्याची माहिती overwrite होणार नाही.</p>
     {matched.length>0&&<><p>समान मुख्य किंवा दुसरा नंबर: {matched.map(c=>c.name).join(', ')}</p><label>Link to existing customer (only same primary mobile)<select style={input} value={existing} onChange={e=>{setExisting(e.target.value);setShared(false);setFinalChecked(false);}}><option value="">New customer</option>{primaryMatches.map(c=><option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}</select></label>
     {!existing&&<p><label><input type="checkbox" checked={shared} onChange={e=>{setShared(e.target.checked);setFinalChecked(false)}}/> हा वेगळा ग्राहक असल्याची खात्री आहे.</label></p>}</>}
     <p><label><input type="checkbox" checked={finalChecked} disabled={busy||(selected.source_kind!=='manual'&&photo?.id!==selected.id)} onChange={e=>setFinalChecked(e.target.checked)}/> {selected.source_kind==='manual'?'हाताने भरलेली सर्व माहिती मूळ नोंदीशी पडताळली.':'मूळ फोटो आणि सर्व नोंदी पडताळल्या.'}</label></p>
     <button type="button" style={primary} disabled={previewOnly||busy||!finalChecked||(!existing&&matched.length>0&&!shared)} onClick={confirmImport}>Confirm import / ग्राहक व इतिहास जोडा</button></>}
    {!owner&&selected.status==='reviewed'&&<p>सुरक्षिततेसाठी अंतिम ग्राहक व इतिहास import Owner करेल.</p>}
   </div>}
   {message&&<p role="status" style={{color:'#166534',fontWeight:600}}>{message}</p>}{error&&<p role="alert" style={{color:'#b91c1c',fontWeight:600}}>{error}</p>}
  </div>}
 </div>;
}
