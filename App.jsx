import {MachineAssemblyHistory} from './MachineAssemblyPanel.jsx';
import QuickBookingCustomer from './QuickBookingCustomer.jsx';
import {requestPasswordReset,resetRedirect,PRODUCTION_ORIGIN} from './passwordRecovery.mjs';
import React,{useState,useEffect} from 'react';
import {usePagination,Pagination} from './Pagination.jsx';
import {createClient} from '@supabase/supabase-js';
import {
  LayoutDashboard,Users,CalendarDays,Wrench,
  ShieldCheck,Wallet,UserCog,Menu,Search,Plus,
  Droplets,ArrowUpRight,Clock3,CheckCircle2,X,
  LogOut,Eye,Pencil,Trash2,Settings,FileText,Package,RefreshCw
} from 'lucide-react';
import AMCPanel from './AMCPanel.jsx';
import ServiceRulesPanel,{fetchRules,addMonths} from './ServiceRules.jsx';
import ReminderSettingsPanel from './ReminderSettings.jsx';
import CustomerDataIO from './CustomerDataIO.jsx';
import ServiceCardImport from './ServiceCardImport.jsx';
import UserAccessPanel from './UserAccessPanel.jsx';
import PaymentsPanel from './PaymentsPanel.jsx';
import BillingPanel from './BillingPanel.jsx';
import StockPanel from './StockPanel.jsx';
import TradePanel from './TradePanel.jsx';
import DashboardPanel from './DashboardPanel.jsx';
import StaffPanel, { useCRMRole } from './StaffPanel.jsx';
import TechnicianPanel from './TechnicianPanel.jsx';
import CompletionAudit from './CompletionAudit.jsx';
import BillPhotoPanel from './BillPhotoPanel.jsx';
import PhotoBackupPanel from './PhotoBackupPanel.jsx';
import BookingConfirmation from './BookingConfirmation.jsx';
import {addCancellationNote} from './bookingConfirmation.mjs';
function refreshWholeApp(){
  if(navigator.onLine===false){window.alert('इंटरनेट बंद आहे. कनेक्शन सुरू करून Refresh करा.');return;}
  if(!window.confirm('पूर्ण ॲप Refresh करायचे? Save न केलेली माहिती जाऊ शकते. आधी Save करा. जतन केलेला डेटा आणि Login सुरक्षित राहतील.'))return;
  const url=new URL(window.location.href);
  url.searchParams.set('app_refresh',String(Date.now()));
  window.location.replace(url.href);
}

const supabase=createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

const nav=[
  ['Dashboard','डॅशबोर्ड',LayoutDashboard],
  ['Customers','ग्राहक',Users],
  ['Bookings','सेवा बुकिंग',CalendarDays],
  ['Service History','सेवा इतिहास',Wrench],
  ['AMC & Warranty','AMC आणि Warranty',ShieldCheck],
  ['Billing','बिल व कोटेशन',FileText],
  ['Stock','स्टॉक व्यवस्थापन',Package],
  ['Wholesale','होलसेल व खरेदी',Package],
  ['Payments','पेमेंट',Wallet],
  ['Technicians','Technicians',UserCog],
  ['Settings','सेटिंग्ज',Settings]
];


const customerForm={
  name:'',
  phone:'',
  area:'',
  address:'',
  ro_brand:'',
  model:'',
  customer_type:'',
  customer_status:'Active',
  installation_date:'',
  warranty_start_date:'',
  warranty_expiry_date:'',
  last_service_date:'',
  next_service_date:'',
  notes:''
};

const technicianForm={
  technician_name:'',
  phone_number:'',
  address:'',
  joining_date:'',
  status:'Active'
};

const minDate='2000-01-01';
const maxDate='2099-12-31';

const dateFields=[
  'installation_date',
  'warranty_start_date',
  'warranty_expiry_date',
  'last_service_date',
  'next_service_date',
  'booking_date',
  'scheduled_date',
  'joining_date'
];

const statusOptions=[
  ['pending','Pending'],
  ['in_progress','In Progress'],
  ['completed','Completed'],
  ['cancelled','Cancelled']
];

const workOptions=[
  'New Machine Installation',
  'Warranty Service',
  'AMC Service',
  'AMC Warranty Visit',
  'One-time Service',
  'Repair',
  'Filter Replacement',
  'Other'
];

const fieldStyle={
  width:'100%',
  padding:'11px',
  border:'1px solid #cbd5e1',
  borderRadius:'8px',
  background:'#fff',
  color:'#111827',
  boxSizing:'border-box'
};

function today(){
  const parts=new Intl.DateTimeFormat('en-GB',{
    timeZone:'Asia/Kolkata',
    year:'numeric',
    month:'2-digit',
    day:'2-digit'
  }).formatToParts(new Date());

  const get=type=>parts.find(p=>p.type===type).value;

  return `${get('year')}-${get('month')}-${get('day')}`;
}

function newBooking(){
  return {
    customer_id:'',
    work_type:'',
    booking_source:'Phone',
    booking_date:today(),
    scheduled_date:today(),
    service_status:'pending',
    technician_id:'',
    service_charge:'0',
    notes:''
  };
}

function validDate(value){
  if(!value)return true;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+'T00:00:00Z');
  return !Number.isNaN(d.getTime())
    &&d.toISOString().slice(0,10)===value
    &&value>=minDate
    &&value<='2100-12-31';
}

function formatDate(value){
  if(!value)return '—';
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ?value.split('-').reverse().join('-')
    :value;
}


function money(value){
  return '₹'+Number(value||0).toLocaleString('en-IN',{
    maximumFractionDigits:2
  });
}

function statusName(value){
  return statusOptions.find(([k])=>k===value)?.[1]
    ||value||'—';
}

async function loadRows(table,columns='*'){
  const rows=[];
  const size=500;

  for(let offset=0;;offset+=size){
    const {data,error}=await supabase
      .from(table)
      .select(columns)
      .order('id')
      .range(offset,offset+size-1);

    if(error)throw error;

    rows.push(...(data||[]));

    if(!data||data.length<size)break;
  }

  return rows;
}

function Field({
  label,name,value,onChange,type='text',
  options,required=false,readOnly=false,
  min,max,step
}){
  return(
    <label>
      {label}

      {options?(
        <select
          style={fieldStyle}
          value={value??''}
          required={required}
          onChange={e=>onChange(name,e.target.value)}>

          {!required&&<option value="">Not Assigned / Select</option>}

          {required&&<option value="">Select</option>}

          {options.map(item=>(
            <option
              key={Array.isArray(item)?item[0]:item}
              value={Array.isArray(item)?item[0]:item}>
              {Array.isArray(item)?item[1]:item}
            </option>
          ))}
        </select>

      ):type==='textarea'?(
        <textarea style={fieldStyle} rows={3} required={required}
          value={value??''}
          onChange={e=>onChange(name,e.target.value)}/>

      ):(
        <input
          style={fieldStyle}
          type={type}
          value={value??''}
          required={required}
          readOnly={readOnly}
          min={min}
          max={max}
          step={step}
          pattern={type==='tel'?'[0-9]{10}':undefined}
          maxLength={type==='tel'?10:undefined}
          onChange={e=>onChange(name,e.target.value)}
        />
      )}
    </label>
  );
}

function Status({value}){
  const color=
    ['Active','completed'].includes(value)?'#15803d':
    ['Inactive','cancelled'].includes(value)?'#b91c1c':
    '#b45309';

  return(
    <span style={{
      color,
      fontWeight:600,
      whiteSpace:'nowrap'
    }}>
      {statusName(value)}
    </span>
  );
}

function Actions({onView,onEdit,onDelete,disabled}){
  return(
    <div style={{display:'flex',gap:9}}>
      <button title="View" aria-label="View"
        onClick={onView} disabled={disabled}
        style={{color:'#2563eb'}}>
        <Eye size={18}/>
      </button>

      <button title="Edit" aria-label="Edit"
        onClick={onEdit} disabled={disabled}
        style={{color:'#15803d'}}>
        <Pencil size={18}/>
      </button>

      {onDelete&&
        <button title="Delete" aria-label="Delete"
          disabled={disabled}
          onClick={onDelete}
          style={{color:'#dc2626'}}>
          <Trash2 size={18}/>
        </button>
      }
    </div>
  );
}

function Modal({title,children,onClose,busy,onSubmit}){
  const Tag=onSubmit?'form':'div';

  return(
    <div className="modalBg"
      onClick={()=>{if(!busy)onClose();}}>
      <Tag
        className="modal"
        style={{
          maxHeight:'90vh',
          overflowY:'auto',
          width:'min(600px,92vw)'
        }}
        onSubmit={onSubmit}
        onClick={e=>e.stopPropagation()}>

        <div className="panelHead">
          <h2>{title}</h2>
          <button type="button"
            disabled={busy}
            onClick={onClose}>
            <X size={20}/>
          </button>
        </div>

        {children}
      </Tag>
    </div>
  );
}

