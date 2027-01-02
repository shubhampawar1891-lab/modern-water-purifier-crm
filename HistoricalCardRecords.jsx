import React,{useEffect,useState} from 'react';
const dateText=v=>v?String(v).slice(0,10).split('-').reverse().join('-'):'—';
const amount=v=>v===undefined||v===null||v===''?'—':'₹'+Number(v).toLocaleString('en-IN',{maximumFractionDigits:2});
const status=(start,end)=>{const now=new Date(Date.now()+19800000).toISOString().slice(0,10);if(!end)return 'Unknown';if(start>now)return 'Upcoming';return end<now?'Expired':'Active';};
export default function HistoricalCardRecords({supabase,mode}){
 const coverage=mode==='amc';
 const [open,setOpen]=useState(false),[loading,setLoading]=useState(false),[records,setRecords]=useState([]),[error,setError]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0);
 useEffect(()=>{if(!open)return;let active=true;async function load(){setLoading(true);setError('');try{let all=[];for(let offset=0;;offset+=250){const {data,error}=await supabase.from('crm_service_card_imports').select('id,customer_id,card_data,status,source_kind').eq('status','imported').order('id').range(offset,offset+249);if(error)throw error;all.push(...(data||[]));if(!data||data.length<250)break;}if(active)setRecords(all);}catch(e){if(active)setError(e.message||'Historical records unavailable');}finally{if(active)setLoading(false);}}load();return()=>{active=false;};},[open,supabase]);
 const q=query.trim().toLowerCase();
 const rows=records.flatMap(rec=>{const d=rec.card_data||{};if(q&&![d.name,d.phone,d.alternate,d.area].join(' ').toLowerCase().includes(q))return [];
  return (coverage?(d.coverage||[]).filter(v=>v.type==='AMC'):(d.visits||[]).filter(v=>v.charged!==''&&v.charged!=null||v.paid!==''&&v.paid!=null)).map((v,i)=>({...v,name:d.name,phone:d.phone,id:rec.id+'-'+i,source:rec.source_kind||'photo'}));}).sort((a,b)=>String(b.start||b.date||'').localeCompare(String(a.start||a.date||'')));
 return <section style={{margin:'12px 0',padding:12,border:'1px solid #c9dce5',borderRadius:10,background:'#f5fafb'}}>
 <button type="button" onClick={()=>{setOpen(!open);setPage(0)}} style={{minHeight:44,fontWeight:650}}>{open?'▾':'▸'} {coverage?'Old AMC records / जुने AMC करार':'Historical Payment History / जुने व्यवहार'}</button>
 {open&&<><p style={{fontSize:13}}>{coverage?'कार्ड / Manual Entry मधील AMC कालावधी. ही जुनी नोंद आहे; प्रत्यक्ष नवीन करार किंवा थकबाकी नाही. चालू सेवा entitlement स्वतंत्र पडताळा.':'जुन्या सेवा कार्डातील रक्कम आणि पडताळलेली प्राप्ती. आजच्या जमा-खर्च, थकबाकी किंवा स्टॉकमध्ये मोजली जात नाही.'}</p>
 <input aria-label="Search historical customers" placeholder="ग्राहक नाव / नंबर शोधा" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}} style={{width:'100%',maxWidth:420,padding:10,boxSizing:'border-box',fontSize:16}}/>
 {loading?<p>Loading...</p>:error?<p role="alert" style={{color:'#b91c1c'}}>{error}</p>:!rows.length?<p>जुनी नोंद उपलब्ध नाही.</p>:<>
 <p>{rows.length} records</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:8}}>
 {rows.slice(page*25,(page+1)*25).map(r=><article key={r.id} style={{border:'1px solid #d5e5ec',borderRadius:8,padding:10,background:'white',overflowWrap:'anywhere'}}>
 <strong>{r.name||'—'}</strong><br/><small>{r.phone} · {r.source==='manual'?'Manual':'Photo'}</small>
 {coverage?<><p>AMC: {dateText(r.start)} ते {dateText(r.end)}<br/><b>{status(r.start,r.end)}</b></p><p>Written contract amount: {amount(r.charged)}</p></>:<><p>{dateText(r.date)} · {r.kind}<br/>{r.work}</p><p>Written amount: {amount(r.charged)}<br/>Received: {r.paid===undefined||r.paid===''?'Unverified / अपुष्ट':amount(r.paid)}{r.paidDate?' · '+dateText(r.paidDate):''}</p></>}
 </article>)}</div>
 <div style={{display:'flex',gap:8,marginTop:8}}><button type="button" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><button type="button" disabled={(page+1)*25>=rows.length} onClick={()=>setPage(p=>p+1)}>Next</button></div></>}
 </>}
 </section>
}
