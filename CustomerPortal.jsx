import React,{useState} from 'react';
import {Droplets,ShieldCheck,Smartphone,CalendarDays,Wrench,FileText,ChevronRight,ArrowLeft,CheckCircle2} from 'lucide-react';
import './customer-portal.css';

const cash=value=>value==null?'—':'₹'+Number(value).toLocaleString('en-IN',{maximumFractionDigits:2});
const dt=value=>value?String(value).split('T')[0].split('-').reverse().join('-'):'—';
const demoServices=[
 {booking_id:1001,service_date:'2026-12-01',service_type:'One-time Service',problem:'Machine not powering on',work_done:'Power supply replaced and machine tested',parts_replaced:'SMPS, PP filter',next_service_date:'2027-04-01',service_charge:1100,paid:800,pending:300,materials:[{name:'SMPS',quantity:1,unit:'Nos'},{name:'PP Filter',quantity:1,unit:'Nos'}],bill_photo_count:1},
 {booking_id:1000,service_date:'2026-04-01',service_type:'Installation',work_done:'Machine installed and tested',service_charge:0,paid:0,pending:0,materials:[],bill_photo_count:0}
];

// Coverage is calculated from recorded dates, using the business's local calendar.
// No dates are inferred from current settings: historic contracts stay unchanged.
function coverageToday(){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}
export function coverageStatus(start,end,today=coverageToday()){
 const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(!start&&!end)return {code:'none',label:'नोंद नाही / Not recorded',color:'#52687c',background:'#eef2f6'};
 if(!valid(start)||!valid(end)||start>end)return {code:'incomplete',label:'तारखा तपासा / Dates incomplete',color:'#886018',background:'#fff5d9'};
 if(today<start)return {code:'upcoming',label:'सुरू व्हायचे आहे / Upcoming',color:'#285b9a',background:'#e6f0ff'};
 if(today>end)return {code:'expired',label:'मुदत संपली / Expired',color:'#a42636',background:'#fdecef'};
 return {code:'active',label:'सक्रिय / Active',color:'#137447',background:'#e4f5ea'};
}
export function quotaSummary(total,completed){
 if(total==null||completed==null||!Number.isInteger(Number(total))||!Number.isInteger(Number(completed))||Number(total)<0||Number(completed)<0)return null;
 return {total:Number(total),completed:Number(completed),remaining:Math.max(0,Number(total)-Number(completed))};
}
function CoverageCard({title,start,end,services,completed}){
 const status=coverageStatus(start,end);
 const quota=quotaSummary(services,completed);
 return <article style={{border:'1px solid #dce6ee',borderRadius:12,padding:14,marginTop:12}}>
 <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',flexWrap:'wrap',gap:8,marginBottom:12}}><b>{title}</b><span style={{background:status.background,color:status.color,borderRadius:20,padding:'5px 10px',fontSize:12,fontWeight:650}}>{status.label}</span></div>
 <div className="cp-grid"><div><small>सुरुवात / Valid from</small><b>{dt(start)}</b></div><div><small>समाप्ती / Valid until</small><b>{dt(end)}</b></div></div>
 {quota?<div style={{marginTop:14}}><div className="cp-grid"><div><small>एकूण सर्व्हिस / Included</small><b>{quota.total}</b></div><div><small>पूर्ण / Completed</small><b>{quota.completed}</b></div><div><small>{status.code==='expired'?'न वापरलेल्या / Unused at expiry':'बाकी सर्व्हिस / Remaining'}</small><b style={{color:status.code==='expired'?'#64748b':'#137447'}}>{quota.remaining}</b></div></div><div style={{height:8,background:'#e6edf2',borderRadius:8,overflow:'hidden',marginTop:10}}><div style={{width:(quota.total>0?Math.min(100,100*quota.completed/quota.total):0)+'%',height:'100%',background:'#16805c'}}/></div>{status.code==='expired'&&<p className="cp-muted">मुदत संपली आहे; न वापरलेल्या सर्व्हिस आता उपलब्ध नाहीत.</p>}</div>:services!=null?<p className="cp-muted">एकूण सर्व्हिस: {services} · पूर्ण/बाकी गणना उपलब्ध नाही.</p>:null}
 </article>;
}
// Keep every recorded coverage period. Do not invent warranty for AMC-only customers.
export function customerCoverageRecords(customer={}){
 const warranty=customer.warranty_start_date||customer.warranty_expiry_date?{kind:'warranty',start:customer.warranty_start_date,end:customer.warranty_expiry_date,services:customer.warranty_included_services,completed:customer.warranty_completed_services}:null;
 const amcs=(Array.isArray(customer.amc)?customer.amc:[]).filter(a=>a?.type==='AMC').map(a=>({kind:'amc',start:a.start_date,end:a.end_date,services:a.included_services,completed:a.completed_services,total:a.total,paid:a.paid,pending:a.pending}));
 return [...(warranty?[warranty]:[]),...amcs];
}
export function groupCustomerCoverage(customer={},today=coverageToday()){
 const records=customerCoverageRecords(customer);
 const state=c=>coverageStatus(c.start,c.end,today).code;
 const newest=(a,b)=>String(b.start||'').localeCompare(String(a.start||''));
 return {
  active:records.filter(a=>state(a)==='active').sort((a,b)=>(a.kind==='warranty'?-1:0)-(b.kind==='warranty'?-1:0)||newest(a,b)),
  upcoming:records.filter(a=>state(a)==='upcoming').sort((a,b)=>String(a.start).localeCompare(String(b.start))),
  expired:records.filter(a=>state(a)==='expired').sort((a,b)=>String(b.end).localeCompare(String(a.end))||newest(a,b)),
  incomplete:records.filter(a=>['incomplete','none'].includes(state(a)))
 };
}
export function selectCustomerCoverage(customer={},today=coverageToday()){
 const groups=groupCustomerCoverage(customer,today);
 return groups.active[0]||groups.upcoming[0]||groups.expired[0]||groups.incomplete[0]||null;
}
function CoverageRecord({record}){
 return <div>
 <CoverageCard title={record.kind==='warranty'?'नवीन मशीन वॉरंटी / Machine warranty':'AMC करार / Contract'} start={record.start} end={record.end} services={record.services} completed={record.completed}/>
 {record.kind==='amc'&&record.total!=null&&<div className="cp-grid" style={{marginTop:8}}><div><small>करार रक्कम / AMC amount</small><b>{cash(record.total)}</b></div><div><small>जमा / Paid</small><b>{cash(record.paid)}</b></div><div><small>बाकी / Pending</small><b>{cash(record.pending)}</b></div></div>}
 </div>;
}
export function CustomerCoverage({customer={}}){
 const {active,upcoming,expired,incomplete}=groupCustomerCoverage(customer);
 const groups=[{title:'सक्रिय कव्हरेज / Active coverage',records:active},{title:'आगामी करार / Upcoming coverage',records:upcoming},{title:'जुनी वॉरंटी आणि AMC / Expired coverage history',records:expired},{title:'अपूर्ण नोंदी / Dates incomplete',records:incomplete}];
 return <section className="cp-card"><h2><ShieldCheck size={20}/> वॉरंटी आणि AMC / Coverage</h2>
 {!active.length&&<p className="cp-muted">{groups.some(g=>g.records.length)?'सध्या सक्रिय वॉरंटी किंवा AMC नाही.':'वॉरंटी किंवा AMC करार नोंदलेला नाही.'}</p>}
 {groups.filter(g=>g.records.length).map(g=><div key={g.title} style={{marginTop:18}}><h3 style={{fontSize:15,margin:'0 0 6px',color:'#52687c'}}>{g.title}</h3>{g.records.map((r,i)=><CoverageRecord key={i} record={r}/>)}</div>)}
 <p className="cp-muted" style={{marginBottom:0}}>स्थिती CRM मध्ये नोंदवलेल्या तारखांनुसार आहे.</p>
 </section>;
}
const demoRoutine=(id,date,type)=>({booking_id:id,service_date:date,service_type:type,work_done:'Routine purifier service and cleaning',service_charge:0,paid:0,pending:0,materials:[],bill_photo_count:0});
const demoAMC={...demoServices[0],service_type:'AMC Service',service_charge:0,paid:0,pending:0};
const demoProfiles={
 newMachine:{label:'नवीन मशीन / New machine',installation_date:'2026-04-01',next_service_date:'2027-04-01',warranty_start_date:'2026-04-01',warranty_expiry_date:'2027-03-31',warranty_included_services:2,warranty_completed_services:1,amc:[],services:[{...demoServices[0],service_type:'Warranty Service',service_charge:0,paid:0,pending:0},demoServices[1]]},
 renewed:{label:'वॉरंटी संपल्यावर AMC / Renewed AMC',installation_date:'2025-04-01',next_service_date:'2027-04-01',warranty_start_date:'2025-04-01',warranty_expiry_date:'2026-03-31',warranty_included_services:2,warranty_completed_services:2,amc:[{type:'AMC',start_date:'2026-04-01',end_date:'2027-03-31',included_services:2,completed_services:1,total:2000,paid:1500,pending:500}],services:[demoAMC,demoRoutine(998,'2026-01-01','Warranty Service'),demoRoutine(997,'2025-08-01','Warranty Service'),{...demoServices[1],service_date:'2025-04-01'}]},
 secondRenewal:{label:'दुसऱ्या वर्षी AMC Renewal / AMC history',installation_date:'2024-04-01',next_service_date:'2027-04-01',warranty_start_date:'2024-04-01',warranty_expiry_date:'2025-03-31',warranty_included_services:2,warranty_completed_services:2,amc:[{type:'AMC',start_date:'2026-04-01',end_date:'2027-03-31',included_services:2,completed_services:1,total:2200,paid:2200,pending:0},{type:'AMC',start_date:'2025-04-01',end_date:'2026-03-31',included_services:2,completed_services:2,total:2000,paid:2000,pending:0}],services:[demoAMC,demoRoutine(999,'2026-03-01','AMC Service'),demoRoutine(997,'2025-07-01','AMC Service'),demoRoutine(996,'2025-01-01','Warranty Service'),demoRoutine(995,'2024-08-01','Warranty Service'),{...demoServices[1],service_date:'2024-04-01'}]},
 outside:{label:'इतर दुकानाचे मशीन / AMC only',next_service_date:'2027-04-01',amc:[{type:'AMC',start_date:'2026-12-01',end_date:'2027-11-30',included_services:2,completed_services:1,total:2000,paid:2000,pending:0}],services:[{...demoServices[0],service_type:'AMC Service',service_charge:0,paid:0,pending:0}]},
 oneTime:{label:'फक्त एकदा सर्व्हिस / One-time',next_service_date:'2027-04-01',amc:[],services:[demoServices[0]]}
};

