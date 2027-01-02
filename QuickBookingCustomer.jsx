import React,{useRef,useState} from 'react';

const normPhone=v=>String(v||'').replace(/\D/g,'').replace(/^(?:91|0)(?=\d{10}$)/,'');
const normName=v=>String(v||'').trim().replace(/\s+/g,' ').toLowerCase();
const empty=()=>({name:'',phone:'',area:'',address:''});
export function matchingBookingCustomers(rows,phone){
  const p=normPhone(phone);
  return /^\d{10}$/.test(p)?rows.filter(c=>normPhone(c.phone)===p):[];
}
export function quickCustomerPayload(draft){
  const name=draft.name.trim(),phone=normPhone(draft.phone);
  if(!name||!/^\d{10}$/.test(phone))throw Error('ग्राहकाचे नाव आणि 10 अंकी मोबाईल नंबर टाका.');
  return {name,phone,area:draft.area.trim()||null,address:draft.address.trim()||null,customer_status:'Active',customer_type:null};
}
const cols='id,name,phone,area,address,ro_brand,model,customer_type,customer_status,installation_date,warranty_start_date,warranty_expiry_date,last_service_date,next_service_date,notes';
const input={width:'100%',boxSizing:'border-box',minHeight:44,border:'1px solid #cbd5e1',borderRadius:8,padding:10,fontSize:16,color:'#0f172a',background:'white'};
const button={minHeight:44,padding:'9px 12px',borderRadius:8,border:'1px solid #94aebb',background:'white',color:'#164e63',fontWeight:700,cursor:'pointer'};
export default function QuickBookingCustomer({supabase,customers,onChoose,onBusy,busy}){
  const [open,setOpen]=useState(false),[draft,setDraft]=useState(empty),[error,setError]=useState(''),[fresh,setFresh]=useState([]),[shared,setShared]=useState(false);
  const saving=useRef(false),requestId=useRef(null);
  const matches=matchingBookingCustomers([...new Map([...customers,...fresh].map(c=>[String(c.id),c])).values()],draft.phone);
  const identical=matches.some(c=>normName(c.name)===normName(draft.name));
  const update=(key,value)=>{setDraft(d=>({...d,[key]:value}));setError('');setShared(false);};
  const choose=c=>{if(c.customer_status==='Inactive'){setError('हा ग्राहक Inactive आहे. Customers मध्ये तपासा.');return;}onChoose(c);setOpen(false);};
  async function add(){
    if(saving.current||busy)return;
    setError('');
    let payload;
    try{payload=quickCustomerPayload(draft);}catch(e){setError(e.message);return;}
    saving.current=true;onBusy(true);
    try{
      // Check the latest matching phone rows as well as the loaded customer list.
      const {data,error}=await supabase.from('customers').select(cols).in('phone',[payload.phone,'+91'+payload.phone,'91'+payload.phone,'0'+payload.phone]);
      if(error)throw error;
      setFresh(data||[]);
      const all=matchingBookingCustomers([...new Map([...customers,...(data||[])].map(c=>[String(c.id),c])).values()],payload.phone);
      const prior=all.find(c=>String(c.id)===requestId.current&&normName(c.name)===normName(payload.name));
      if(prior){choose(prior);return;}
      if(all.some(c=>normName(c.name)===normName(payload.name)))throw Error('या नावाचा व नंबरचा ग्राहक आधीच आहे. खालील ग्राहक निवडा; पुन्हा नोंद करू नका.');
      if(all.length&&(!shared||all.some(c=>!matches.some(m=>String(m.id)===String(c.id))))){
        setShared(false);throw Error('हा नंबर आधीच नोंदलेला आहे. तो वेगळा ग्राहक असल्याची खात्री करा.');
      }
      requestId.current ||= crypto.randomUUID();
      const result=await supabase.from('customers').insert({...payload,id:requestId.current}).select(cols).single();
      if(result.error)throw result.error;
      choose(result.data);
    }catch(e){setError(e.message||'ग्राहक सेव्ह झाला नाही. पुन्हा तपासा.');}
    finally{saving.current=false;onBusy(false);}
  }
  if(!open)return <button type="button" style={button} disabled={busy} onClick={()=>setOpen(true)}>+ ग्राहक सापडला नाही? नवीन ग्राहक जोडा</button>;
  return <section style={{padding:12,border:'1px solid #a7c5d4',borderRadius:10,background:'#f0f8fb',display:'grid',gap:8,margin:'8px 0'}} onKeyDown={e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.preventDefault();}}>
    <b>नवीन ग्राहक / Quick Customer</b>
    <small>जुन्या AMC/Installation ची माहिती नसेल तर नंतर भरा. येथे फक्त ग्राहकाची नोंद होईल.</small>
    {[['name','नाव / Name'],['phone','मोबाईल / Phone'],['area','परिसर / Area'],['address','पूर्ण पत्ता / Address']].map(([k,label])=><label key={k} style={{display:'grid',gap:4,fontWeight:600}}>{label}<input style={input} type={k==='phone'?'tel':'text'} disabled={busy} value={draft[k]} onChange={e=>update(k,e.target.value)}/></label>)}
    {matches.length>0&&<div style={{display:'grid',gap:6}}>
      <b>या नंबरचे आधीचे ग्राहक:</b>
      {matches.map(c=><button style={button} type="button" disabled={busy||c.customer_status==='Inactive'} key={c.id} onClick={()=>choose(c)}>{c.name} · {c.area||c.address||'—'}{c.customer_status==='Inactive'?' (Inactive)':''} · निवडा</button>)}
      {!identical&&<label><input type="checkbox" checked={shared} disabled={busy} onChange={e=>setShared(e.target.checked)}/> नंबर समान आहे, पण हा वेगळा ग्राहक आहे.</label>}
    </div>}
    {error&&<p role="alert" style={{color:'#b91c1c',margin:0}}>{error}</p>}
    <button type="button" style={{...button,background:'#117b96',color:'white'}} disabled={busy||identical||(matches.length>0&&!shared)} onClick={add}>{busy?'Saving…':'ग्राहक Save करा आणि निवडा'}</button>
    <button type="button" style={button} disabled={busy} onClick={()=>{setOpen(false);setDraft(empty());setError('');setShared(false);setFresh([]);requestId.current=null;}}>मागे / Cancel</button>
  </section>;
}
