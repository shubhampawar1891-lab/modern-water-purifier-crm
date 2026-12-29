import React,{useState,useEffect} from 'react';
export const RULE_FIELDS='warranty_months,amc_months,included_services,service_interval_months';
export async function fetchRules(supabase){
  const {data,error}=await supabase.from('crm_service_rules').select(RULE_FIELDS).eq('id',1).single();
  if(error)throw error;
  return data;
}
export function addMonths(date,months){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!Number.isInteger(Number(months)))return '';
  const [y,m,d]=date.split('-').map(Number);
  const target=new Date(Date.UTC(y,m-1+Number(months),1));
  if(!Number.isFinite(target.getTime()))return '';
  const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
  target.setUTCDate(Math.min(d,last));
  return target.toISOString().slice(0,10);
}
export default function ServiceRulesPanel({supabase}){
  const [values,setValues]=useState(null),[original,setOriginal]=useState(null);
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[reload,setReload]=useState(0);
  const fields=[['warranty_months','नवीन मशीन Warranty (महिने) / Warranty months'],['amc_months','AMC कालावधी (महिने) / AMC duration'],['included_services','AMC मधील सर्व्हिस / Included services'],['service_interval_months','पुढील सर्व्हिस अंतर (महिने) / Service interval']];
  useEffect(()=>{
    let active=true;setLoading(true);setError('');setMessage('');
    fetchRules(supabase).then(data=>{if(active){setValues(data);setOriginal(data);}}).catch(e=>{if(active){setValues(null);setError(e.message);}}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[supabase,reload]);
  const dirty=values&&original&&fields.some(([k])=>String(values[k])!==String(original[k]));
  async function save(e){
    e.preventDefault();if(saving||!dirty)return;
    setSaving(true);setError('');setMessage('');
    try{
      const next=Object.fromEntries(fields.map(([k])=>[k,Number(values[k])]));
      if(Object.values(next).some(n=>!Number.isInteger(n)||n<1||n>60))throw new Error('प्रत्येक नियम 1 ते 60 मधील पूर्णांक असावा.');
      const {data,error}=await supabase.from('crm_service_rules').update(next).eq('id',1).select(RULE_FIELDS).single();
      if(error)throw error;setValues(data);setOriginal(data);setMessage('नियम सेव्ह झाले / Saved successfully.');
    }catch(e){setError(e.message||'Unable to save rules');}finally{setSaving(false);}
  }
  return <section className="panel">
    <div style={{display:'flex',gap:12,flexWrap:'wrap',justifyContent:'space-between',alignItems:'center'}}>
      <h2 style={{margin:0}}>AMC, Warranty &amp; Service Rules</h2>
      <button type="button" disabled={loading||saving} onClick={()=>{if(!dirty||window.confirm('Unsaved changes discard करायचे?'))setReload(x=>x+1);}}>Refresh</button>
    </div>
    <p style={{color:'#64748b'}}>नियम पुढील नवीन AMC, नवीन मशीन Warranty आणि भविष्यात पूर्ण होणाऱ्या सर्व्हिससाठी लागू होतात. आधीचे करार आणि तारखा बदलत नाहीत. Technician ने दिलेल्या पुढील सर्व्हिस तारखेला प्राधान्य आहे.</p>
    {loading&&<p role="status">Loading...</p>}
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
    {values&&!loading&&<form onSubmit={save}>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,245px),1fr))',gap:16}}>
      {fields.map(([k,label])=><label key={k} style={{display:'grid',gap:6,fontWeight:600,minWidth:0}}>{label}<input type="number" min="1" max="60" step="1" required disabled={saving} value={values[k]} onChange={e=>{setValues(p=>({...p,[k]:e.target.value}));setMessage('');setError('');}} style={{width:'100%',minWidth:0,padding:12,border:'1px solid #cbd5e1',borderRadius:8,fontSize:16,background:'#fff',color:'#111827'}}/></label>)}
      </div>
      <div style={{marginTop:16,display:'flex',gap:10,flexWrap:'wrap',justifyContent:'flex-end'}}>
        <button type="button" disabled={saving||!dirty} onClick={()=>{setValues(original);setError('');setMessage('');}}>Cancel</button>
        <button className="primary" type="submit" disabled={saving||!dirty}>{saving?'Saving...':'Save Rules / नियम सेव्ह करा'}</button>
      </div>
      {message&&<p role="status" style={{color:'#15803d',fontWeight:600}}>{message}</p>}
    </form>}
  </section>;
}