export function CustomerServiceDetails({services=[]}){
 return <section className="cp-card"><h2><Wrench size={20}/> सेवा इतिहास / Service history</h2>{!services.length?<p className="cp-muted">पूर्ण झालेली सर्व्हिस अद्याप नाही.</p>:services.map(s=><article className="cp-history" key={s.booking_id}><CheckCircle2 size={19}/><div style={{minWidth:0,flex:1,overflowWrap:'anywhere'}}><b>{s.service_type}</b><p><CalendarDays size={14}/> {dt(s.service_date)} · Completed</p>
 {s.problem&&<p><strong>Problem:</strong> {s.problem}</p>}{s.work_done&&<p><strong>केलेले काम:</strong> {s.work_done}</p>}{s.parts_replaced&&<p><strong>बदललेले पार्ट्स:</strong> {s.parts_replaced}</p>}
 {s.materials?.length>0&&<ul style={{paddingLeft:20,fontSize:14,margin:'8px 0'}}>{s.materials.map((m,i)=><li key={i}>{m.name} — {m.quantity} {m.unit}</li>)}</ul>}
 <div className="cp-grid"><div><small>एकूण नोंदवलेले शुल्क</small><b>{cash(s.service_charge)}</b></div><div><small>जमा रक्कम / Paid</small><b>{cash(s.paid)}</b></div><div><small>बाकी / Pending</small><b>{cash(s.pending)}</b></div><div><small>पुढील सर्व्हिस</small><b>{dt(s.next_service_date)}</b></div></div>
 {s.digital_bill&&<div style={{borderTop:'1px solid #dce6ee',paddingTop:10,marginTop:12}}><b>Digital bill {s.digital_bill.number}</b>{s.digital_bill.items.map((m,i)=><p key={i}>{m.description} · {m.quantity} {m.unit} × {cash(m.rate)} = {cash(m.amount)}</p>)}<p>Bill total: {cash(s.digital_bill.total)} · Paid: {cash(s.digital_bill.paid)} · Pending: {cash(s.digital_bill.pending)}</p></div>}
 {s.bill_photo_count>0&&<p><FileText size={16}/> Manual bill copy ({s.bill_photo_count}) — WhatsApp पडताळणीनंतर</p>}
 </div></article>)}</section>;
}


