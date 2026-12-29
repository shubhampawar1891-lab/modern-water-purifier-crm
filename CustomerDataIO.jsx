import React,{useState} from 'react';

const fields=['name','phone','area','address','ro_brand','model','customer_type','customer_status','installation_date','warranty_start_date','warranty_expiry_date','last_service_date','next_service_date','notes'];
const exportFields=['id',...fields,'created_at'];
const dates=fields.filter(f=>f.endsWith('_date'));
const inputStyle={width:'100%',maxWidth:'100%',boxSizing:'border-box',padding:'12px',fontSize:16};
function phoneKey(value){
  let s=String(value??'').replace(/[\s()+.-]/g,'');
  if(/^91\d{10}$/.test(s))s=s.slice(2);
  if(/^0\d{10}$/.test(s))s=s.slice(1);
  return /^\d{10}$/.test(s)?s:'';
}
function dateValue(value){
  if(!value)return null;
  let s=value.trim(),m=s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if(m)s=m[3]+'-'+m[2]+'-'+m[1];
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('Use YYYY-MM-DD or DD-MM-YYYY');
  const d=new Date(s+'T00:00:00Z');
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s||s<'1900-01-01'||s>'2100-12-31')throw Error('Invalid date');
  return s;
}
export function parseCsv(text){
  const source=text.replace(/^\uFEFF/,'');
  const records=[];let record=[],value='',quoted=false,closed=false;
  function cell(){record.push(value);value='';closed=false;}
  function line(){cell();if(record.some(v=>v.trim()))records.push(record);record=[];}
  for(let i=0;i<source.length;i++){
    const c=source[i];
    if(quoted){
      if(c==='"'){if(source[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}
      else value+=c;
    }else if(c===','){cell();}
    else if(c==='\r'||c==='\n'){if(c==='\r'&&source[i+1]==='\n')i++;line();}
    else if(c==='"'&&!closed&&value===''){quoted=true;}
    else if(c==='"'||closed){throw Error('Invalid CSV quoting. Save as CSV UTF-8 in Excel.');}
    else value+=c;
  }
  if(quoted)throw Error('Unclosed CSV quote.');
  if(record.length||value||closed)line();
  return records;
}
function escapeCell(value){
  let s=String(value??'');
  if(/^[\s\uFEFF]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
}
function csv(headers,rows){return '\uFEFF'+[headers.join(','),...rows.map(r=>headers.map(h=>escapeCell(r[h])).join(','))].join('\r\n')+'\r\n';}
function download(name,content,type='text/csv;charset=utf-8'){
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function allCustomers(supabase){
  let rows=[];
  for(let start=0;;start+=500){
    const {data,error}=await supabase.from('customers').select(exportFields.join(',')).order('id').range(start,start+499);
    if(error)throw error;
    rows.push(...data);if(data.length<500)return rows;
  }
}
export function validateCsv(source,existing){
  const records=parseCsv(source);
  const headers=(records.shift()||[]).map(v=>v.trim().toLowerCase());
  if(!headers.includes('name')||!headers.includes('phone')||!headers.includes('customer_type'))throw Error('Required headers: name, phone, customer_type. Download the template.');
  if(new Set(headers).size!==headers.length||headers.some(h=>!exportFields.includes(h)))throw Error('Unknown or repeated column. Use the template headers.');
  if(!records.length||records.length>5000)throw Error('1 to 5,000 customer rows per file.');
  const known=new Set(existing.map(r=>phoneKey(r.phone)||String(r.phone??'').replace(/\D/g,'').slice(-10)));
  const seen=new Set(), errors=[],rows=[];
  records.forEach((record,i)=>{
    const issues=[],row={};const raw=Object.fromEntries(headers.map((h,j)=>[h,(record[j]??'').trim()]));
    if(record.length!==headers.length)issues.push('Wrong number of columns');
    for(const f of fields){
      const value=raw[f]||'';
      if(dates.includes(f)){try{row[f]=dateValue(value);}catch(e){issues.push(f+': '+e.message);}}
      else row[f]=value||null;
    }
    row.phone=phoneKey(raw.phone);
    if(!row.name)issues.push('Name required');
    if(!row.phone)issues.push('Valid 10-digit phone required');
    else{if(known.has(row.phone))issues.push('Phone already exists');if(seen.has(row.phone))issues.push('Duplicate phone in file');seen.add(row.phone);}
    if(row.customer_type==='One-time Service')row.customer_type='One-time Work';
    if(!['New Machine','AMC','One-time Work'].includes(row.customer_type))issues.push('Customer type must be New Machine, AMC or One-time Work');
    row.customer_status=row.customer_status||'Active';
    if(!['Active','Inactive'].includes(row.customer_status))issues.push('Status must be Active or Inactive');
    if(row.customer_type==='New Machine'&&!row.installation_date)issues.push('Installation date required');
    if(Boolean(row.warranty_start_date)!==Boolean(row.warranty_expiry_date))issues.push('Provide both warranty dates or neither');
    if(row.warranty_start_date&&row.warranty_expiry_date&&row.warranty_start_date>row.warranty_expiry_date)issues.push('Warranty expiry precedes start');
    if(row.last_service_date&&row.next_service_date&&row.last_service_date>row.next_service_date)issues.push('Next service precedes last service');
    if(issues.length)errors.push({row:i+2,reason:issues.join('; ')});
    else rows.push(row);
  });
  return {rows,errors,total:records.length};
}
export default function CustomerDataIO({supabase,onImported}){
  const [file,setFile]=useState(null),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(false);
  const dated=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}).replaceAll('/','-');
  async function check(){
    setBusy(true);setPreview(null);setMsg('');setError('');setConfirmed(false);
    try{
      if(!file||!file.name.toLowerCase().endsWith('.csv'))throw Error('CSV UTF-8 file निवडा.');
      if(file.size>5*1024*1024)throw Error('File limit: 5 MB');
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      setPreview(validateCsv(raw,await allCustomers(supabase)));
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function save(){
    if(busy||!confirmed||!preview?.rows.length||preview.errors.length)return;
    setBusy(true);setError('');setMsg('');setConfirmed(false);
    try{
      const {data,error}=await supabase.rpc('crm_import_customers',{p_rows:preview.rows});
      if(error)throw error;
      setPreview(null);setFile(null);
      setMsg(data+' ग्राहक यशस्वीपणे जोडले / Imported successfully.');
      try{await onImported?.();}catch(e){setMsg(data+' ग्राहक जोडले. सूची अपडेट करण्यासाठी पेज Refresh करा.');}
    }catch(e){setError(e.message+' — पुन्हा फाइल तपासा.');setPreview(null);}
    finally{setBusy(false);}
  }
  async function exportData(format){
    setBusy(true);setMsg('');setError('');
    try{
      const rows=await allCustomers(supabase);
      if(format==='json')download('customers-'+dated()+'.json',JSON.stringify(rows,null,2),'application/json');
      else download('customers-'+dated()+'.csv',csv(exportFields,rows));
      setMsg(rows.length+' ग्राहकांची फाइल तयार झाली. Downloads तपासा.');
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="panel" style={{minWidth:0}}>
    <h2>Customer Data / Import &amp; Export</h2>
    <p style={{color:'#64748b'}}>वहीतील ग्राहक Excel मध्ये भरून CSV UTF-8 म्हणून सेव्ह करा. एकावेळी 5,000 नोंदी (5 MB पर्यंत). जुनी नोंद बदलली जाणार नाही.</p>
    <div style={{display:'grid',gap:12}}>
      <button className="primary" disabled={busy} onClick={()=>download('customer-import-template.csv',csv(fields,[]))}>↓ Excel CSV Template</button>
      <p style={{fontSize:14}}>Name, phone, customer_type आवश्यक. Customer type: New Machine / AMC / One-time Work. तारखा YYYY-MM-DD किंवा DD-MM-YYYY. फोन कॉलम Excel मध्ये Text ठेवा. बाकी माहिती ऐच्छिक.</p>
      <label>CSV File / फाइल निवडा
        <input style={inputStyle} type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);setPreview(null);setConfirmed(false);setError('');setMsg('');}}/>
      </label>
      <button disabled={busy||!file} onClick={check}>{busy?'Please wait...':'Check & Preview / तपासा'}</button>
      {preview&&<div style={{border:'1px solid #cbd5e1',borderRadius:12,padding:12,overflowWrap:'anywhere'}}>
        <p><strong>एकूण {preview.total} | योग्य {preview.rows.length} | चुकीच्या {preview.errors.length}</strong></p>
        {preview.errors.length>0?<><p style={{color:'#b91c1c'}}>Import थांबवला. चुका दुरुस्त करून फाइल पुन्हा निवडा.</p>
          {preview.errors.slice(0,10).map(e=><p key={e.row}>Row {e.row}: {e.reason}</p>)}
          <button onClick={()=>download('import-errors.csv',csv(['row','reason'],preview.errors))}>Download errors</button></>:<>
          <p>पहिल्या {Math.min(10,preview.rows.length)} नोंदी:</p>
          {preview.rows.slice(0,10).map((r,i)=><p key={i}>{r.name} · {r.phone} · {r.customer_type}</p>)}
          <label style={{display:'flex',gap:10,alignItems:'center'}}><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> तपासले. या {preview.rows.length} नवीन नोंदी जोडण्यास मान्यता.</label>
          <button className="primary" disabled={busy||!confirmed} onClick={save}>Import {preview.rows.length} Customers</button>
        </>}
      </div>}
      <hr/>
      <button className="primary" disabled={busy} onClick={()=>exportData('csv')}>↓ Download Customers (CSV / Excel)</button>
      <button disabled={busy} onClick={()=>exportData('json')}>↓ Download Customers (JSON)</button>
      <p style={{fontSize:13,color:'#64748b'}}>फक्त ग्राहकांची माहिती. CSV मध्ये Excel formula सुरक्षिततेसाठी काही मजकुरापुढे apostrophe जोडला जातो. JSON मूळ माहिती जशीच्या तशी ठेवते. Import करताना नवीन IDs तयार होतात. हा पूर्ण database backup किंवा AMC/पेमेंट/बुकिंग restore नाही. फाइल सुरक्षित ठेवा.</p>
      {msg&&<p role="status" style={{color:'#15803d',fontWeight:600}}>{msg}</p>}
      {error&&<p role="alert" style={{color:'#b91c1c',fontWeight:600}}>{error}</p>}
    </div>
  </section>;
}
