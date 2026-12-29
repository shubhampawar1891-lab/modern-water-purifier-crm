import React,{useState,useEffect} from 'react';
export const REMINDER_FIELDS='service_days,amc_days,warranty_days,payment_days';
export async function fetchReminderSettings(supabase){
  const {data,error}=await supabase.from('crm_reminder_settings').select(REMINDER_FIELDS).eq('id',1).single();
  if(error)throw error;
  return data;
}
export default function ReminderSettingsPanel({supabase}){
  const [values,setValues]=useState(null),[original,setOriginal]=useState(null);
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[reload,setReload]=useState(0);
  const fields=[['service_days','सर्व्हिस रिमाइंडर (दिवस) / Service'],['amc_days','AMC संपण्यापूर्वी (दिवस) / AMC expiry'],['warranty_days','Warranty संपण्यापूर्वी (दिवस) / Warranty expiry'],['payment_days','पेमेंट रिमाइंडर (दिवस) / Payment follow-up']];
  useEffect(()=>{
    let active=true;setLoading(true);setError('');setMessage('');
    fetchReminderSettings(supabase).then(data=>{if(active){setValues(data);setOriginal(data);}}).catch(e=>{if(active){setValues(null);setError(e.message);}}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[supabase,reload]);
  const dirty=values&&original&&fields.some(([k])=>String(values[k])!==String(original[k]));
  async function save(e){
    e.preventDefault();if(saving||!dirty)return;
    setSaving(true);setError('');setMessage('');
    try{
      const next=Object.fromEntries(fields.map(([k])=>[k,Number(values[k])]));
      if(fields.some(([k])=>values[k]==='')||Object.values(next).some(n=>!Number.isInteger(n)||n<0||n>365))throw new Error('0 ते 365 मधील पूर्णांक टाका.');
      const {data,error}=await supabase.from('crm_reminder_settings').update(next).eq('id',1).select(REMINDER_FIELDS).single();
      if(error)throw error;setValues(data);setOriginal(data);setMessage('रिमाइंडर सेटिंग्ज सेव्ह झाल्या / Saved successfully.');
    }catch(e){setError(e.message||'Unable to save rules');}finally{setSaving(false);}
  }
  return <section className="panel">
    <div style={{display:'flex',gap:12,flexWrap:'wrap',justifyContent:'space-between',alignItems:'center'}}>
      <h2 style={{margin:0}}>Reminder Settings / रिमाइंडर सेटिंग्ज</h2>
      <button type="button" disabled={loading||saving} onClick={()=>{if(!dirty||window.confirm('Unsaved changes discard करायचे?'))setReload(x=>x+1);}}>Refresh</button>
    </div>
    <p style={{color:'#64748b'}}>रिमाइंडर किती दिवस आधी दिसावा ते ठरवा. 0 म्हणजे फक्त आजची तारीख (आणि लागू असल्यास थकीत नोंदी). मूळ तारखा बदलत नाहीत. WhatsApp संदेश स्वतः पाठवावा लागतो; SMS किंवा WhatsApp आपोआप पाठवला जात नाही.</p>
    {loading&&<p role="status">Loading...</p>}
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
    {values&&!loading&&<form onSubmit={save}>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,245px),1fr))',gap:16}}>
      {fields.map(([k,label])=><label key={k} style={{display:'grid',gap:6,fontWeight:600,minWidth:0}}>{label}<input type="number" min="0" max="365" step="1" required disabled={saving} value={values[k]} onChange={e=>{setValues(p=>({...p,[k]:e.target.value}));setMessage('');setError('');}} style={{width:'100%',minWidth:0,padding:12,border:'1px solid #cbd5e1',borderRadius:8,fontSize:16,background:'#fff',color:'#111827'}}/></label>)}
      </div>
      <div style={{marginTop:16,display:'flex',gap:10,flexWrap:'wrap',justifyContent:'flex-end'}}>
        <button type="button" disabled={saving||!dirty} onClick={()=>{setValues(original);setError('');setMessage('');}}>Cancel</button>
        <button className="primary" type="submit" disabled={saving||!dirty}>{saving?'Saving...':'Save Reminders / सेव्ह करा'}</button>
      </div>
      {message&&<p role="status" style={{color:'#15803d',fontWeight:600}}>{message}</p>}
    </form>}
  </section>;
}