// Preview only: no database writes, customer identification, or SMS calls.
const serviceIssues=[
 ['no_water','पाणी येत नाही / No water'],
 ['low_flow','पाणी कमी येते / Low water flow'],
 ['leak','पाणी गळते / Water leakage'],
 ['taste','पाण्याला वास किंवा चव / Taste or smell'],
 ['power','मशीन चालू होत नाही / Not powering on'],
 ['noise','मशीनचा आवाज / Unusual noise'],
 ['routine','नियमित सर्व्हिस किंवा फिल्टर बदलणे / Routine service or filter change'],
 ['other','इतर समस्या / Other problem']
];

function BookingChangeDemo({sample}){
 const [kind,setKind]=useState(''),[reason,setReason]=useState(''),[date,setDate]=useState(''),[preview,setPreview]=useState(null);
 const today=coverageToday();
 const dateOK=/^\d{4}-\d{2}-\d{2}$/.test(date)&&!Number.isNaN(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date&&date>=today;
 const canPreview=Boolean(kind&&reason.trim()&&(kind==='cancel'||dateOK));
 function start(next){setKind(next);setReason('');setDate('');setPreview(null)}
 const fieldStyle={width:'100%',minWidth:0,padding:12,border:'1px solid #cad7e2',borderRadius:10,background:'#fff',color:'#17263b',font:'inherit',fontSize:16};
 return <div style={{marginTop:18,borderTop:'1px solid #dce6ee',paddingTop:16}}>
 <h3 style={{margin:'0 0 8px',fontSize:17}}>Booking बदल / Cancel or reschedule (Demo)</h3>
 <p className="cp-muted">कारण लिहून विनंती करा. ऑफिस मंजुरीनंतरच बुकिंग बदलेल.</p>
 <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
 <button className="cp-preview" type="button" onClick={()=>start('cancel')}>Cancel Booking / बुकिंग रद्द करा</button>
 <button className="cp-preview" type="button" onClick={()=>start('reschedule')}>Reschedule / तारीख बदला</button>
 </div>
 {kind&&<form className="cp-form" style={{marginTop:14}} onSubmit={e=>{e.preventDefault();if(canPreview){setPreview({kind,reason:reason.trim(),date});setKind('')}}}>
  <label>कारण / Reason (Required)<textarea required value={reason} rows={3} maxLength={500} style={fieldStyle} onChange={e=>setReason(e.target.value)} placeholder="कारण लिहा"/></label>
  {kind==='reschedule'&&<label>नवीन सोयीची तारीख / New preferred date<input required type="date" min={today} value={date} onChange={e=>setDate(e.target.value)}/></label>}
  <button type="submit" className="cp-primary" disabled={!canPreview}>विनंतीचा नमुना / Preview request</button>
  <button type="button" className="cp-back" onClick={()=>setKind('')}>Back</button>
 </form>}
 {preview&&<div role="status" className="cp-status" style={{display:'block'}}>
 <b>{preview.kind==='cancel'?'Cancellation Requested (Demo)':'Reschedule Requested (Demo)'}</b>
 <p>Booking: {sample.issue}</p><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>Reason: {preview.reason}</p>
 {preview.kind==='reschedule'&&<p>New preferred date: {dt(preview.date)}</p>}
 <p>Office approval pending. No real booking was changed or request sent.</p>
 </div>}
 </div>;
}

function BookingRequestDemo(){
 const [open,setOpen]=useState(false),[issue,setIssue]=useState(''),[details,setDetails]=useState(''),[preferredDate,setPreferredDate]=useState(''),[sample,setSample]=useState(null);
 const today=coverageToday(),selected=serviceIssues.find(([key])=>key===issue);
 const validDate=!preferredDate||(/^\d{4}-\d{2}-\d{2}$/.test(preferredDate)&&!Number.isNaN(Date.parse(preferredDate))&&new Date(preferredDate).toISOString().slice(0,10)===preferredDate&&preferredDate>=today);
 const canPreview=Boolean(selected)&&validDate&&(issue!=='other'||details.trim().length>0);
 const fieldStyle={width:'100%',minWidth:0,padding:'12px',border:'1px solid #cad7e2',borderRadius:10,background:'#fff',color:'#17263b',font:'inherit',fontSize:16,fontWeight:400};
 function submit(e){
  e.preventDefault();if(!canPreview)return;
  setSample({issue:selected[1],details:details.trim(),preferredDate});setOpen(false);
 }
 function reset(){setIssue('');setDetails('');setPreferredDate('');setSample(null);setOpen(true)}
 return <section className="cp-card" aria-label="Book service preview">
  <h2><CalendarDays size={20}/> नवीन सर्व्हिस / Book service</h2>
  <p className="cp-muted">नमुना विनंती. WhatsApp पडताळणी सुरू झाल्यावरच खऱ्या CRM मध्ये बुकिंग जाईल.</p>
  {!open&&!sample&&<button type="button" className="cp-primary" onClick={()=>setOpen(true)}>सर्व्हिस बुक करा / Book service (Demo)</button>}
  {open&&<form className="cp-form" onSubmit={submit}>
   <label>मशीनची समस्या / Select problem<select value={issue} onChange={e=>setIssue(e.target.value)} required style={fieldStyle}><option value="">समस्या निवडा / Choose problem</option>{serviceIssues.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <label>{issue==='other'?'समस्या लिहा / Describe problem (Required)':'अधिक माहिती / Problem details (Optional)'}<textarea value={details} onChange={e=>setDetails(e.target.value)} required={issue==='other'} maxLength={500} rows={3} placeholder="उदा. मशीनमधून पाणी गळत आहे" style={{...fieldStyle,resize:'vertical'}}/><small className="cp-muted">{details.length}/500</small></label>
   <label>सोयीची तारीख / Preferred service date (Optional)<input type="date" min={today} value={preferredDate} onChange={e=>setPreferredDate(e.target.value)}/></label>
   {!validDate&&<p role="alert" style={{color:'#a42636'}}>आजची किंवा पुढील तारीख निवडा.</p>}
   <button className="cp-primary" type="submit" disabled={!canPreview}>विनंतीचा नमुना पहा / Preview request</button>
   <button className="cp-back" type="button" onClick={()=>setOpen(false)}>रद्द करा / Cancel</button>
  </form>}
  {sample&&!open&&<div role="status" aria-live="polite">
   <div className="cp-status"><CheckCircle2 size={19}/><span>नमुना तयार! कोणतीही खरी बुकिंग जतन किंवा पाठवलेली नाही.</span></div>
   <h3 style={{fontSize:17,marginTop:20}}>Madam च्या CRM मध्ये असे दिसेल (Demo)</h3>
   <div className="cp-grid" style={{marginTop:12}}>
    <div><small>New Booking / Status</small><b>Pending</b></div><div><small>Source</small><b>Customer QR</b></div>
    <div style={{gridColumn:'1/-1'}}><small>मशीनची समस्या / Problem</small><b>{sample.issue}</b></div>
    <div style={{gridColumn:'1/-1'}}><small>अधिक माहिती / Details</small><b style={{whiteSpace:'pre-wrap'}}>{sample.details||'—'}</b></div>
    <div style={{gridColumn:'1/-1'}}><small>सोयीची तारीख / Preferred date</small><b>{sample.preferredDate?dt(sample.preferredDate):'Madam फोन करून ठरवेल / Office to confirm'}</b></div>
   </div>
   <p className="cp-muted">तारीख ऑफिसकडून निश्चित झाल्यावर Technician assign केला जाईल.</p>
   <BookingChangeDemo sample={sample}/>
   <button className="cp-preview" type="button" onClick={reset}>नवीन नमुना / Try another</button>
  </div>}
 </section>;
}

export default function CustomerPortal({publicService=false}){
 const [name,setName]=useState(''),[phone,setPhone]=useState(''),[preview,setPreview]=useState(false),[notice,setNotice]=useState(false);
 const [demoKind,setDemoKind]=useState('newMachine');
 const demoCustomer=demoProfiles[demoKind];
 const valid=name.trim().length>0&&/^[6-9][0-9]{9}$/.test(phone);
 return <div className="cp-shell">
  <header className="cp-header"><div className="cp-brand"><div><b>Modern Water Purifier</b><small>ग्राहक सुविधा / Customer Portal</small></div></div></header>
  <main className="cp-main">
  <aside className="cp-card" style={{padding:14,display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}} aria-label="Shop contact">
   <div><b>दुकानाशी संपर्क / Contact shop</b><p className="cp-muted" style={{margin:'3px 0 0'}}>सर्व्हिससाठी थेट फोन करा</p></div>
   <a href="tel:+919325579521" className="cp-primary" style={{width:'auto',minHeight:44,textDecoration:'none',whiteSpace:'nowrap'}} aria-label="Call Modern Water Purifier 9325579521"><Smartphone size={18}/> 9325579521</a>
  </aside>
  {!preview?<><div className="cp-intro"><h1>माझे वॉटर प्युरिफायर</h1><p>My water purifier</p></div>
  <section className="cp-card"><div className="cp-heading"><span className="cp-symbol"><Smartphone size={24}/></span><div><h2>ग्राहक लॉगिन</h2><p>Customer login</p></div></div>
   {publicService?<div className="cp-status" role="status"><ShieldCheck size={19}/><span>ऑनलाइन WhatsApp OTP पडताळणी अजून सुरू झालेली नाही. सर्व्हिससाठी वरील दुकानाच्या क्रमांकावर संपर्क करा. / Online verification is not available yet. Please call the shop.</span></div>:<form onSubmit={e=>{e.preventDefault();if(valid)setNotice(true)}} className="cp-form">
    <label>ग्राहकाचे नाव / Full name<input autoComplete="name" required maxLength={150} value={name} onChange={e=>{setName(e.target.value);setNotice(false)}} placeholder="नाव टाका"/></label>
    <label>नोंदणीकृत मोबाईल / Registered mobile<div className="cp-phone"><span>+91</span><input autoComplete="tel-national" inputMode="numeric" type="tel" required pattern="[6-9][0-9]{9}" maxLength={10} value={phone} onChange={e=>{setPhone(e.target.value.replace(/\D/g,'').slice(0,10));setNotice(false)}} placeholder="10 digit mobile number"/></div></label>
    <button className="cp-primary" type="submit" disabled={!valid}>WhatsApp OTP (Demo) <ChevronRight size={18}/></button>
   </form>}
   {!publicService&&<div className="cp-status" role="status"><ShieldCheck size={19}/><span>{notice?'WhatsApp OTP अजून सुरू केलेला नाही. OTP पाठवलेला नाही; तुमची माहिती जतन केलेली नाही.':'WhatsApp पडताळणी लवकरच उपलब्ध होईल. सध्या हा फक्त पूर्वावलोकन फॉर्म आहे.'}</span></div>}
  </section>{!publicService&&<button type="button" className="cp-preview" onClick={()=>{setName('');setPhone('');setNotice(false);setPreview(true)}}>ग्राहकाला काय दिसेल? / View sample <ChevronRight size={18}/></button>}
  </>:<><button className="cp-back" onClick={()=>setPreview(false)}><ArrowLeft size={17}/> लॉगिनकडे परत / Back</button><div className="cp-demo">नमुना माहिती / Demo only — खरा ग्राहक डेटा नाही</div><div className="cp-intro"><h1>माझे वॉटर प्युरिफायर</h1><p>Sample customer</p></div><section className="cp-card cp-form"><label>ग्राहक प्रकार (नमुना) / Demo scenario<select value={demoKind} onChange={e=>setDemoKind(e.target.value)} style={{width:"100%",padding:12,border:"1px solid #cad7e2",borderRadius:10,background:"#fff",color:"#17263b",font:"inherit"}}>{Object.entries(demoProfiles).map(([k,d])=><option key={k} value={k}>{d.label}</option>)}</select></label></section>
   <section className="cp-card"><div className="cp-heading"><span className="cp-symbol"><Droplets size={24}/></span><div><h2>RO Water Purifier</h2><p>Sample model · MH-001</p></div></div><div className="cp-grid">{demoCustomer.installation_date&&<div><small>Installation / इंस्टॉलेशन</small><b>{dt(demoCustomer.installation_date)}</b></div>}<div><small>Next service / पुढील सर्व्हिस</small><b>{dt(demoCustomer.next_service_date)}</b></div></div></section>
   <BookingRequestDemo key={demoKind}/>
   <CustomerCoverage customer={demoCustomer}/>
   <CustomerServiceDetails services={demoCustomer.services}/>
   
  </>}
  <footer>© {new Date().getFullYear()} Modern Water Purifier</footer>
  </main></div>;
}