function CustomerCall({phone}){
  const match=String(phone||'').replace(/\D/g,'').match(/^(?:91|0)?([6-9]\d{9})$/);
  return match?<div style={{margin:'12px 0'}}><a href={'tel:+91'+match[1]} aria-label={'Call customer '+match[1]} style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minHeight:44,padding:'8px 18px',background:'#117b96',color:'#fff',borderRadius:8,textDecoration:'none',fontWeight:700}}>☎ Call Customer / कॉल करा</a></div>:<p style={{color:'#64748b'}}>वैध मोबाईल नंबर उपलब्ध नाही.</p>;
}
function useCustomerAmc(customer,enabled,userId){
  const [result,setResult]=useState(null);
  const id=enabled?customer?.id:null;
  const expectedExpiry=customer?.reminder_amc_expiry||'';
  useEffect(()=>{
    if(!id||!userId){setResult(null);return;}
    let active=true;setResult(null);
    async function load(){
      try{
        const [operational,archived,completed,history]=await Promise.all([
          supabase.from('amc_contracts').select('*').eq('customer_id',id).eq('contract_type','AMC'),
          supabase.from('crm_service_card_imports').select('coverage:card_data->coverage').eq('customer_id',id).eq('status','imported'),
          supabase.from('bookings').select('amc_contract_id,completed_date').eq('customer_id',id).eq('service_status','completed').not('amc_contract_id','is',null),
          supabase.from('service_history').select('id,service_date,service_type,work_done,parts_replaced').eq('customer_id',id).order('service_date',{ascending:false})
        ]);
        if(operational.error||archived.error||completed.error||history.error)throw Error('AMC तारखा लोड झाल्या नाहीत.');
        const dates=[...(operational.data||[]).map(v=>({id:v.id,start:v.start_date,end:v.end_date,source:'CRM',included:Number(v.included_services),amount:v.amount,workDate:v.contract_work_date,work:v.contract_work_done,parts:v.contract_parts_changed,freeDates:(completed.data||[]).filter(b=>String(b.amc_contract_id)===String(v.id)).map(b=>b.completed_date).sort(),used:(completed.data||[]).filter(b=>String(b.amc_contract_id)===String(v.id)).length})),...(archived.data||[]).flatMap(r=>(Array.isArray(r.coverage)?r.coverage:[]).filter(v=>v.type==='AMC').map(v=>({start:v.start,end:v.end,source:'Old Card',amount:v.charged,workDate:(history.data||[]).find(h=>h.service_type==='AMC Contract'&&h.service_date>=v.start&&h.service_date<=v.end)?.service_date,work:(history.data||[]).find(h=>h.service_type==='AMC Contract'&&h.service_date>=v.start&&h.service_date<=v.end)?.work_done,parts:(history.data||[]).find(h=>h.service_type==='AMC Contract'&&h.service_date>=v.start&&h.service_date<=v.end)?.parts_replaced,freeDates:(history.data||[]).filter(h=>h.service_type==='Free Service'&&h.service_date>=v.start&&h.service_date<=v.end).map(h=>h.service_date).sort(),used:(history.data||[]).filter(h=>h.service_type==='Free Service'&&h.service_date>=v.start&&h.service_date<=v.end).length})))].filter(v=>v.start&&v.end&&v.end>=v.start);
        const now=new Date(Date.now()+19800000).toISOString().slice(0,10);
        dates.sort((a,b)=>Number(b.end===expectedExpiry)-Number(a.end===expectedExpiry)||Number(b.start<=now&&b.end>=now)-Number(a.start<=now&&a.end>=now)||String(b.end).localeCompare(String(a.end))||Number(b.source==='CRM')-Number(a.source==='CRM'));
        if(active)setResult({id,userId,expectedExpiry,contract:dates[0]||null,contracts:dates,history:history.data||[]});
      }catch(e){if(active)setResult({id,userId,expectedExpiry,error:true});}
    }
    load();return()=>{active=false;};
  },[id,userId,expectedExpiry]);
  return id&&result?.id===id&&result.userId===userId&&result.expectedExpiry===expectedExpiry?result:null;
}

function Details({items}){
  return(
    <div>
      {items.map(([label,value])=>(
        <div key={label} style={{
          padding:'10px 0',
          borderBottom:'1px solid #e2e8f0'
        }}>
          <small style={{color:'#475569'}}>
            {label}
          </small>
          <div style={{
            fontWeight:600,
            color:'#111827',
            whiteSpace:'pre-wrap',
            overflowWrap:'anywhere'
          }}>
            {value??'—'}
          </div>
        </div>
      ))}
    </div>
  );
}


const businessSettingsFields='business_name,business_phone,whatsapp_phone,business_address,business_email';
function AdminSettingsPanel({supabase,session,onImported,technicians}){
  const [profile,setProfile]=useState(null);
  const [baseline,setBaseline]=useState(null);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;
    setLoading(true);setError('');setMessage('');
    supabase.from('crm_business_settings').select(businessSettingsFields).eq('id',1).single()
      .then(({data,error})=>{
        if(!active)return;
        if(error){setError(error.message);setProfile(null);setBaseline(null);}
        else{setProfile(data);setBaseline(data);}
        setLoading(false);
      }).catch(e=>{if(active){setError(e.message||'Unable to load settings');setLoading(false);}});
    return ()=>{active=false;};
  },[supabase,reload]);
  const fields=[
    ['business_name','व्यवसायाचे नाव / Business Name','text',120,true],
    ['business_phone','मोबाईल / Business Phone','tel',16,false],
    ['whatsapp_phone','WhatsApp Number','tel',16,false],
    ['business_email','Email (Optional)','email',254,false]
  ];
  const dirty=profile&&baseline&&Object.keys(profile).some(k=>profile[k]!==baseline[k]);
  function change(key,value){setProfile(p=>({...p,[key]:value}));setMessage('');setError('');}
  async function save(e){
    e.preventDefault();
    if(!profile||saving)return;
    setSaving(true);setError('');setMessage('');
    try{
      const clean=Object.fromEntries(Object.entries(profile).map(([k,v])=>[k,String(v??'').trim()]));
      if(!clean.business_name)throw new Error('व्यवसायाचे नाव आवश्यक आहे.');
      for(const k of ['business_phone','whatsapp_phone']){
        if(clean[k]&&!/^\+?[0-9]{10,15}$/.test(clean[k]))throw new Error('मोबाईल नंबर 10 ते 15 अंकांचा असावा.');
      }
      const {data,error}=await supabase.from('crm_business_settings').update(clean).eq('id',1).select(businessSettingsFields).single();
      if(error)throw error;
      setProfile(data);setBaseline(data);setMessage('Settings सेव्ह झाल्या / Saved successfully.');
    }catch(e){setError(e.message||'Settings could not be saved');}
    finally{setSaving(false);}
  }
  return <div style={{display:'grid',gap:16}}>
    <section className="panel">
      <div className="panelHead" style={{display:'flex',flexWrap:'wrap',gap:12,justifyContent:'space-between',alignItems:'center'}}>
        <h2 style={{margin:0}}>व्यवसायाची माहिती / Business Profile</h2>
        <button type="button" disabled={saving||loading} onClick={()=>{if(!dirty||window.confirm('Unsaved changes discard करायचे?'))setReload(x=>x+1);}}>Refresh</button>
      </div>
      {loading&&<p role="status">Settings लोड होत आहेत...</p>}
      {error&&<p role="alert" style={{color:'#b91c1c',overflowWrap:'anywhere'}}>{error}</p>}
      {profile&&!loading&&<form onSubmit={save}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,245px),1fr))',gap:16}}>
          {fields.map(([key,label,type,max,required])=><label key={key} style={{display:'grid',gap:6,minWidth:0,fontWeight:600}}>
            {label}
            <input style={{width:'100%',minWidth:0,padding:12,border:'1px solid #cbd5e1',borderRadius:8,fontSize:16,background:'#fff',color:'#111827'}} type={type} maxLength={max} required={required} value={profile[key]||''} disabled={saving} onChange={e=>change(key,e.target.value)}/>
          </label>)}
          <label style={{display:'grid',gap:6,gridColumn:'1 / -1',fontWeight:600}}>पत्ता / Business Address
            <textarea style={{width:'100%',minWidth:0,padding:12,border:'1px solid #cbd5e1',borderRadius:8,fontSize:16,background:'#fff',color:'#111827'}} rows={3} maxLength={500} disabled={saving} value={profile.business_address||''} onChange={e=>change('business_address',e.target.value)}/>
          </label>
        </div>
        <div style={{marginTop:16,display:'flex',gap:10,flexWrap:'wrap',justifyContent:'flex-end'}}>
          <button type="button" disabled={saving||!dirty} onClick={()=>{setProfile(baseline);setError('');setMessage('');}}>Cancel</button>
          <button type="submit" className="primary" disabled={saving||!dirty}>{saving?'Saving...':'Save Settings / सेव्ह करा'}</button>
        </div>
        {message&&<p role="status" style={{color:'#15803d',fontWeight:600}}>{message}</p>}
        <p style={{color:'#64748b',fontSize:13}}>व्यवसायाची माहिती डेटाबेसमध्ये साठवली जाते. इतर स्क्रीनवरील ब्रँडिंग व बिलांशी जोडणी पुढील अपडेटमध्ये होईल.</p>
      </form>}
    </section>
    <ServiceRulesPanel supabase={supabase}/>
    <ReminderSettingsPanel supabase={supabase}/>
    <CustomerDataIO supabase={supabase} onImported={onImported}/>
    <UserAccessPanel supabase={supabase} technicians={technicians}/>
    <section className="panel">
      <h2>Security / सुरक्षा</h2>
      <p style={{color:'#15803d',fontWeight:600}}>Owner / Admin access</p>
      <p>फक्त Owner या Settings पाहू आणि बदलू शकतो. Staff, Manager आणि Technician यांना प्रवेश नाही.</p>
      <p style={{overflowWrap:'anywhere'}}>Account: {session?.user?.email||'—'}</p>
    </section>
    <section className="panel">
      <h2>Backup & Recovery</h2>
      <p>Business data आणि structure च्या स्वतंत्र प्रती Private Library मध्ये सुरक्षित केल्या आहेत. Daily backup task चे यश त्याच्या स्वतंत्र रनमध्ये तपासा.</p>
      <p style={{color:'#64748b'}}>Customer CSV/JSON export उपलब्ध आहे. Full database backup download आणि restore अद्याप तयार झालेले नाहीत. बिलांचे फोटो Private Storage मध्ये आहेत; खाली स्वतंत्र ZIP export उपलब्ध आहे.</p>
    </section>
    <PhotoBackupPanel supabase={supabase}/>
    <section className="panel">
      <h2>App Information</h2>
      <p>Modern Water Purifier CRM · v3.7</p>
      <p style={{color:'#64748b'}}>Android / iPhone PWA installation उपलब्ध आहे. इंटरनेट आवश्यक आहे. पूर्ण database restore आणि automatic photo backup अजून बाकी आहेत.</p>
    </section>
  </div>;
}

