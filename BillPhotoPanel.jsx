import React,{useState,useEffect,useRef,useCallback} from 'react';

import BookingMaterialPanel from './BookingMaterialPanel.jsx';

const BUCKET='crm-service-bill-photos';
const style={border:'1px solid #d5e1e8',borderRadius:12,padding:14,margin:'14px 0',background:'#f7fafc',overflowWrap:'anywhere'};
const action={minHeight:44,border:'1px solid #bccdd8',background:'#fff',color:'#16445a',borderRadius:8,padding:'8px 12px',fontWeight:600,cursor:'pointer'};
const primary={...action,background:'#117b96',color:'#fff',borderColor:'#117b96'};
async function preparePhoto(file){
 if(!file||file.size>20*1024*1024)throw new Error('20 MB पेक्षा लहान फोटो निवडा.');
 if(file.type&&!file.type.startsWith('image/'))throw new Error('फक्त बिलाचा फोटो निवडा.');
 const url=URL.createObjectURL(file);
 try{
  const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('फोटो उघडला नाही. JPG किंवा PNG मध्ये फोटो निवडा.'));img.src=url;});
  if(!image.naturalWidth||!image.naturalHeight)throw new Error('Invalid photo');
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,2200/Math.max(image.naturalWidth,image.naturalHeight));
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Photo processing unavailable');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  for(const q of [.87,.76,.65,.54,.43]){
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));
   if(blob&&blob.type==='image/jpeg'&&blob.size>0&&blob.size<=1048576)return blob;
  }
  throw new Error('फोटो मोठा आहे. बिलाचा स्पष्ट, जवळून घेतलेला फोटो निवडा.');
 }finally{URL.revokeObjectURL(url)}
}
export default function BillPhotoPanel({supabase,bookingId,canUpload=true,onClose}){
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[photo,setPhoto]=useState(null),[file,setFile]=useState(null);
 const gallery=useRef(null),camera=useRef(null),lock=useRef(false),alive=useRef(true),preview=useRef(null);
 const id=String(bookingId||'');
 const valid=/^[0-9]+$/.test(id);
 const load=useCallback(async()=>{
  if(!valid)return;
  if(alive.current)setLoading(true);
  try{
   let all=[];
   for(let offset=0;;offset+=100){
    const {data,error}=await supabase.storage.from(BUCKET).list(id,{limit:100,offset,sortBy:{column:'name',order:'asc'}});
    if(error)throw error;
    all.push(...(data||[]).filter(x=>x.id&&/^[0-9a-f-]{36}\.jpg$/.test(x.name)));
    if(!data||data.length<100)break;
   }
   if(alive.current)setRows(all.sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))));
  }catch(e){if(alive.current)setError(e.message||'फोटो लोड झाला नाही.');}
  finally{if(alive.current)setLoading(false);}
 },[supabase,id,valid]);
 useEffect(()=>{alive.current=true;load();return()=>{alive.current=false;if(preview.current)URL.revokeObjectURL(preview.current);preview.current=null;}},[load]);
 const choose=e=>{const chosen=e.target.files?.[0];e.target.value='';if(chosen){setFile(chosen);setError('');setMessage('');}};
 async function upload(){
  if(lock.current||!valid||!file||!canUpload)return;
  lock.current=true;setBusy(true);setError('');setMessage('');
  try{
   const blob=await preparePhoto(file);
   const path=id+'/'+crypto.randomUUID()+'.jpg';
   const {error}=await supabase.storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg',upsert:false,cacheControl:'0'});
   if(error)throw error;
   if(alive.current){setFile(null);setMessage('बिलाचा फोटो यशस्वीपणे जतन झाला.');await load();}
  }catch(e){if(alive.current)setError((e.message||'Upload failed')+' — पुन्हा अपलोड करण्यापूर्वी Refresh करा.');}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 async function view(row){
  if(lock.current||!valid)return;
  lock.current=true;setBusy(true);setError('');
  try{
   const {data,error}=await supabase.storage.from(BUCKET).download(id+'/'+row.name);
   if(error)throw error;
   if(!data||!data.type.startsWith('image/'))throw new Error('Invalid saved photo');
   if(alive.current){
    if(preview.current)URL.revokeObjectURL(preview.current);
    preview.current=URL.createObjectURL(data);setPhoto({url:preview.current,name:'booking-'+id+'-'+row.name});
   }
  }catch(e){if(alive.current)setError(e.message||'फोटो उघडला नाही.')}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 if(!valid)return null;
 return <section style={style} aria-label="Manual bill photo">
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}><h3 style={{margin:'5px 0'}}>बिल फोटो / Manual Bill Copy</h3>{onClose&&<button type="button" style={action} disabled={busy} onClick={onClose}>Close</button>}</div>
  <p style={{margin:'8px 0',color:'#475569'}}>Booking #{id} · Technician ने दिलेल्या हस्तलिखित बिलाची प्रत.</p>
  {canUpload&&<><div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <div style={{display:'none'}} aria-hidden="true">
     <input ref={camera} type="file" accept="image/*" capture="environment" onChange={choose} disabled={busy}/>
     <input ref={gallery} type="file" accept="image/*" onChange={choose} disabled={busy}/>
   </div>
   <button type="button" style={action} disabled={busy} onClick={()=>camera.current?.click()}>📷 Camera</button>
   <button type="button" style={action} disabled={busy} onClick={()=>gallery.current?.click()}>Gallery / फोटो निवडा</button>
  </div>{file&&<div style={{marginTop:10}}><p>{file.name}</p><button type="button" style={primary} disabled={busy} onClick={upload}>{busy?'Uploading...':'Save Bill Photo'}</button> <button type="button" style={action} disabled={busy} onClick={()=>setFile(null)}>Cancel</button></div>}</>}
  <p style={{fontSize:13,color:'#64748b'}}>फोटो सेव्ह केल्याने Booking पूर्ण होत नाही किंवा पेमेंट नोंदवले जात नाही. स्पष्ट फोटो निवडा. जुनी प्रत बदलली जाणार नाही.</p>
  {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}{message&&<p role="status" style={{color:'#15803d',fontWeight:600}}>{message}</p>}
  <button type="button" style={action} disabled={busy||loading} onClick={()=>{setError('');load()}}>Refresh Photos</button>
  {loading?<p>Loading photos...</p>:rows.length===0?<p>अद्याप बिलाचा फोटो नाही.</p>:rows.map((row,i)=><div key={row.name} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',borderTop:'1px solid #dce6ea',padding:'10px 0',marginTop:8}}><span>Bill Copy {rows.length-i} {row.created_at?' · '+new Date(row.created_at).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}):''}</span><button type="button" style={action} disabled={busy} onClick={()=>view(row)}>View Photo</button></div>)}
  {photo&&<div style={{marginTop:12}}><img src={photo.url} alt="Saved handwritten service bill" style={{maxWidth:'100%',height:'auto',border:'1px solid #cbd5e1',borderRadius:8,display:'block'}}/><a href={photo.url} download={photo.name} style={{display:'inline-block',padding:'10px 0',color:'#08718b',fontWeight:600}}>Download Photo</a></div>}
  <BookingMaterialPanel key={id} supabase={supabase} bookingId={id}/>
 </section>
}
