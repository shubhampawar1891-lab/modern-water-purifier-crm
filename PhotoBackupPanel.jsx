import React,{useEffect,useRef,useState} from 'react';

const BUCKET='crm-service-bill-photos', BATCH=30;
const enc=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function zipTimestamp(value){
 const parsed=value?new Date(value):new Date();
 const stamp=Number.isNaN(parsed.getTime())?new Date():parsed;
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(stamp).map(p=>[p.type,p.value]));
 const y=Number(parts.year);
 if(y<1980)return {date:33,time:0};
 if(y>2107)return {date:65535,time:0};
 return {date:((y-1980)<<9)|(Number(parts.month)<<5)|Number(parts.day),time:(Number(parts.hour)<<11)|(Number(parts.minute)<<5)|(Number(parts.second)>>1)};
}
function zip(files){
 const chunks=[],central=[];let offset=0,centralSize=0;
 for(const f of files){
  const name=enc.encode(f.name),bytes=f.bytes,crc=crc32(bytes),stamp=zipTimestamp(f.created_at);
  const header=new Uint8Array(30),h=new DataView(header.buffer);
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(10,stamp.time,true);h.setUint16(12,stamp.date,true);
  h.setUint32(14,crc,true);h.setUint32(18,bytes.length,true);h.setUint32(22,bytes.length,true);h.setUint16(26,name.length,true);
  const entry=new Uint8Array(46),e=new DataView(entry.buffer);
  e.setUint32(0,0x02014b50,true);e.setUint16(4,20,true);e.setUint16(6,20,true);e.setUint16(8,0x800,true);e.setUint16(12,stamp.time,true);e.setUint16(14,stamp.date,true);
  e.setUint32(16,crc,true);e.setUint32(20,bytes.length,true);e.setUint32(24,bytes.length,true);e.setUint16(28,name.length,true);e.setUint32(42,offset,true);
  chunks.push(header,name,bytes);central.push(entry,name);offset+=header.length+name.length+bytes.length;centralSize+=entry.length+name.length;
 }
 const end=new Uint8Array(22),d=new DataView(end.buffer);
 d.setUint32(0,0x06054b50,true);d.setUint16(8,files.length,true);d.setUint16(10,files.length,true);d.setUint32(12,centralSize,true);d.setUint32(16,offset,true);
 return new Blob([...chunks,...central,end],{type:'application/zip'});
}
async function listAll(storage,folder,onPage){
 const all=[];
 for(let offset=0;;offset+=100){
  const {data,error}=await storage.list(folder,{limit:100,offset,sortBy:{column:'name',order:'asc'}});
  if(error)throw error;if(!Array.isArray(data))throw new Error('Invalid storage response');
  all.push(...data);onPage?.(all.length);if(data.length<100)break;
 }
 return all;
}
export default function PhotoBackupPanel({supabase}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[rows,setRows]=useState(null),[part,setPart]=useState(0),[download,setDownload]=useState(null);
 const lock=useRef(false),alive=useRef(true),url=useRef(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;if(url.current)URL.revokeObjectURL(url.current);url.current=null}},[]);
 const storage=supabase.storage.from(BUCKET);
 const clearDownload=()=>{if(url.current)URL.revokeObjectURL(url.current);url.current=null;setDownload(null)};
 async function scan(){
  if(lock.current)return;lock.current=true;setBusy(true);setRows(null);setPart(0);clearDownload();setError('');setMessage('फोटो शोधत आहे…');
  try{
   const root=await listAll(storage,'');const folders=root.filter(x=>!x.id&&/^[0-9]+$/.test(x.name));const files=[];
   if(folders.length!==root.length)throw new Error('अनपेक्षित storage entries. संपूर्ण backup तपासणी आवश्यक.');
   for(let i=0;i<folders.length;i++){
    if(!alive.current)return;
    setMessage('बुकिंग तपासत आहे '+(i+1)+' / '+folders.length);
    const folder=folders[i].name;const items=await listAll(storage,folder);
    for(const x of items){
     if(!x.id||!/^[0-9a-f-]{36}\.jpg$/.test(x.name))throw new Error('अनपेक्षित फोटो फाइल. Backup थांबवला.');
     files.push({path:folder+'/'+x.name,created_at:x.created_at||null});
    }
   }
   if(alive.current){setRows(files);setMessage(files.length+' बिल फोटो सापडले. ZIP भागांमध्ये डाउनलोड करा.')}
  }catch(e){if(alive.current){setError(e.message||'फोटो यादी मिळाली नाही.');setMessage('')}}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 async function prepare(){
  if(lock.current||!rows?.length)return;lock.current=true;setBusy(true);clearDownload();setError('');
  const batch=rows.slice(part*BATCH,(part+1)*BATCH);
  try{
   const files=[];let bytesTotal=0;
   for(let i=0;i<batch.length;i++){
    if(!alive.current)return;
    setMessage('फोटो ZIP तयार होत आहे: '+(i+1)+' / '+batch.length);
    const {data,error}=await storage.download(batch[i].path);
    if(error)throw error;if(!data||data.size<1||data.size>1048576)throw new Error('Unexpected photo size: '+batch[i].path);
    const bytes=new Uint8Array(await data.arrayBuffer());
    bytesTotal+=bytes.length;
    files.push({name:'photos/'+batch[i].path,bytes,created_at:batch[i].created_at});
   }
   const manifest={version:1,bucket:BUCKET,created_at:new Date().toISOString(),part:part+1,total_parts:Math.ceil(rows.length/BATCH),photos:batch.map((r,i)=>({...r,size_bytes:files[i].bytes.length})),total_bytes:bytesTotal};
   files.push({name:'manifest.json',bytes:enc.encode(JSON.stringify(manifest,null,2))});
   if(!alive.current)return;
   url.current=URL.createObjectURL(zip(files));
   const date=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
   setDownload({url:url.current,name:'MWP-bill-photos-'+date+'-part-'+(part+1)+'.zip'});
   setMessage('ZIP तयार आहे. Download ZIP दाबून सुरक्षित ठिकाणी जतन करा.');
  }catch(e){if(alive.current){setError(e.message||'Backup तयार झाला नाही.');setMessage('एकही अपूर्ण ZIP डाउनलोड होणार नाही. पुन्हा प्रयत्न करा.')}}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 const total=Math.ceil((rows?.length||0)/BATCH);
 return <section className="panel" aria-label="Bill photo backup">
  <h2>Bill Photo Backup / बिल फोटो बॅकअप</h2>
  <p>फक्त Owner: फोटो व Booking ID ची स्वतंत्र ZIP प्रत. एका भागात जास्तीत जास्त 30 फोटो. डेटा किंवा मूळ फोटो बदलत नाहीत.</p>
  <button type="button" className="primary" disabled={busy} onClick={scan}>Scan Bill Photos / फोटो तपासा</button>
  {rows?.length>0&&<><p>भाग {part+1} / {total} · {rows.length} फोटो</p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <button type="button" disabled={busy||part===0} onClick={()=>{clearDownload();setPart(p=>p-1);setMessage('')}}>Previous</button>
   <button type="button" className="primary" disabled={busy} onClick={prepare}>Prepare ZIP / ZIP तयार करा</button>
   <button type="button" disabled={busy||part+1>=total} onClick={()=>{clearDownload();setPart(p=>p+1);setMessage('')}}>Next</button>
  </div></>}
  {message&&<p role="status">{message}</p>}{error&&<p role="alert" style={{color:'#b91c1c',overflowWrap:'anywhere'}}>{error}</p>}
  {download&&<p><a href={download.url} download={download.name} style={{fontWeight:700,color:'#117b96'}}>↓ Download ZIP / फोटो बॅकअप</a></p>}
  <p style={{color:'#64748b',fontSize:13}}>सर्व भाग वेगळे जतन करा. फाईलमध्ये ग्राहकांचे बिल फोटो असतात, ती सुरक्षित ठेवा. हा manual export आहे; automatic फोटो backup व restore अजून उपलब्ध नाही.</p>
 </section>
}
