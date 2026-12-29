import React,{useState,useEffect} from 'react';

const labels={owner:'Owner / मालक',manager:'Manager / व्यवस्थापक',staff:'Staff / कर्मचारी',technician:'Technician / टेक्निशियन',no_access:'No access / प्रवेश बंद'};
const descriptions={
  owner:'संपूर्ण CRM, आर्थिक विभाग आणि Settings.',
  manager:'ग्राहक, कामे, AMC, कर्मचारी आणि आर्थिक विभाग. Owner Settings चा प्रवेश नाही.',
  staff:'ग्राहक, बुकिंग आणि ग्राहक पेमेंट नोंद. संपूर्ण Income / Expenses विभाग नाही.',
  technician:'जोडलेल्या Technician ची नियुक्त कामे आणि सेवा रिपोर्ट.',
  no_access:'या खात्याला CRM वापरण्याचा अधिकार नाही.'
};
const roleOf=r=>r.role||'no_access';
const accountName=r=>r.email||r.phone||'Login account (no email)';
const control={width:'100%',boxSizing:'border-box',minHeight:44,fontSize:16,padding:'10px 12px',border:'1px solid #cbd5e1',borderRadius:8,background:'#fff',color:'#172033'};
export default function UserAccessPanel({supabase,technicians=[]}){
  const [accounts,setAccounts]=useState([]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[editing,setEditing]=useState(null),[role,setRole]=useState('staff'),[tech,setTech]=useState(''),[confirmed,setConfirmed]=useState(false);
  async function load(){
    setLoading(true);setError('');
    try{
      const {data,error}=await supabase.rpc('crm_admin_list_accounts');
      if(error)throw error;
      setAccounts(Array.isArray(data)?data:[]);
    }catch(e){setError(e.message);setAccounts([]);}finally{setLoading(false);}
  }
  useEffect(()=>{load();},[supabase]);
  function edit(account){setEditing(account);setRole(roleOf(account));setTech(String(account.technician_id??''));setConfirmed(false);setError('');setMessage('');}
  function cancel(){setEditing(null);setConfirmed(false);setError('');}
  const available=technicians.filter(t=>String(t.status||'').toLowerCase()==='active'&&!accounts.some(a=>a.id!==editing?.id&&String(a.technician_id??'')===String(t.id)));
  const dirty=editing&&(role!==roleOf(editing)||(role==='technician'&&tech!==String(editing.technician_id??'')));
  const valid=role!=='technician'||available.some(t=>String(t.id)===tech);
  async function save(){
    if(saving||!editing||editing.is_owner||!dirty||!valid||!confirmed)return;
    setSaving(true);setError('');setMessage('');
    try{
      const {error}=await supabase.rpc('crm_admin_set_account_access',{p_user_id:editing.id,p_role:role,p_technician_id:role==='technician'?Number(tech):null});
      if(error)throw error;
      setMessage('अधिकार अपडेट झाले / Access updated.');setEditing(null);setConfirmed(false);
      await load();
    }catch(e){setError(e.message);}finally{setSaving(false);}
  }
  return <section className="panel" style={{minWidth:0}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
      <h2 style={{margin:0}}>User Management / वापरकर्ते</h2>
      <button disabled={loading||saving} onClick={()=>{setMessage('');cancel();load();}}>Refresh</button>
    </div>
    <p style={{color:'#64748b'}}>नोंदणीकृत लॉगिन खात्यांचे CRM अधिकार फक्त Owner बदलू शकतो. Owner खाते सुरक्षित आहे. नवीन login खाते सध्या Supabase Authentication मधून तयार करून येथे अधिकार द्यावे लागतात.</p>
    {loading&&<p role="status">खाती लोड होत आहेत...</p>}
    {error&&<p role="alert" style={{color:'#b91c1c',overflowWrap:'anywhere'}}>{error}</p>}
    {message&&<p role="status" style={{color:'#15803d',fontWeight:600}}>{message}</p>}
    {!loading&&!error&&!accounts.length&&<p>कोणतीही खाती सापडली नाहीत.</p>}
    <div style={{display:'grid',gap:12}}>
      {accounts.map(a=><article key={a.id} style={{border:'1px solid #dbe2ea',padding:14,borderRadius:12,overflowWrap:'anywhere'}}>
        <strong style={{fontSize:16}}>{accountName(a)}</strong>
        <p style={{margin:'6px 0',fontWeight:600,color:a.is_owner?'#15803d':a.role?'#137a98':'#64748b'}}>{labels[roleOf(a)]||a.role}</p>
        {a.technician_name&&<p style={{margin:'6px 0'}}>Technician: {a.technician_name}</p>}
        <p style={{fontSize:13,color:'#64748b',margin:'8px 0'}}>{descriptions[roleOf(a)]}</p>
        {a.is_owner?<p style={{fontWeight:600,color:'#15803d',marginBottom:0}}>🔒 Protected / बदलता येणार नाही</p>:<button style={{minHeight:40,width:'100%',marginTop:8}} disabled={saving||loading} onClick={()=>edit(a)}>Edit Access / अधिकार बदला</button>}
        {editing?.id===a.id&&<div style={{display:'grid',gap:12,marginTop:14,paddingTop:14,borderTop:'1px solid #dbe2ea'}}>
          <label>Role / अधिकार
            <select style={control} value={role} disabled={saving} onChange={e=>{setRole(e.target.value);if(e.target.value!=='technician')setTech('');setConfirmed(false);}}>
              {['staff','manager','technician','no_access'].map(r=><option key={r} value={r}>{labels[r]}</option>)}
            </select>
          </label>
          <p style={{color:role==='manager'?'#9a3412':'#475569',margin:0,fontSize:14}}>{descriptions[role]} {role==='manager'?'मॅडमला आर्थिक माहिती दाखवायची नसेल तर Staff निवडा.':''}</p>
          {role==='technician'&&<label>Link Technician
            <select value={tech} style={control} disabled={saving} onChange={e=>{setTech(e.target.value);setConfirmed(false);}}>
              <option value="">Select active technician</option>
              {available.map(t=><option key={t.id} value={String(t.id)}>{t.technician_name}</option>)}
            </select>
            {!available.length&&<span style={{color:'#9a3412',fontSize:13}}>Unlinked active technician आवश्यक. Technicians विभागात नोंद करा.</span>}
          </label>}
          {role==='no_access'&&<p style={{color:'#b91c1c',margin:0,fontSize:14}}>लॉगिन खाते किंवा त्याच्या कामांच्या जुन्या नोंदी Delete होणार नाहीत. फक्त CRM अधिकार काढले जातील.</p>}
          <label style={{display:'flex',gap:10,alignItems:'center',fontSize:14}}>
            <input type="checkbox" style={{width:20,minWidth:20,height:20}} checked={confirmed} disabled={saving} onChange={e=>setConfirmed(e.target.checked)}/> या खात्याचे अधिकार बदलण्यास मान्यता.
          </label>
          <div style={{display:'flex',gap:8,justifyContent:'flex-end',flexWrap:'wrap'}}>
            <button disabled={saving} onClick={cancel}>Cancel</button>
            <button className="primary" disabled={saving||!dirty||!valid||!confirmed} onClick={save}>{saving?'Saving...':'Save Access / सेव्ह करा'}</button>
          </div>
        </div>}
      </article>)}
    </div>
    <p style={{fontSize:13,color:'#64748b'}}>अधिकार बदलल्यानंतर संबंधित व्यक्तीने CRM पुन्हा उघडावे. पासवर्ड येथे दिसत नाहीत किंवा बदलले जात नाहीत.</p>
  </section>;
}