export default function App(){

  const [page,setPage]=useState('Dashboard');
  const [customerRules,setCustomerRules]=useState(null);
  const [mobile,setMobile]=useState(false);

  const [customers,setCustomers]=useState([]);
  const [bookings,setBookings]=useState([]);
  const [technicians,setTechnicians]=useState([]);

  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('');
  const [customerSearch,setCustomerSearch]=useState('');
  const [notice,setNotice]=useState('Connecting...');
  const [errors,setErrors]=useState({});
  const [dataLoading,setDataLoading]=useState(false);

  const [renewal,setRenewal]=useState(null);
  const [dialog,setDialog]=useState(null);
  const [selected,setSelected]=useState(null);
  const [form,setForm]=useState({});
  const [busy,setBusy]=useState(false);

  const [session,setSession]=useState(null);
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [loginError,setLoginError]=useState('');
  const [loading,setLoading]=useState(true);
  const [loggingIn,setLoggingIn]=useState(false);

  const [forgot,setForgot]=useState(false);
  const [resetNotice,setResetNotice]=useState('');
  const [resetBusy,setResetBusy]=useState(false);

  const userId=session?.user?.id;
  const profileAmc=useCustomerAmc(selected,dialog?.kind==='customer'&&dialog?.mode==='view',userId);

  useEffect(()=>{
    supabase.auth.getSession().then(({data,error})=>{
      setSession(data.session);
      if(error)setLoginError(error.message);
      setLoading(false);
    }).catch(error=>{
      setLoginError(error.message);
      setLoading(false);
    });

    const {data:{subscription}}=
      supabase.auth.onAuthStateChange((event,session)=>{
        setSession(session);
      });

    return ()=>subscription.unsubscribe();
  },[]);

  useEffect(()=>{
    let cancelled=false;

    setCustomers([]);
    setBookings([]);
    setTechnicians([]);
    setErrors({});
    setDialog(null);
    setSelected(null);

    if(!userId){
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    setNotice('Loading database...');

    async function loadAll(){
      const results=await Promise.allSettled([
        loadRows('customers'),
        loadRows('bookings'),
        loadRows(
          'technicians',
          'id,technician_name,phone_number,address,joining_date,status'
        )
      ]);

      if(cancelled)return;

      const nextErrors={};
      const names=['customers','bookings','technicians'];
      const setters=[setCustomers,setBookings,setTechnicians];

      results.forEach((result,i)=>{
        if(result.status==='fulfilled'){
          setters[i](result.value);
        }else{
          nextErrors[names[i]]=result.reason?.message||'Load failed';
        }
      });

      setErrors(nextErrors);
      setDataLoading(false);

      setNotice(
        Object.keys(nextErrors).length
          ?'Database Error: '+Object.values(nextErrors).join(' / ')
          :'Database Connected'
      );
    }

    loadAll();

    return ()=>{cancelled=true;};
  },[userId]);

  async function login(e){
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);

    try{
      const {error}=await supabase.auth.signInWithPassword({
        email,password
      });

      if(error)setLoginError(error.message);
      else setPassword('');

    }catch(error){
      setLoginError(error.message);
    }finally{
      setLoggingIn(false);
    }
  }

  async function sendResetLink(e){
    e.preventDefault();
    if(resetBusy)return;
    setResetBusy(true);setResetNotice('');
    try{
      const result=await requestPasswordReset(supabase.auth,email,window.location.origin,import.meta.env.VITE_CRM_RESET_ORIGIN||PRODUCTION_ORIGIN);
      if(result.unavailable)setResetNotice('Password reset या test link वर उपलब्ध नाही. मुख्य CRM link वापरा.');
      else if(result.invalid)setResetNotice('योग्य email लिहा. / Enter a valid email.');
      else setResetNotice(result.ok?'हे email नोंदणीकृत असल्यास reset code येईल. Inbox/Spam तपासून Enter Email Code दाबा.':'विनंती पूर्ण झाली नाही. थोड्या वेळाने पुन्हा प्रयत्न करा.');
    }finally{setResetBusy(false);}
  }

  async function logout(){
    const {error}=await supabase.auth.signOut();

    if(error){
      alert(error.message);
      return;
    }

    setCustomers([]);
    setBookings([]);
    setTechnicians([]);
    setDialog(null);
    setSelected(null);
    setForm({});
    setPassword('');
    setPage('Dashboard');
    setQuery('');
    setFilter('');
    setNotice('Connecting...');
  }

  function goPage(next){
    if(next!=='AMC & Warranty')setRenewal(null);
    setPage(next);
    setQuery('');
    setFilter('');
    setMobile(false);
  }

  function closeDialog(){
    if(busy)return;
    setDialog(null);
    setSelected(null);
    setForm({});
  }

  async function openForm(kind,row=null){
    if(kind==='customer'){
      try{setCustomerRules(await fetchRules(supabase));}
      catch(e){alert('Service Rules लोड झाले नाहीत. पुन्हा प्रयत्न करा. '+e.message);return;}
    }
    const base=kind==='customer'?customerForm:
      kind==='booking'?newBooking():technicianForm;

    const next={...base};

    if(row){
      Object.keys(base).forEach(key=>{
        next[key]=row[key]??base[key];
      });
    }

    setForm(next);
    setSelected(row);
    setCustomerSearch('');
    setDialog({
      kind,
      mode:row?'edit':'add'
    });
  }

  function openBillPhoto(row){
    setSelected(row);
    setDialog({kind:'booking',mode:'bill-photo'});
  }

  function openView(kind,row){
    setSelected(row);
    setDialog({kind,mode:'view'});
  }

  async function openDashboardCustomer(id,expiry){
    let row=customerById(id);
    if(!row){
      try{
        const {data,error}=await supabase.from('customers').select('*').eq('id',id).maybeSingle();
        if(error||!data)throw Error('ग्राहक सापडला नाही.');
        row=data;
      }catch(e){alert(e.message||'ग्राहकाची माहिती उपलब्ध नाही.');return;}
    }
    openView('customer',{...row,reminder_amc_expiry:expiry});
  }

  function renewSelectedAmc(){
    if(!selected?.id||!profileAmc?.contract||profileAmc.error)return;
    setRenewal({customer_id:selected.id,end_date:profileAmc.contract.end});
    closeDialog();
    goPage('AMC & Warranty');
  }

  function change(name,value){
    setForm(prev=>{
      const next={...prev,[name]:value};

      if(dialog?.kind==='customer'){

        if(
          ['customer_type','installation_date'].includes(name)
          &&next.customer_type==='New Machine'
        ){
          if(dialog.mode==='edit'&&selected?.customer_type==='New Machine'){
            next.warranty_start_date=selected.warranty_start_date||'';
            next.warranty_expiry_date=selected.warranty_expiry_date||'';
          }else{
            next.warranty_start_date=next.installation_date;
            next.warranty_expiry_date=addMonths(next.installation_date,customerRules?.warranty_months);
          }
        }

        if(name==='customer_type'
          &&value!=='New Machine'
          &&dialog.mode==='add'){
          next.warranty_start_date='';
          next.warranty_expiry_date='';
        }
      }

      return next;
    });
  }

  async function save(e){
    e.preventDefault();
    if(busy||!dialog)return;

    const payload={...form};
    const cancellationReason=payload.cancellation_reason;delete payload.cancellation_reason;
    const kind=dialog.kind;
    const editing=dialog.mode==='edit';

    if(kind==='customer'){
      payload.name=payload.name.trim();
      payload.phone=payload.phone.trim();

      if(!payload.name||!/^\d{10}$/.test(payload.phone)){
        alert('योग्य नाव आणि 10 अंकी मोबाईल नंबर टाका.');
        return;
      }

      if(!payload.customer_type){
        alert('Customer Type निवडा.');
        return;
      }

      if(payload.customer_type==='New Machine'){
        if(!payload.installation_date){
          alert('Installation Date टाका.');
          return;
        }

        if(!editing||selected?.customer_type!=='New Machine'){
          if(!customerRules){alert('Service Rules लोड झाले नाहीत.');return;}
          payload.warranty_start_date=payload.installation_date;
          payload.warranty_expiry_date=addMonths(payload.installation_date,customerRules.warranty_months);
        }
      }

      if(payload.last_service_date
        &&payload.next_service_date
        &&payload.next_service_date<payload.last_service_date){
        alert('Next Service Date ही Last Service Date च्या आधी असू शकत नाही. जुनी बाकी तारीख चालेल; मूळ कार्डाशी तारीख पडताळा.');
        return;
      }
    }

    if(kind==='technician'){
      payload.technician_name=payload.technician_name.trim();
      payload.phone_number=payload.phone_number.trim();

      if(!payload.technician_name
        ||!/^\d{10}$/.test(payload.phone_number)){
        alert('Technician चे नाव आणि योग्य मोबाईल नंबर टाका.');
        return;
      }
    }

    if(kind==='booking'){
      if(payload.service_status==='cancelled'&&selected?.service_status!=='cancelled'){
        try{payload.notes=addCancellationNote(payload.notes,cancellationReason)}
        catch(error){alert(error.message);return}
      }

      if(!payload.customer_id
        ||!payload.work_type
        ||!payload.booking_source
        ||!payload.booking_date
        ||!payload.scheduled_date){
        alert('Booking ची आवश्यक माहिती भरा.');
        return;
      }

      if(payload.scheduled_date<payload.booking_date){
        alert('Service Date ही Booking Date पूर्वीची नसावी.');
        return;
      }

      if(!statusOptions.some(([key])=>key===payload.service_status)){
        alert('योग्य Booking Status निवडा.');
        return;
      }

      if(!customers.some(c=>String(c.id)===String(payload.customer_id))){
        alert('योग्य ग्राहक निवडा.');
        return;
      }

      if(payload.technician_id&&!technicians.some(
        t=>String(t.id)===String(payload.technician_id)
      )){
        alert('योग्य Technician निवडा.');
        return;
      }

      const charge=Number(payload.service_charge);

      const paid=editing?Number(selected?.paid_amount||0):0;

      if(!Number.isFinite(charge)||charge<0||charge<paid){
        alert('Service Charge तपासा.');
        return;
      }

      payload.service_charge=charge;
      payload.paid_amount=paid;
      payload.pending_amount=Math.round((charge-paid)*100)/100;
      payload.technician_id=payload.technician_id||null;
    }

    for(const key of dateFields){
      if(!Object.prototype.hasOwnProperty.call(payload,key))continue;

      const value=payload[key];

      if(!validDate(value)
        ||(value&&key!=='warranty_expiry_date'&&value>maxDate)){
        alert('योग्य तारीख टाका: '+key);
        return;
      }

      if(!value)payload[key]=null;
    }

    const table=kind==='customer'?'customers':
      kind==='booking'?'bookings':'technicians';

    const setter=kind==='customer'?setCustomers:
      kind==='booking'?setBookings:setTechnicians;

    setBusy(true);

    try{
      let request;

      if(
  kind==='booking' &&
  payload.service_status==='completed' &&
  (!editing || !selected ||
    selected.service_status!=='completed')
){

  if(!editing || !selected){
    alert('आधी Booking सेव्ह करा.');
    setBusy(false);
    return;
  }

  if(!['pending','in_progress'].includes(
    selected.service_status
  )){
    alert('ही Booking पूर्ण करता येणार नाही.');
    setBusy(false);
    return;
  }

  const confirmed = window.confirm(
    'Emergency Completion करायचे आहे का?\n' +
    'फक्त Booking पूर्ण होईल. इतर बदल आधी सेव्ह करा.'
  );

  if(!confirmed){
    setBusy(false);
    return;
  }

  const reason = window.prompt(
    'OTP शिवाय Booking पूर्ण करण्याचे कारण लिहा:'
  );

  if(!reason || reason.trim().length<5 ||
    reason.trim().length>500){
    alert('कृपया 5 ते 500 अक्षरांत योग्य कारण लिहा.');
    setBusy(false);
    return;
  }

  const {
    data: completionStatus,
    error: completionError
  } = await supabase.rpc(
    'crm_complete_with_reason',
    {
      p_booking_id:selected.id,
      p_reason:reason.trim()
    }
  );

  if(completionError)throw completionError;

  if(completionStatus!=='completed'){
    throw new Error('Booking completion failed');
  }

  request=supabase
    .from(table)
    .select('*')
    .eq('id',selected.id);

}else if(editing&&selected){
        request=supabase
          .from(table)
          .update(payload)
          .eq('id',selected.id);
      }else{
        request=supabase
          .from(table)
          .insert([payload]);
      }

      const {data,error}=await request.select(
        kind==='technician'
          ?'id,technician_name,phone_number,address,joining_date,status'
          :'*'
      ).single();

      if(error)throw error;

      setter(prev=>editing
        ?prev.map(item=>item.id===data.id?data:item)
        :[...prev,data]
      );

      setNotice(editing
        ?'माहिती यशस्वीपणे अपडेट झाली.'
        :'माहिती यशस्वीपणे सेव्ह झाली.');

      setDialog(null);
      setSelected(null);
      setForm({});

    }catch(error){
      alert(error.message);
    }finally{
      setBusy(false);
    }
  }

  async function deleteCustomer(customer){

    if(busy)return;

    if(!window.confirm(
      `${customer.name} हा ग्राहक कायमस्वरूपी Delete करायचा आहे का?`
    ))return;

    setBusy(true);

    try{
      for(const table of [
        'bookings',
        'service_history',
        'amc_contracts'
      ]){
        const {count,error}=await supabase
          .from(table)
          .select('id',{count:'exact',head:true})
          .eq('customer_id',customer.id);

        if(error||count===null){
          throw new Error(
            'संबंधित रेकॉर्ड तपासता आले नाहीत. ग्राहक Delete केलेला नाही.'
          );
        }

        if(count>0){
          throw new Error(
            'या ग्राहकाचे संबंधित रेकॉर्ड आहेत. Delete ऐवजी Inactive करा.'
          );
        }
      }

      const {error}=await supabase
        .from('customers')
        .delete()
        .eq('id',customer.id)
        .select('id')
        .single();

      if(error)throw error;

      setCustomers(prev=>prev.filter(c=>c.id!==customer.id));
      setNotice('ग्राहक Delete झाला.');

    }catch(error){
      alert(error.message);
    }finally{
      setBusy(false);
    }
  }

  const customerById=id=>customers.find(
    c=>String(c.id)===String(id)
  );

  const technicianById=id=>technicians.find(
    t=>String(t.id)===String(id)
  );

  const customerName=id=>customerById(id)?.name||'—';

  const technicianName=id=>
    technicianById(id)?.technician_name||'Not Assigned';

  const matches=values=>values.filter(Boolean)
    .join(' ').toLowerCase()
    .includes(query.toLowerCase());

  const filteredCustomers=customers.filter(c=>
    matches([
      c.name,c.phone,c.area,c.address,
      c.ro_brand,c.model,c.customer_type
    ])&&(!filter||c.customer_type===filter)
  );

  const customerPages=usePagination(filteredCustomers,JSON.stringify([page,query,filter]));

  const filteredBookings=bookings.filter(b=>
    matches([
      customerName(b.customer_id),
      customerById(b.customer_id)?.phone,
      b.work_type,b.booking_source,
      b.service_status,
      technicianName(b.technician_id),b.notes
    ])&&(!filter||b.service_status===filter)
  ).sort((a,b)=>
    String(b.booking_date||'').localeCompare(String(a.booking_date||''))
    ||String(b.created_at||'').localeCompare(String(a.created_at||''))
  );

  const filteredTechnicians=technicians.filter(t=>
    matches([
      t.technician_name,t.phone_number,t.address,t.status
    ])&&(!filter||t.status===filter)
  );

  const recentBookings=[...bookings]
    .sort((a,b)=>
      String(b.created_at||'').localeCompare(String(a.created_at||''))
    ).slice(0,5);

  const activeCustomers=customers.filter(
    c=>!c.customer_status||c.customer_status==='Active'
  ).length;

  const todayBookings=bookings.filter(
    b=>b.booking_date===today()&&b.service_status!=='cancelled'
  ).length;

  const pendingServices=bookings.filter(
    b=>['pending','in_progress'].includes(b.service_status)
  ).length;

  const title=nav.find(n=>n[0]===page);

  const field=(name,label,props={})=>(
    <Field key={name}
      name={name}
      label={label}
      value={form[name]}
      onChange={change}
      {...props}/>
  );

  const dateField=(name,label,props={})=>field(
    name,label,{
      type:'date',
      min:minDate,
      max:maxDate,
      ...props
    }
  );

  const customerOptions=customers
    .filter(c=>{
      const chosen=String(c.id)===String(form.customer_id);

      return chosen||(
        c.customer_status!=='Inactive'
        &&[c.name,c.phone,c.area].filter(Boolean)
          .join(' ').toLowerCase()
          .includes(customerSearch.toLowerCase())
      );
    })
    .map(c=>[
      String(c.id),
      `${c.name} - ${c.phone}`
    ]);

  const technicianOptions=technicians
    .filter(t=>
      t.status!=='Inactive'
      ||String(t.id)===String(form.technician_id)
    )
    .map(t=>[
      String(t.id),
      t.technician_name
    ]);

  function bookingTable(rows){
    return(
      <div className="mwp-booking-lists">
        <style>{`
          .mwp-bookings-mobile{display:none}
          @media(max-width:700px){
            .mwp-bookings-desktop{display:none}
            .mwp-bookings-mobile{display:grid;gap:12px}
            .mwp-booking-card{border:1px solid #e1e8ef;border-radius:12px;padding:14px;background:#fff;min-width:0}
            .mwp-booking-card-header{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
            .mwp-booking-card-customer{min-width:0;overflow-wrap:anywhere}
            .mwp-booking-card-id{font-size:12px;color:#64748b;display:block;margin-bottom:4px}
            .mwp-booking-card-name{display:block;font-size:16px;line-height:1.35}
            .mwp-booking-card-phone{display:block;color:#475569;font-size:13px;margin-top:4px}
            .mwp-booking-card-work{font-weight:600;font-size:14px;margin-top:12px;overflow-wrap:anywhere}
            .mwp-booking-card-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}
            .mwp-booking-card-grid dt{font-size:11px;color:#64748b;margin-bottom:4px}
            .mwp-booking-card-grid dd{margin:0;font-weight:600;font-size:13px;overflow-wrap:anywhere}
            .mwp-booking-card-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;border-top:1px solid #e7edf3;padding-top:12px}
            .mwp-booking-card-actions button{min-height:44px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:#1b2c40;font:inherit;font-size:13px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer}
            .mwp-booking-card-actions button:disabled{opacity:.5;cursor:default}
          }
        `}</style>
        <div className="tableWrap mwp-bookings-desktop"
          style={{overflowX:'auto'}}>

        <table style={{minWidth:1080,color:'#111827'}}>
          <thead>
            <tr>
              <th>ID</th>
              <th>Customer</th>
              <th>Work Type</th>
              <th>Source</th>
              <th>Booking Date</th>
              <th>Service Date</th>
              <th>Technician</th>
              <th>Status</th>
              <th>Charge</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {rows.map(b=>(
              <tr key={b.id}>
                <td>#{b.id}</td>
                <td>
                  <b>{customerName(b.customer_id)}</b>
                  <div style={{fontSize:12}}>
                    {customerById(b.customer_id)?.phone}
                  </div>
                </td>
                <td>{b.work_type||'—'}</td>
                <td>{b.booking_source||'—'}</td>
                <td>{formatDate(b.booking_date)}</td>
                <td>{formatDate(b.scheduled_date)}</td>
                <td>{technicianName(b.technician_id)}</td>
                <td><Status value={b.service_status}/></td>
                <td>{money(b.service_charge)}</td>
                <td>
                  <Actions
                    disabled={busy}
                    onView={()=>openView('booking',b)}
                    onEdit={()=>openForm('booking',b)}
                  />
                  <button type="button" className="primary" style={{marginTop:8,whiteSpace:'nowrap'}} disabled={busy} onClick={()=>openBillPhoto(b)}>Bill Photo / बिल प्रत</button>
                  <div style={{marginTop:8}}><BookingConfirmation booking={b} customer={customerById(b.customer_id)} technician={technicianById(b.technician_id)} disabled={busy}/></div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>

        <div className="mwp-bookings-mobile" aria-label="Service bookings">
          {rows.map(b=>(
            <article className="mwp-booking-card" key={b.id}>
              <div className="mwp-booking-card-header">
                <div className="mwp-booking-card-customer">
                  <span className="mwp-booking-card-id">Booking #{b.id}</span>
                  <strong className="mwp-booking-card-name">{customerName(b.customer_id)}</strong>
                  <span className="mwp-booking-card-phone">{customerById(b.customer_id)?.phone||'—'}</span>
                </div>
                <Status value={b.service_status}/>
              </div>
              <div className="mwp-booking-card-work">{b.work_type||'—'}</div>
              <dl className="mwp-booking-card-grid">
                <div><dt>Service Date</dt><dd>{formatDate(b.scheduled_date)}</dd></div>
                <div><dt>Technician</dt><dd>{technicianName(b.technician_id)}</dd></div>
                <div><dt>Booking Date</dt><dd>{formatDate(b.booking_date)}</dd></div>
                <div><dt>Source</dt><dd>{b.booking_source||'—'}</dd></div>
                <div><dt>Service Charge</dt><dd>{money(b.service_charge)}</dd></div>
              </dl>
              <div className="mwp-booking-card-actions">
                <button type="button" disabled={busy} onClick={()=>openView('booking',b)}>
                  <Eye size={17}/> View
                </button>
                <button type="button" disabled={busy} onClick={()=>openForm('booking',b)}>
                  <Pencil size={17}/> Edit
                </button>
                <button type="button" style={{gridColumn:'1/-1',background:'#117b96',color:'#fff',borderColor:'#117b96'}} disabled={busy} onClick={()=>openBillPhoto(b)}><FileText size={17}/> Bill Photo / बिल प्रत</button>
                <div style={{gridColumn:'1/-1'}}><BookingConfirmation booking={b} customer={customerById(b.customer_id)} technician={technicianById(b.technician_id)} disabled={busy}/></div>
              </div>
            </article>
          ))}
        </div>
        {!rows.length&&
          <div className="empty">अजून बुकिंग नाही.</div>
        }
      </div>
    );
  }

  function detailItems(){
    const r=selected||{};

    if(dialog.kind==='customer'){
      return [
        ['ग्राहकाचे नाव',r.name],
        ['मोबाईल नंबर',r.phone],
        ['परिसर',r.area],
        ['पूर्ण पत्ता',r.address],
        ['RO Brand',r.ro_brand],
        ['RO Model',r.model],
        ['Customer Type',r.customer_type],
        ...(r.customer_type==='AMC'?[]:[
          ['Installation Date',formatDate(r.installation_date)],
          ...(r.customer_type==='New Machine'||r.warranty_start_date||r.warranty_expiry_date?[
            ['Warranty Start',formatDate(r.warranty_start_date)],
            ['Warranty Expiry',formatDate(r.warranty_expiry_date)]
          ]:[])
        ]),
        ...(r.customer_type==='AMC'||r.reminder_amc_expiry||profileAmc?.contract?[
          ['AMC Start Date / AMC सुरू',profileAmc?.error?'लोड झाले नाही':profileAmc?formatDate(profileAmc.contract?.start):'Loading…'],
          ['AMC Expiry Date / AMC समाप्ती',profileAmc?.error?'लोड झाले नाही':profileAmc?formatDate(profileAmc.contract?.end):'Loading…'],
          ...(profileAmc?.contract?[
            ['AMC Contract Amount',profileAmc.contract.amount!==null&&profileAmc.contract.amount!==undefined&&profileAmc.contract.amount!==''?money(profileAmc.contract.amount):'—'],
            ['AMC Work Date',formatDate(profileAmc.contract.workDate)],['AMC Work Done',profileAmc.contract.work],['AMC Parts Changed',profileAmc.contract.parts],
            ...Array.from({length:profileAmc.contract.source==='CRM'?Math.min(profileAmc.contract.included,60):Math.max(2,profileAmc.contract.used)},(_,i)=>[i===0?'1st Free Service':i===1?'2nd Free Service':('Free Service '+(i+1)),profileAmc.contract.freeDates[i]?'Completed · '+formatDate(profileAmc.contract.freeDates[i]):(i===profileAmc.contract.used&&r.next_service_date&&r.next_service_date<=profileAmc.contract.end&&r.next_service_date>=profileAmc.contract.start?'Due · '+formatDate(r.next_service_date):'Pending')])
          ]:[]),
          ...(profileAmc?.contract?.source==='CRM'?[['AMC Free Services Completed',profileAmc.contract.used],['AMC Free Services Remaining',Math.max(0,profileAmc.contract.included-profileAmc.contract.used)]]:profileAmc?.contract?[['Recorded Free Services / झालेल्या फ्री सेवा',profileAmc.contract.used]]:[])
        ]:[]),
        ['Last Service',formatDate(r.last_service_date)],
        ['Next Service',profileAmc?.contract?.source==='CRM'&&profileAmc.contract.used>=profileAmc.contract.included&&!(profileAmc.contracts||[]).some(c=>c.source==='CRM'&&c.start>profileAmc.contract.end)?'All free services complete / दोन्ही सेवा पूर्ण':formatDate(r.next_service_date)],
        ['Status',r.customer_status],
        ['Notes',r.notes]
      ].map(([a,b])=>[a,b||'—']);
    }

    if(dialog.kind==='technician'){
      return [
        ['Technician Name',r.technician_name],
        ['Phone',r.phone_number],
        ['Address',r.address],
        ['Joining Date',formatDate(r.joining_date)],
        ['Status',r.status]
      ].map(([a,b])=>[a,b||'—']);
    }

    const c=customerById(r.customer_id);

    return [
      ['Booking ID',r.id],
      ['Customer',c?.name],
      ['Phone',c?.phone],
      ['Area',c?.area],
      ['Address',c?.address],
      ['Work Type',r.work_type],
      ['Booking Source',r.booking_source],
      ['Booking Date',formatDate(r.booking_date)],
      ['Service Date',formatDate(r.scheduled_date)],
      ['Technician',technicianName(r.technician_id)],
      ['Status',statusName(r.service_status)],
      ['Service Charge',money(r.service_charge)],
      ['Paid Amount',money(r.paid_amount)],
      ['Pending Amount',money(r.pending_amount)],
      ['Notes',r.notes]
    ].map(([a,b])=>[a,b??'—']);
  }
const crmAccess = useCRMRole(supabase, session);

  if (session && crmAccess.loading) {
    return <div>Checking permissions...</div>;
  }
if (session && !crmAccess.error &&
      crmAccess.role === 'technician') {
    return (
      <TechnicianPanel
        key={session.user.id}
        supabase={supabase}
        onLogout={logout}
        onRefreshApp={refreshWholeApp}
      />
    );
  }
  if (session && (crmAccess.error ||
      !['owner','manager','staff'].includes(crmAccess.role))) {
    return (
      <div style={{padding:24}}>
        <h3>Access denied / प्रवेश नाही</h3>
        <button onClick={logout}>Logout</button>
        <button onClick={()=>window.location.reload()}>Retry</button>
      </div>
    );
  }

  if (session && crmAccess.role === 'staff') {
    return <StaffPanel key={session.user.id} supabase={supabase} onLogout={logout} onRefreshApp={refreshWholeApp}/>;
  }
  if(loading)return <div>Loading...</div>;

  if(!session)return(
    <div className="modalBg">
      <form className="modal" onSubmit={forgot?sendResetLink:login}>
        <div className="mwp-login-brand"><h2>Modern Water Purifier</h2></div>
        <p>{forgot?'Forgot Password / पासवर्ड विसरलात?':'Admin Login / लॉगिन'}</p>
        <label>Email
          <input type="email" autoComplete="email" value={email} required onChange={e=>setEmail(e.target.value)}/>
        </label>
        {!forgot&&<label>Password
          <input type="password" autoComplete="current-password" value={password} required onChange={e=>setPassword(e.target.value)}/>
        </label>}
        {forgot?resetNotice&&<p role="status">{resetNotice}</p>:loginError&&<p role="alert">{loginError}</p>}
        <button className="primary" type="submit" disabled={loggingIn||resetBusy}>
          {forgot?(resetBusy?'Sending...':'Send Reset Code'):(loggingIn?'Logging in...':'Login')}
        </button>
        {forgot&&resetRedirect(window.location.origin,import.meta.env.VITE_CRM_RESET_ORIGIN||PRODUCTION_ORIGIN)&&<button type="button" disabled={resetBusy} onClick={()=>window.location.assign('/?reset=password')}>Enter Email Code / ईमेल कोड टाका</button>}
        <button type="button" disabled={loggingIn||resetBusy} onClick={()=>{setForgot(!forgot);setPassword('');setLoginError('');setResetNotice('');}}>
          {forgot?'Back to Login / लॉगिन':'Forgot Password? / पासवर्ड विसरलात?'}
        </button>
      </form>
    </div>
  );

  return(
    <div className="app">

      <aside className={'sidebar '+(mobile?'open':'')}>

        <div className="brand">
          
          <div>
            <b>Modern</b>
            <span>Water Purifier</span>
          </div>
          <button className="closeNav"
            onClick={()=>setMobile(false)}>
            <X/>
          </button>
        </div>

        <div className="sideLabel">MAIN MENU</div>

        {nav.filter(([en])=>!['Settings','Billing','Stock','Wholesale'].includes(en)||crmAccess.role==='owner').map(([en,mr,I])=>(
          <button key={en}
            className={'navItem '+(page===en?'active':'')}
            onClick={()=>goPage(en)}>
            <I size={18}/>
            <span>{mr}</span>
            <small>{en}</small>
          </button>
        ))}

        <button className="navItem" type="button" disabled={busy} onClick={refreshWholeApp}>
          <RefreshCw size={18}/><span>ॲप अपडेट करा</span><small>App Refresh</small>
        </button>
        <button className="navItem"
          onClick={logout} disabled={busy}>
          <LogOut size={18}/>
          <span>लॉगआउट</span>
          <small>Logout</small>
        </button>

        <div className="sideFoot">
          Modern Water Purifier <span>v3.7</span>
        </div>
      </aside>

      {mobile&&<div className="scrim"
        onClick={()=>setMobile(false)}/>}

      <main className="main">

        <header className="topbar">
          <button className="menuBtn"
            onClick={()=>setMobile(true)}>
            <Menu/>
          </button>
          <div className="mwp-heading-brand"><div><strong>Modern Water Purifier</strong><small>{title?.[1]}</small></div></div>
          <button type="button" aria-label="App Refresh / ॲप अपडेट करा" title="पूर्ण ॲप Refresh करा" disabled={busy} onClick={refreshWholeApp} style={{display:'flex',alignItems:'center',justifyContent:'center',gap:5,minHeight:44,minWidth:44,padding:'8px 10px',flexShrink:0,border:'1px solid #bfd5e1',borderRadius:9,background:'#e8f5fa',color:'#075985',fontWeight:700,cursor:'pointer'}}><RefreshCw size={17}/> Refresh</button>
          <div className="avatar mwp-role-pill">{crmAccess.role==='owner'?'OWNER':'MANAGER'}</div>
        </header>

        <div className={'content'+(page==='Dashboard'?' mwp-dashboard':'')}>

          <div className="welcome">
            <div>
              <div className="eyebrow">
                BUSINESS MANAGEMENT SYSTEM
              </div>
              <h1>{title?.[1]}</h1>
              <p>तुमच्या RO Service Business चा संपूर्ण आढावा.</p>
            </div>

            {!['Settings','Billing','Stock'].includes(page)&&<button className="primary"
              disabled={dataLoading||busy}
              onClick={()=>openForm(
                page==='Bookings'?'booking':
                page==='Technicians'?'technician':'customer'
              )}>
              <Plus size={17}/>
              {page==='Bookings'?'New Booking':
                page==='Technicians'?'Add Technician':
                'नवीन ग्राहक / New Customer'}
            </button>}
          </div>

          <div className={'notice'+(notice==='Database Connected'?' mwp-db-connected':'')}>ⓘ {notice}</div>

          {page==='Dashboard'&&<>

            <div className="mwp-overview-heading"><h2>Business Overview</h2><span>{new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date())}</span></div>
            <div className="stats">
              {[
                [
                  'एकूण ग्राहक','Total Customers',
                  errors.customers||dataLoading?'—':customers.length,
                  Users
                ],
                [
                  'आजची बुकिंग','Today’s Bookings',
                  errors.bookings||dataLoading?'—':todayBookings,
                  CalendarDays
                ],
                [
                  'बाकी सेवा','Pending Services',
                  errors.bookings||dataLoading?'—':pendingServices,
                  Clock3
                ],
                [
                  'सक्रिय ग्राहक','Active Customers',
                  errors.customers||dataLoading?'—':activeCustomers,
                  CheckCircle2
                ]
              ].map(([a,b,c,I])=>(
                <div className="stat" key={b}>
                  <div className="statIcon"><I/></div>
                  <div>
                    <span>{a}</span>
                    <small>{b}</small>
                    <strong>{c}</strong>
                  </div>
                  
                </div>
              ))}
            </div>

            <section className="panel">
              <h2>Quick Actions <small>दैनंदिन कामे</small></h2>

              <div className="quick">
                <button onClick={()=>openForm('customer')}>
                  ＋ ग्राहक जोडा<br/>
                  <small>Add Customer</small>
                </button>

                <button onClick={()=>{
                  goPage('Bookings');
                  openForm('booking');
                }}>
                  ＋ सेवा बुकिंग<br/>
                  <small>New Booking</small>
                </button>

                <button onClick={()=>goPage('AMC & Warranty')}>
                  ◇ AMC तपासा<br/>
                  <small>Check AMC</small>
                </button>

                <button onClick={()=>goPage('Payments')}>
                  ₹ पेमेंट<br/>
                  <small>Payments</small>
                </button>
              </div>
            </section>

            <section className="panel"
              style={{marginTop:16}}>
              <h2>अलीकडील बुकिंग
                <small> Recent Bookings</small>
              </h2>

              {errors.bookings?
                <p>{errors.bookings}</p>:
                bookingTable(recentBookings)}
            </section>
          </>}

          {page==='Customers'&&
            <section className="panel">

              <div className="panelHead">
                <h2>ग्राहक यादी
                  <small> Customer List</small>
                </h2>

                <button className="primary"
                  onClick={()=>openForm('customer')}>
                  ＋ Add Customer
                </button>
              </div>

              <ServiceCardImport supabase={supabase} role={crmAccess.role} customers={customers} onImported={async()=>setCustomers(await loadRows('customers'))}/>
              <div className="search">
                <Search size={17}/>
                <input
                  placeholder="नाव / मोबाईल / परिसर शोधा..."
                  value={query}
                  onChange={e=>setQuery(e.target.value)}/>
              </div>

              <select
                style={{
                  ...fieldStyle,maxWidth:240,marginBottom:14
                }}
                value={filter}
                onChange={e=>setFilter(e.target.value)}>
                <option value="">All Customers</option>
                <option value="New Machine">New Machine</option>
                <option value="AMC">AMC</option>
                <option value="One-time Work">One-time Work</option>
              </select>

              <style>{`
                .mwp-customers-mobile{display:none}
                @media(max-width:700px){
                  .mwp-customers-desktop{display:none}
                  .mwp-customers-mobile{display:grid;gap:12px}
                  .mwp-customer-card{border:1px solid #e1e8ef;border-radius:12px;padding:14px;background:#fff;min-width:0}
                  .mwp-customer-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
                  .mwp-customer-name{font-size:16px;line-height:1.35;overflow-wrap:anywhere;min-width:0}
                  .mwp-customer-contact{font-size:13px;color:#475569;margin-top:6px;overflow-wrap:anywhere}
                  .mwp-customer-model{font-size:14px;font-weight:600;margin-top:12px;overflow-wrap:anywhere}
                  .mwp-customer-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}
                  .mwp-customer-grid dt{font-size:11px;color:#64748b;margin-bottom:4px}
                  .mwp-customer-grid dd{margin:0;font-size:13px;font-weight:600;overflow-wrap:anywhere}
                  .mwp-customer-actions{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 44px;gap:8px;padding-top:12px;border-top:1px solid #e7edf3}
                  .mwp-customer-actions button{min-height:44px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:#1b2c40;font:inherit;font-size:13px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:5px;cursor:pointer}
                  .mwp-customer-actions button:last-child{color:#b91c1c}
                  .mwp-customer-actions button:disabled{opacity:.5;cursor:default}
                }
              `}</style>
              <div className="tableWrap mwp-customers-desktop"
                style={{overflowX:'auto'}}>
                <table style={{
                  minWidth:1050,color:'#111827'
                }}>
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Phone</th>
                      <th>Area</th>
                      <th>Brand / Model</th>
                      <th>Type</th>
                      <th>Installation</th>
                      <th>Warranty Expiry</th>
                      <th>Next Service</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {customerPages.visible.map(c=>(
                      <tr key={c.id}>
                        <td><b>{c.name}</b></td>
                        <td>{c.phone}</td>
                        <td>{c.area||'—'}</td>
                        <td>
                          {[c.ro_brand,c.model].filter(Boolean).join(' / ')||'—'}
                        </td>
                        <td>{c.customer_type||'—'}</td>
                        <td>{formatDate(c.installation_date)}</td>
                        <td>{formatDate(c.warranty_expiry_date)}</td>
                        <td>{formatDate(c.next_service_date)}</td>
                        <td><Status value={c.customer_status}/></td>
                        <td>
                          <Actions
                            disabled={busy}
                            onView={()=>openView('customer',c)}
                            onEdit={()=>openForm('customer',c)}
                            onDelete={()=>deleteCustomer(c)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mwp-customers-mobile" aria-label="Customer list">
                {customerPages.visible.map(c=>(
                  <article className="mwp-customer-card" key={c.id}>
                    <div className="mwp-customer-heading">
                      <strong className="mwp-customer-name">{c.name}</strong>
                      <Status value={c.customer_status}/>
                    </div>
                    <div className="mwp-customer-contact">{c.phone||'—'}</div>
                    <div className="mwp-customer-contact">{c.area||'—'}</div>
                    <div className="mwp-customer-model">
                      {[c.ro_brand,c.model].filter(Boolean).join(' / ')||'—'}
                    </div>
                    <dl className="mwp-customer-grid">
                      <div><dt>Customer Type</dt><dd>{c.customer_type||'—'}</dd></div>
                      <div><dt>Installation</dt><dd>{formatDate(c.installation_date)}</dd></div>
                      <div><dt>Next Service</dt><dd>{formatDate(c.next_service_date)}</dd></div>
                      <div><dt>Warranty Expiry</dt><dd>{formatDate(c.warranty_expiry_date)}</dd></div>
                    </dl>
                    <div className="mwp-customer-actions">
                      <button type="button" disabled={busy} onClick={()=>openView('customer',c)}>
                        <Eye size={17}/> View
                      </button>
                      <button type="button" disabled={busy} onClick={()=>openForm('customer',c)}>
                        <Pencil size={17}/> Edit
                      </button>
                      <button type="button" title="Delete" aria-label="Delete customer" disabled={busy}
                        onClick={()=>deleteCustomer(c)}>
                        <Trash2 size={17}/>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
              <Pagination data={customerPages}/>
              {!filteredCustomers.length&&
                <div className="empty">
                  कोणतेही ग्राहक सापडले नाहीत.
                </div>
              }
            </section>
          }

          {page==='Bookings'&&
            <section className="panel">

              <div className="panelHead">
                <h2>Service Bookings</h2>
                <button className="primary"
                  onClick={()=>openForm('booking')}>
                  ＋ New Booking
                </button>
              </div>

              <div className="search">
                <Search size={17}/>
                <input
                  placeholder="Customer / Technician / Booking शोधा..."
                  value={query}
                  onChange={e=>setQuery(e.target.value)}/>
              </div>

              <select style={{
                ...fieldStyle,maxWidth:240,marginBottom:14
              }}
                value={filter}
                onChange={e=>setFilter(e.target.value)}>

                <option value="">All Bookings</option>

                {statusOptions.map(([key,label])=>(
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>

              {bookingTable(filteredBookings)}
            </section>
          }

          {page==='Technicians'&&
            <section className="panel">

              <div className="panelHead">
                <h2>Technician Management</h2>

                <button className="primary"
                  onClick={()=>openForm('technician')}>
                  ＋ Add Technician
                </button>
              </div>

              <div className="search">
                <Search size={17}/>
                <input
                  placeholder="Technician नाव / मोबाईल शोधा..."
                  value={query}
                  onChange={e=>setQuery(e.target.value)}/>
              </div>

              <select style={{
                ...fieldStyle,maxWidth:240,marginBottom:14
              }}
                value={filter}
                onChange={e=>setFilter(e.target.value)}>
                <option value="">All Technicians</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>

              <style>{`
  .mwp-technicians-mobile{display:none}
  @media(max-width:700px){
    .mwp-technicians-desktop{display:none}
    .mwp-technicians-mobile{display:grid;gap:12px}
    .mwp-technicians-card{border:1px solid #e1e8ef;border-radius:12px;padding:14px;background:#fff;min-width:0;overflow-wrap:anywhere}
    .mwp-technicians-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
    .mwp-technicians-name{display:block;font-size:16px;line-height:1.35}
    .mwp-technicians-sub{display:block;font-size:13px;color:#64748b;margin-bottom:5px}
    .mwp-technicians-phone{display:block;font-size:13px;color:#475569;margin-top:6px}
    .mwp-technicians-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}
    .mwp-technicians-grid dt{font-size:11px;color:#64748b;margin-bottom:4px}
    .mwp-technicians-grid dd{margin:0;font-size:13px;font-weight:600;overflow-wrap:anywhere}
    .mwp-technicians-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding-top:12px;border-top:1px solid #e7edf3}
    .mwp-technicians-actions button{min-height:44px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:#1b2c40;font:inherit;font-size:13px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer}
    .mwp-technicians-actions button:disabled{opacity:.5;cursor:default}
  }
`}</style>
              <div className="tableWrap mwp-technicians-desktop"
                style={{overflowX:'auto'}}>

                <table style={{color:'#111827'}}>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Phone</th>
                      <th>Joining Date</th>
                      <th>Status</th>
                      <th>Assigned Jobs</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredTechnicians.map(t=>(
                      <tr key={t.id}>
                        <td><b>{t.technician_name}</b></td>
                        <td>{t.phone_number}</td>
                        <td>{formatDate(t.joining_date)}</td>
                        <td><Status value={t.status}/></td>
                        <td>
                          {errors.bookings?'—':bookings.filter(b=>
                            String(b.technician_id)===String(t.id)
                            &&['pending','in_progress'].includes(b.service_status)
                          ).length}
                        </td>
                        <td>
                          <Actions
                            disabled={busy}
                            onView={()=>openView('technician',t)}
                            onEdit={()=>openForm('technician',t)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {!filteredTechnicians.length&&
                  <div className="empty">
                    अजून Technician नोंदवलेले नाहीत.
                  </div>
                }
              </div>
              <div className="mwp-technicians-mobile">
                {filteredTechnicians.map(t=>(
                  <article key={t.id} className="mwp-technicians-card">
                    <div className="mwp-technicians-heading">
                      <b className="mwp-technicians-name">{t.technician_name}</b>
                      <Status value={t.status}/>
                    </div>
                    <span className="mwp-technicians-phone">{t.phone_number||'—'}</span>
                    <dl className="mwp-technicians-grid">
                      <div><dt>Joining Date</dt><dd>{formatDate(t.joining_date)}</dd></div>
                      <div><dt>Assigned Jobs</dt><dd>{errors.bookings?'—':bookings.filter(b=>
                        String(b.technician_id)===String(t.id)
                        &&['pending','in_progress'].includes(b.service_status)
                      ).length}</dd></div>
                    </dl>
                    <div className="mwp-technicians-actions">
                      <button type="button" disabled={busy} onClick={()=>openView('technician',t)}><Eye size={16}/> View</button>
                      <button type="button" disabled={busy} onClick={()=>openForm('technician',t)}><Pencil size={16}/> Edit</button>
                    </div>
                  </article>
                ))}
                {!filteredTechnicians.length&&<div className="empty">अजून Technician नोंदवलेले नाहीत.</div>}
              </div>
            </section>
          }
{page==='Dashboard'&&<DashboardPanel supabase={supabase} onOpenCustomer={openDashboardCustomer}/>}
          {page==='Dashboard' &&
  ['owner','manager'].includes(crmAccess.role) &&
  <CompletionAudit supabase={supabase}/>
}
          {page==='Service History'&&<ServiceHistoryPanel customers={customers}/>}
{page==='AMC & Warranty'&&<AMCPanel supabase={supabase} renewal={renewal} onRenewalHandled={()=>setRenewal(null)} onChanged={async()=>setCustomers(await loadRows('customers'))}/>}
{page==='Payments'&&<PaymentsPanel supabase={supabase} allowBilling={crmAccess.role==='owner'}/>}
{page==='Billing'&&crmAccess.role==='owner'&&<BillingPanel supabase={supabase} customers={customers} bookings={bookings}/>}
{page==='Wholesale'&&crmAccess.role==='owner'&&<TradePanel supabase={supabase} owner/>}
{page==='Stock'&&crmAccess.role==='owner'&&<StockPanel supabase={supabase} technicians={technicians}/>}
{page==='Stock'&&crmAccess.role!=='owner'&&<section className="panel"><p>Access denied.</p></section>}
{page==='Billing'&&crmAccess.role!=='owner'&&<section className="panel"><p>प्रवेश नाही / Access denied.</p></section>}
{page==='Settings'&&crmAccess.role==='owner'&&<AdminSettingsPanel key={session.user.id} supabase={supabase} session={session} technicians={technicians} onImported={async()=>setCustomers(await loadRows('customers'))}/>}
{page==='Settings'&&crmAccess.role!=='owner'&&<section className="panel"><p>प्रवेश नाही / Access denied.</p><button type="button" onClick={()=>goPage('Dashboard')}>Dashboard</button></section>}

          <footer>
            © 2026 Modern Water Purifier
            <span>धायरी, पुणे · All RO Brands Service</span>
          </footer>

        </div>
      </main>

      {dialog?.mode==='bill-photo'&&selected&&
        <Modal title="Bill Photo / बिल प्रत" onClose={closeDialog}>
          <p><strong>{customerName(selected.customer_id)}</strong> · Booking #{selected.id}</p>
          <BillPhotoPanel key={selected.id} supabase={supabase} bookingId={selected.id} canUpload={selected.service_status!=='cancelled'}/>
          <div className="actions"><button type="button" onClick={closeDialog}>Close</button></div>
        </Modal>
      }
      {dialog?.mode==='view'&&selected&&
        <Modal
          title={
            dialog.kind==='customer'?'Customer Details':
            dialog.kind==='booking'?'Booking Details':
            'Technician Details'
          }
          onClose={closeDialog}>

          {dialog.kind==='customer'&&<CustomerCall phone={selected.phone}/>}
          <Details items={detailItems()}/>
          {dialog.kind==='customer'&&profileAmc&&!profileAmc.error&&<>
            {profileAmc.contract&&!(profileAmc.contracts||[]).some(c=>c.source==='CRM'&&c.start>profileAmc.contract.end)&&<button type="button" className="primary" onClick={renewSelectedAmc} style={{margin:'12px 0',minHeight:44}}>Renew AMC / AMC नूतनीकरण</button>}
            <details key={selected.id} style={{margin:'12px 0'}}><summary style={{fontWeight:700,color:'#075985',padding:'8px 0',cursor:'pointer'}}>History / जुना AMC आणि सेवा इतिहास</summary><h3>AMC Contract History / जुने व नवीन AMC</h3>
            {(profileAmc.contracts||[]).map((c,i)=><div key={i} style={{border:'1px solid #cbd5e1',borderRadius:8,padding:10,margin:'8px 0'}}><b>{formatDate(c.start)} ते {formatDate(c.end)}</b>{c.workDate&&<p>AMC Work: {formatDate(c.workDate)} · {c.work||'—'} · {c.parts||'—'}</p>}<p>{c.source==='CRM'?'CRM AMC':'Old Card / जुना करार'} · {c.source==='CRM'?'Free services: '+c.used+' / '+c.included+' · Remaining: '+Math.max(0,c.included-c.used):'Recorded free services: '+c.used}</p></div>)}
            <h3>Service History / सेवा इतिहास</h3>
            {(profileAmc.history||[]).map(h=><div key={h.id} style={{borderBottom:'1px solid #e2e8f0',padding:'10px 0'}}><b>{formatDate(h.service_date)} · {h.service_type}</b><div>{h.work_done||''}</div><div>{h.parts_replaced||''}</div></div>)}
            {!profileAmc.history?.length&&<p>सेवा इतिहास नाही.</p>}</details>
          </>}
          {dialog.kind==='customer'&&crmAccess.role==='owner'&&<MachineAssemblyHistory supabase={supabase} customerId={selected.id}/>}
          {dialog.kind==='booking'&&<BillPhotoPanel key={selected.id} supabase={supabase} bookingId={selected.id} canUpload={selected.service_status!=='cancelled'}/>}

          <div className="actions">
            <button onClick={closeDialog}>
              Close
            </button>

            <button className="primary"
              onClick={()=>openForm(dialog.kind,selected)}>
              <Pencil size={16}/> Edit
            </button>
          </div>
        </Modal>
      }

      {dialog&&['add','edit'].includes(dialog.mode)&&
        <Modal
          title={
            (dialog.mode==='edit'?'Edit ':'New ')+
            (dialog.kind==='customer'?'Customer':
              dialog.kind==='booking'?'Booking':'Technician')
          }
          onClose={closeDialog}
          onSubmit={save}
          busy={busy}>

          {dialog.kind==='customer'&&<>

            {field('name','ग्राहकाचे नाव / Customer Name',{
              required:true
            })}

            {field('phone','मोबाईल नंबर / Phone',{
              type:'tel',required:true
            })}

            {field('area','परिसर / Area')}

            {field('address','पूर्ण पत्ता / Address',{
              type:'textarea'
            })}

            {field('ro_brand','RO Brand')}
            {field('model','RO Model')}

            {field('customer_type','Customer Type',{
              required:true,
              options:['New Machine','AMC','One-time Work']
            })}

            {dateField('installation_date','Installation Date',{
              required:form.customer_type==='New Machine'
            })}

            {(form.customer_type==='New Machine'
              ||form.warranty_start_date
              ||form.warranty_expiry_date)&&<>

              {dateField('warranty_start_date','Warranty Start',{
                readOnly:true
              })}

              {dateField('warranty_expiry_date','Warranty Expiry',{
                readOnly:true,max:'2100-12-31'
              })}
            </>}

            {dateField('last_service_date','Last Service Date / शेवटची झालेली सर्व्हिस')}
            <p style={{fontSize:13,color:'#526579',margin:'0 0 6px'}}>प्रत्यक्ष शेवटची सर्व्हिस झाल्याची तारीख टाका. माहित नसेल तर रिकामी ठेवा. आजची तारीख आपोआप टाकू नका.</p>
            {form.last_service_date&&<button type="button" onClick={()=>change('last_service_date','')} disabled={busy}>Clear Last Service / तारीख काढा</button>}
            {dateField('next_service_date','Next Service Date / पुढील बाकी सर्व्हिस',{
              min:form.last_service_date||minDate
            })}
            <p style={{fontSize:13,color:'#526579',margin:'0 0 6px'}}>जुनी बाकी तारीखही चालेल; शेवटच्या झालेल्या सर्व्हिसपूर्वीची तारीख चालणार नाही. पुढील तारीख माहित नसेल तर रिकामी ठेवा.</p>
            {form.next_service_date&&<button type="button" onClick={()=>change('next_service_date','')} disabled={busy}>Clear Next Service / तारीख काढा</button>}
            {form.last_service_date&&form.next_service_date&&form.next_service_date<form.last_service_date&&<p role="alert" style={{color:'#b91c1c',fontWeight:650,margin:'4px 0'}}>Next Service ({formatDate(form.next_service_date)}) ही Last Service ({formatDate(form.last_service_date)}) च्या आधी आहे. मूळ कार्ड पाहून योग्य तारीख बदला.</p>}

            {field('customer_status','Customer Status',{
              required:true,
              options:['Active','Inactive']
            })}

            {field('notes','Notes',{
              type:'textarea'
            })}
          </>}

          {dialog.kind==='booking'&&<>

            <label>ग्राहक शोधा / Search Customer
              <input style={fieldStyle}
                value={customerSearch}
                placeholder="Name / Phone"
                onChange={e=>setCustomerSearch(e.target.value)}/>
            </label>

            {field('customer_id','ग्राहक / Select Customer',{
              required:true,
              options:customerOptions
            })}

            {dialog.mode==='add'&&!form.customer_id&&<QuickBookingCustomer supabase={supabase} customers={customers} busy={busy} onBusy={setBusy} onChoose={c=>{
              setCustomers(prev=>prev.some(x=>String(x.id)===String(c.id))?prev:[...prev,c]);
              setCustomerSearch('');
              change('customer_id',String(c.id));
            }}/>}

            {form.customer_id&&
              <div style={{
                background:'#f1f5f9',
                color:'#111827',
                padding:12,
                borderRadius:8
              }}>
                <b>{customerName(form.customer_id)}</b>
                <div>{customerById(form.customer_id)?.phone}</div>
                <div>{customerById(form.customer_id)?.area}</div>
                <div>{customerById(form.customer_id)?.address}</div>
              </div>
            }

            {field('booking_source','Booking Source',{
              required:true,
              options:['Phone','WhatsApp','Walk-in','Other']
            })}

            {field('work_type','कामाचा प्रकार / Work Type',{
              required:true,
              options:workOptions
            })}

            {dateField('booking_date','Booking Date',{
              required:true
            })}

            {dateField('scheduled_date','Service Date',{
              required:true,
              min:form.booking_date||minDate
            })}

            {field('technician_id','Assign Technician',{
              options:technicianOptions
            })}

            {field('service_status','Booking Status',{
              required:true,
              options:statusOptions
            })}

            {field('service_charge','Service Charge (₹)',{
              type:'number',
              min:0,
              step:'0.01',
              required:true
            })}

            {form.service_status==='cancelled'&&selected?.service_status!=='cancelled'&&field('cancellation_reason','Cancellation reason / रद्द करण्याचे कारण',{type:'textarea',required:true})}
            {field('notes','कामाची माहिती / Notes',{
              type:'textarea'
            })}
            {selected&&dialog.mode==='edit'&&<BillPhotoPanel key={selected.id} supabase={supabase} bookingId={selected.id} canUpload={selected.service_status!=='cancelled'}/>}
          </>}

          {dialog.kind==='technician'&&<>

            {field('technician_name','Technician Name',{
              required:true
            })}

            {field('phone_number','Phone Number',{
              type:'tel',
              required:true
            })}

            {field('address','Address',{
              type:'textarea'
            })}

            {dateField('joining_date','Joining Date')}

            {field('status','Technician Status',{
              required:true,
              options:['Active','Inactive']
            })}
          </>}

          <div className="actions">
            <button type="button"
              onClick={closeDialog}
              disabled={busy}>
              Cancel
            </button>

            <button className="primary"
              type="submit" disabled={busy}>
              {busy?'Saving...':
                dialog.mode==='edit'?'Update':'Save'}
            </button>
          </div>

        </Modal>
      }
    </div>
  );
}
function ServiceHistoryPanel({customers}){

  const [history,setHistory]=useState([]);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('');
  const [selected,setSelected]=useState(null);
  const [mode,setMode]=useState('');
  const [form,setForm]=useState({});
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');

  useEffect(()=>{
    let cancelled=false;

    async function load(){
      try{
        const rows=await loadRows('service_history');

        if(!cancelled)setHistory(rows);

      }catch(err){
        if(!cancelled)setError(err.message);
      }finally{
        if(!cancelled)setLoading(false);
      }
    }

    load();

    return ()=>{cancelled=true;};
  },[]);

  const customer=id=>customers.find(
    c=>String(c.id)===String(id)
  );

  const filtered=history.filter(h=>{
    const c=customer(h.customer_id);

    const text=[
      c?.name,c?.phone,c?.area,
      h.service_type,h.technician_name,
      h.work_done,h.parts_replaced,
      h.problem_reported,h.notes
    ].filter(Boolean).join(' ').toLowerCase();

    return text.includes(search.toLowerCase())
      &&(!filter||h.service_type===filter);
  }).sort((a,b)=>
    String(b.service_date||'').localeCompare(
      String(a.service_date||'')
    )
  );

  function view(row){
    setSelected(row);
    setMode('view');
  }

  function edit(row){
    setSelected(row);
    setForm({
      problem_reported:row.problem_reported||'',
      work_done:row.work_done||'',
      parts_replaced:row.parts_replaced||'',
      next_service_date:row.next_service_date||'',
      notes:row.notes||''
    });
    setMode('edit');
  }

  function close(){
    if(busy)return;
    setSelected(null);
    setMode('');
  }

  function change(name,value){
    setForm(prev=>({...prev,[name]:value}));
  }

  async function saveHistory(e){
    e.preventDefault();

    if(busy||!selected)return;

    if(form.next_service_date&&(
      !validDate(form.next_service_date)
      ||form.next_service_date>maxDate
      ||(
        selected.service_date
        &&form.next_service_date<selected.service_date
      )
    )){
      alert('Next Service Date तपासा.');
      return;
    }

    setBusy(true);

    try{
      const {data,error}=await supabase
        .from('service_history')
        .update({
          ...form,
          next_service_date:form.next_service_date||null
        })
        .eq('id',selected.id)
        .select()
        .single();

      if(error)throw error;

      setHistory(prev=>prev.map(
        h=>h.id===data.id?data:h
      ));

      setMessage('Service History अपडेट झाली.');
      setSelected(null);
      setMode('');

    }catch(err){
      alert(err.message);
    }finally{
      setBusy(false);
    }
  }

  const types=[...new Set(
    history.map(h=>h.service_type).filter(Boolean)
  )];

  const c=customer(selected?.customer_id);

  return(
    <section className="panel">

      <div className="panelHead">
        <h2>सेवा इतिहास / Service History</h2>
      </div>

      <p style={{color:'#15803d'}}>
        Completed Bookings ची नोंद येथे आपोआप तयार होते.
      </p>

      {message&&<div className="notice">{message}</div>}

      <div className="search">
        <Search size={17}/>
        <input
          placeholder="Customer / Technician / Service शोधा..."
          value={search}
          onChange={e=>setSearch(e.target.value)}/>
      </div>

      <select
        style={{
          ...fieldStyle,
          maxWidth:250,
          marginBottom:15
        }}
        value={filter}
        onChange={e=>setFilter(e.target.value)}>

        <option value="">All Services</option>

        {types.map(type=>(
          <option key={type} value={type}>
            {type}
          </option>
        ))}
      </select>

      {loading&&<p>Loading Service History...</p>}

      {error&&<p style={{color:'#dc2626'}}>{error}</p>}

      <style>{`
  .mwp-history-mobile{display:none}
  @media(max-width:700px){
    .mwp-history-desktop{display:none}
    .mwp-history-mobile{display:grid;gap:12px}
    .mwp-history-card{border:1px solid #e1e8ef;border-radius:12px;padding:14px;background:#fff;min-width:0;overflow-wrap:anywhere}
    .mwp-history-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
    .mwp-history-name{display:block;font-size:16px;line-height:1.35}
    .mwp-history-sub{display:block;font-size:13px;color:#64748b;margin-bottom:5px}
    .mwp-history-phone{display:block;font-size:13px;color:#475569;margin-top:6px}
    .mwp-history-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}
    .mwp-history-grid dt{font-size:11px;color:#64748b;margin-bottom:4px}
    .mwp-history-grid dd{margin:0;font-size:13px;font-weight:600;overflow-wrap:anywhere}
    .mwp-history-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding-top:12px;border-top:1px solid #e7edf3}
    .mwp-history-actions button{min-height:44px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:#1b2c40;font:inherit;font-size:13px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer}
    .mwp-history-actions button:disabled{opacity:.5;cursor:default}
  }
`}</style>
      <div className="tableWrap mwp-history-desktop"
        style={{overflowX:'auto'}}>

        <table style={{
          minWidth:1100,color:'#111827'
        }}>

          <thead>
            <tr>
              <th>Booking ID</th>
              <th>Customer</th>
              <th>Service Date</th>
              <th>Service Type</th>
              <th>Technician</th>
              <th>Charge</th>
              <th>Paid</th>
              <th>Pending</th>
              <th>Next Service</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {filtered.map(h=>(
              <tr key={h.id}>

                <td>{h.booking_id?'#'+h.booking_id:'—'}</td>

                <td>
                  <b>{customer(h.customer_id)?.name||'—'}</b>
                  <div style={{fontSize:12}}>
                    {customer(h.customer_id)?.phone}
                  </div>
                </td>

                <td>{formatDate(h.service_date)}</td>
                <td>{h.service_type||'—'}</td>
                <td>{h.technician_name||'—'}</td>
                <td>{money(h.service_charge)}</td>

                <td style={{color:'#15803d'}}>
                  {money(h.paid_amount)}
                </td>

                <td style={{color:'#dc2626'}}>
                  {money(h.pending_amount)}
                </td>

                <td>{formatDate(h.next_service_date)}</td>

                <td>
                  <Actions
                    onView={()=>view(h)}
                    onEdit={()=>edit(h)}
                    disabled={busy}
                  />
                </td>

              </tr>
            ))}
          </tbody>
        </table>

        {!loading&&!error&&!filtered.length&&
          <div className="empty">
            सेवा इतिहास सापडला नाही.
          </div>
        }
      </div>

      <div className="mwp-history-mobile">
        {filtered.map(h=>(
          <article key={h.id} className="mwp-history-card">
            <span className="mwp-history-sub">Booking {h.booking_id?'#'+h.booking_id:'—'}</span>
            <b className="mwp-history-name">{customer(h.customer_id)?.name||'—'}</b>
            <span className="mwp-history-phone">{customer(h.customer_id)?.phone||'—'}</span>
            <div style={{fontWeight:600,marginTop:12}}>{h.service_type||'—'}</div>
            <dl className="mwp-history-grid">
              {[
                ['Service Date',formatDate(h.service_date)],
                ['Technician',h.technician_name||'—'],
                ['Charge',money(h.service_charge)],
                ['Paid',money(h.paid_amount),'#15803d'],
                ['Pending',money(h.pending_amount),'#dc2626'],
                ['Next Service',formatDate(h.next_service_date)]
              ].map(([label,value,color])=>(
                <div key={label}><dt>{label}</dt><dd style={{color}}>{value}</dd></div>
              ))}
            </dl>
            <div className="mwp-history-actions">
              <button type="button" disabled={busy} onClick={()=>view(h)}><Eye size={16}/> View</button>
              <button type="button" disabled={busy} onClick={()=>edit(h)}><Pencil size={16}/> Edit</button>
            </div>
          </article>
        ))}
        {!loading&&!error&&!filtered.length&&<div className="empty">सेवा इतिहास सापडला नाही.</div>}
      </div>

      {mode==='view'&&selected&&
        <Modal
          title="Service Details"
          onClose={close}>

          <Details items={[
            ['Booking ID',selected.booking_id],
            ['Customer',c?.name],
            ['Phone',c?.phone],
            ['Service Date',formatDate(selected.service_date)],
            ['Service Type',selected.service_type],
            ['Technician',selected.technician_name],
            ['Problem Reported',selected.problem_reported],
            ['Work Done',selected.work_done],
            ['Parts Replaced',selected.parts_replaced],
            ['Service Charge',money(selected.service_charge)],
            ['Paid Amount',money(selected.paid_amount)],
            ['Pending Amount',money(selected.pending_amount)],
            ['Next Service',formatDate(selected.next_service_date)],
            ['Notes',selected.notes]
          ].map(([a,b])=>[a,b||'—'])}/>
          {selected.booking_id&&<BillPhotoPanel key={selected.booking_id} supabase={supabase} bookingId={selected.booking_id}/>}

          <div className="actions">
            <button onClick={close}>Close</button>

            <button className="primary"
              onClick={()=>edit(selected)}>
              Edit
            </button>
          </div>
        </Modal>
      }

      {mode==='edit'&&selected&&
        <Modal
          title="Edit Service History"
          onClose={close}
          onSubmit={saveHistory}
          busy={busy}>

          <Field
            label="ग्राहकाने सांगितलेला प्रॉब्लेम"
            name="problem_reported"
            type="textarea"
            value={form.problem_reported}
            onChange={change}/>

          <Field
            label="केलेले काम / Work Done"
            name="work_done"
            type="textarea"
            value={form.work_done}
            onChange={change}/>

          <Field
            label="बदललेले पार्ट्स / Parts Replaced"
            name="parts_replaced"
            type="textarea"
            value={form.parts_replaced}
            onChange={change}/>

          <Field
            label="Next Service Date"
            name="next_service_date"
            type="date"
            min={selected.service_date||minDate}
            max={maxDate}
            value={form.next_service_date}
            onChange={change}/>

          <Field
            label="Notes"
            name="notes"
            type="textarea"
            value={form.notes}
            onChange={change}/>

          <div className="actions">
            <button type="button"
              onClick={close}
              disabled={busy}>
              Cancel
            </button>

            <button className="primary"
              type="submit"
              disabled={busy}>
              {busy?'Saving...':'Update History'}
            </button>
          </div>
        </Modal>
      }

    </section>
  );
}


