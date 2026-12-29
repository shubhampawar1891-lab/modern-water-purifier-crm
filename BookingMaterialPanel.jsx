import React,{useEffect,useRef,useState} from 'react';
const blank=()=>({product_id:'',quantity:'1'});
const field={width:'100%',minHeight:42,border:'1px solid #c8d3df',borderRadius:8,padding:8,background:'white',color:'#172033',boxSizing:'border-box'};
const btn={minHeight:42,padding:'8px 12px',border:'1px solid #c8d3df',borderRadius:8,background:'white',color:'#17475c',fontWeight:600};
export default function BookingMaterialPanel({supabase,bookingId}){
 const [data,setData]=useState(null),[items,setItems]=useState([blank()]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[confirmed,setConfirmed]=useState(false);
 const lock=useRef(false),alive=useRef(true);
 async function call(action){
  if(lock.current)return;
  if(action==='save'){
   if(!confirmed||!items.length||items.some(x=>!x.product_id||!/^\d+(\.\d{1,3})?$/.test(String(x.quantity))||Number(x.quantity)<=0)||new Set(items.map(x=>x.product_id)).size!==items.length){setError('साहित्य, संख्या आणि पुष्टी तपासा.');return}
   if(!window.confirm(data?.status==='completed'?'Booking पूर्ण आहे. Technician चा स्टॉक आता कमी करायचा?':'साहित्याची नोंद सेव्ह करायची? अधिकृत Call Close झाल्यावर स्टॉक कमी होईल.'))return;
  }
  if(action==='clear'&&!window.confirm('अपूर्ण साहित्य नोंद काढायची? स्टॉक बदलणार नाही.'))return;
  lock.current=true;setBusy(true);setError('');setMessage('');
  try{
   const {data:next,error}=await supabase.rpc('crm_booking_material',{p_booking_id:Number(bookingId),p_action:action,p_items:action==='save'?items.map(x=>({product_id:x.product_id,quantity:x.quantity})):null});
   if(error)throw error;if(!alive.current)return;
   setData(next);setItems(next.items?.length?next.items.map(x=>({product_id:x.product_id,quantity:String(x.quantity)})):[blank()]);setConfirmed(false);
   if(action==='save')setMessage(next.state==='deducted'?'स्टॉक यशस्वीपणे कमी झाला.':'साहित्य सेव्ह झाले. Call Close झाल्यावर स्टॉक कमी होईल.');
   if(action==='clear')setMessage('Draft काढला. स्टॉक बदललेला नाही.');
  }catch(e){if(alive.current)setError((e.message||'Stock entry failed')+' — पुन्हा प्रयत्न करण्याआधी Refresh करा.')}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 useEffect(()=>{alive.current=true;call('read');return()=>{alive.current=false}},[bookingId,supabase]);
 const locked=data?.state==='deducted'||data?.state==='digital';
 const canEdit=data?.technician_id&&['pending','in_progress','completed'].includes(data?.status)&&!locked;
 const update=(i,key,val)=>{setItems(old=>old.map((x,j)=>i===j?{...x,[key]:val}:x));setConfirmed(false)};
 return <div style={{marginTop:18,padding:12,border:'1px solid #bdd4de',borderRadius:10,background:'white'}} onKeyDown={e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.preventDefault()}}>
 <h3>वापरलेले साहित्य / Material Used</h3>
 <p style={{color:'#475569'}}>Booking #{bookingId}{data?.technician_name?' · '+data.technician_name:''}</p>
 <button type="button" style={btn} disabled={busy} onClick={()=>call('read')}>Refresh Material</button>
 {error&&<p role="alert" style={{color:'#b91c1c',overflowWrap:'anywhere'}}>{error}</p>}
 {message&&<p role="status" style={{color:'#15803d',fontWeight:600}}>{message}</p>}
 {busy&&<p>Loading / Saving…</p>}
 {data?.state==='digital'&&<p style={{color:'#15803d',fontWeight:700}}>Digital Bill मधून स्टॉक आधीच कमी झाला. पुन्हा नोंद करू नका.</p>}
 {data?.state==='deducted'&&<p style={{color:'#15803d',fontWeight:700}}>स्टॉक नोंद पूर्ण / Deducted · Locked</p>}
 {data?.state==='draft'&&<p style={{color:'#b45309'}}>Draft saved · Call Close बाकी.</p>}
 {locked&&data.items.map((x,i)=><p key={i}>{x.name} — {x.quantity} {x.unit}</p>)}
 {data&&!data.technician_id&&<p>आधी Booking मध्ये Technician assign करून सेव्ह करा.</p>}
 {canEdit&&<><p style={{fontSize:13,color:'#475569'}}>हस्तलिखित बिलातील वापरलेले साहित्य निवडा. फक्त या Technician कडचा साठा दिसतो. डिजिटल स्टॉक बिल तयार केले असल्यास येथे नोंद करू नका.</p>
 {!data.products.length&&<p>या Technician कडे उपलब्ध स्टॉक नाही. Owner ने Stock Transfer करावा.</p>}
 {items.map((x,i)=>{const selected=data.products.find(p=>p.id===x.product_id);const previous=data.items.find(p=>p.product_id===x.product_id);
 return <div key={i} style={{margin:'12px 0',padding:10,border:'1px solid #d6e0e7',borderRadius:8}}>
 <label>Material / साहित्य<select style={field} disabled={busy} value={x.product_id} onChange={e=>update(i,'product_id',e.target.value)}><option value="">Select material</option>{!selected&&previous&&<option value={previous.product_id}>{previous.name} (0 available)</option>}{data.products.map(p=><option key={p.id} value={p.id}>{p.name} · {p.sku} ({p.quantity} {p.unit})</option>)}</select></label>
 <label>Quantity / नग<input style={field} disabled={busy} type="number" min=".001" max="100000" step=".001" value={x.quantity} onChange={e=>update(i,'quantity',e.target.value)}/></label>
 {items.length>1&&<button type="button" style={btn} disabled={busy} onClick={()=>{setItems(old=>old.filter((_,j)=>j!==i));setConfirmed(false)}}>Remove</button>}
 </div>})}
 <button type="button" style={btn} disabled={busy||items.length>=50} onClick={()=>{setItems(old=>[...old,blank()]);setConfirmed(false)}}>+ Add Material</button>
 <label style={{display:'flex',alignItems:'center',gap:8,margin:'12px 0'}}><input type="checkbox" style={{width:'auto'}} checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> फोटोतील साहित्य व संख्या तपासली आहेत; डिजिटल बिलातून स्टॉक कमी झालेला नाही.</label>
 <button type="button" className="primary" disabled={!confirmed||busy} onClick={()=>call('save')}>{data.status==='completed'?'Deduct Stock / स्टॉक कमी करा':'Save Material / साहित्य सेव्ह करा'}</button>
 </>}
 {data?.state==='draft'&&<button type="button" style={{...btn,marginTop:8}} disabled={busy} onClick={()=>call('clear')}>Clear Draft</button>}
 <p style={{fontSize:13,color:'#64748b'}}>फोटो जोडणे, पेमेंट आणि अधिकृत Booking Close स्वतंत्र आहेत. साहित्य न वापरल्यास येथे नोंद आवश्यक नाही.</p>
 </div>;
}
