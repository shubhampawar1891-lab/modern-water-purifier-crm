import React,{useState,useEffect}from'react';
import {createClient} from '@supabase/supabase-js';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);
import{LayoutDashboard,Users,CalendarDays,Wrench,ShieldCheck,Wallet,UserCog,Menu,Search,Plus,Bell,Droplets,ArrowUpRight,Clock3,CheckCircle2,X}from'lucide-react';
const nav=[['Dashboard','डॅशबोर्ड',LayoutDashboard],['Customers','ग्राहक',Users],['Bookings','सेवा बुकिंग',CalendarDays],['Service History','सेवा इतिहास',Wrench],['AMC & Warranty','AMC आणि Warranty',ShieldCheck],['Payments','पेमेंट',Wallet],['Technicians','Technicians',UserCog]];
export default function App(){
const [page,setPage]=useState('Dashboard'),[customers,setCustomers]=useState([]),[bookings]=useState([]),[query,setQuery]=useState(''),[show,setShow]=useState(false),[mobile,setMobile]=useState(false),[notice,setNotice]=useState('Demo Mode: Supabase जोडल्यावर प्रत्यक्ष डेटा दिसेल.'),[form,setForm]=useState({name:'',phone:'',area:'',model:''});

  const [session,setSession]=useState(null);
const [email,setEmail]=useState('');
const [password,setPassword]=useState('');
const [loginError,setLoginError]=useState('');
const [loading,setLoading]=useState(true);

useEffect(()=>{
  supabase.auth.getSession().then(({data,error})=>{
    setSession(data.session);
    if(error) setLoginError(error.message);
    setLoading(false);
  });

  const {data:{subscription}}=
    supabase.auth.onAuthStateChange((event,session)=>{
      setSession(session);
    });

  return ()=>subscription.unsubscribe();
},[]);

async function login(e){
  e.preventDefault();
  setLoginError('');
  const {error}=await supabase.auth.signInWithPassword({
    email,password
  });
  if(error) setLoginError(error.message);
}
  const title=nav.find(n=>n[0]===page),filtered=customers.filter(c=>(c.name+c.phone+c.area).toLowerCase().includes(query.toLowerCase()));
useEffect(() => {
  if (!session) return;

  async function loadCustomers() {
    const { data, error } = await supabase
      .from('customers')
      .select('*');

    if (error) {
      setNotice(error.message);
      return;
    }

    setCustomers(data || []);
    setNotice('Database Connected');
  }

  loadCustomers();
}, [session]);

async function save(e) {
  e.preventDefault();

  const { data, error } = await supabase
    .from('customers')
    .insert([form])
    .select()
    .single();

  if (error) {
    alert(error.message);
    return;
  }

  setCustomers(prev => [...prev, data]);
  setForm({name:'',phone:'',area:'',model:''});
  setShow(false);
  setNotice('ग्राहक यशस्वीपणे सेव्ह झाला.');
}
if (loading) return <div>Loading...</div>;

if (!session) return (
  <div className="modalBg">
    <form className="modal" onSubmit={login}>
      <h2>Modern Water Purifier</h2>
      <p>Admin Login / लॉगिन</p>
      <label>Email
        <input type="email" value={email}
          onChange={e=>setEmail(e.target.value)}
          required />
      </label>
      <label>Password
        <input type="password" value={password}
          onChange={e=>setPassword(e.target.value)}
          required />
      </label>
      {loginError && <p>{loginError}</p>}
      <button className="primary" type="submit">
        Login
      </button>
    </form>
  </div>
);
  return <div className="app"><aside className={'sidebar '+(mobile?'open':'')}><div className="brand"><div className="brandIcon"><Droplets/></div><div><b>MODERN</b><span>WATER PURIFIER</span></div><button className="closeNav" onClick={()=>setMobile(false)}><X/></button></div><div className="sideLabel">MAIN MENU</div>{nav.map(([en,mr,I])=><button key={en} className={'navItem '+(page===en?'active':'')} onClick={()=>{setPage(en);setMobile(false)}}><I size={18}/><span>{mr}</span><small>{en}</small></button>)}<div className="sideFoot">● System Demo <span>v1.0</span></div></aside>{mobile&&<div className="scrim" onClick={()=>setMobile(false)}/>}
<main className="main"><header className="topbar"><button className="menuBtn" onClick={()=>setMobile(true)}><Menu/></button><div>Modern Water Purifier　/　{title?.[1]}</div><div className="avatar">M</div></header><div className="content"><div className="welcome"><div><div className="eyebrow">BUSINESS MANAGEMENT SYSTEM</div><h1>{title?.[1]} <small>{page==='Dashboard'?'Overview':''}</small></h1><p>तुमच्या RO Service Business चा संपूर्ण आढावा.</p></div><button className="primary" onClick={()=>setShow(true)}><Plus size={17}/> नवीन ग्राहक / New Customer</button></div><div className="notice">ⓘ　{notice}</div>
{page==='Dashboard'&&<><div className="stats">{[['एकूण ग्राहक','Total Customers',customers.length,Users],['आजची बुकिंग','Today’s Bookings',bookings.length,CalendarDays],['बाकी सेवा','Pending Services',0,Clock3],['सक्रिय ग्राहक','Active Customers',customers.length,CheckCircle2]].map(([a,b,c,I])=><div className="stat" key={b}><div className="statIcon"><I/></div><div><span>{a}</span><small>{b}</small><strong>{c}</strong></div><ArrowUpRight className="trend"/></div>)}</div><div className="grid2"><section className="panel"><h2>अलीकडील बुकिंग <small>Recent Bookings</small></h2><p>नवीन Booking तयार केल्यावर येथे दिसेल.</p><div className="empty">अजून बुकिंग नाही / No bookings yet</div></section><section className="panel"><h2>Quick Actions</h2><div className="quick"><button onClick={()=>setShow(true)}>＋ ग्राहक जोडा<br/><small>Add Customer</small></button><button onClick={()=>setPage('Bookings')}>▦ सेवा बुकिंग<br/><small>New Booking</small></button><button onClick={()=>setPage('AMC & Warranty')}>◇ AMC तपासा<br/><small>Check AMC</small></button><button onClick={()=>setPage('Payments')}>₹ पेमेंट नोंदवा<br/><small>Record Payment</small></button></div></section></div></>}
{page==='Customers'&&<section className="panel"><div className="panelHead"><h2>ग्राहक यादी <small>Customer List</small></h2><button className="primary" onClick={()=>setShow(true)}>＋ Add Customer</button></div><div className="search"><Search size={17}/><input placeholder="ग्राहकाचे नाव / मोबाईल शोधा..." value={query} onChange={e=>setQuery(e.target.value)}/></div><div className="tableWrap"><table><thead><tr><th>ग्राहक / Customer</th><th>Phone</th><th>Area</th><th>RO Model</th></tr></thead><tbody>{filtered.map(c=><tr key={c.id}><td>{c.name}</td><td>{c.phone}</td><td>{c.area||'—'}</td><td>{c.model||'—'}</td></tr>)}</tbody></table>{!filtered.length&&<div className="empty">अजून ग्राहक नोंदवलेले नाहीत.</div>}</div></section>}
{page!=='Dashboard'&&page!=='Customers'&&<section className="panel emptyPanel"><div className="emptyIcon"><Wrench/></div><h2>{title?.[1]}</h2><p>{page==='AMC & Warranty'?'नवीन मशीनची 1 वर्षाची Warranty आणि त्यानंतरचे AMC / One-time service वेगळे व्यवस्थापित करू.':page==='Payments'?'मिळालेले पेमेंट, बाकी रक्कम आणि पावत्या येथे व्यवस्थापित होतील.':page==='Bookings'?'ग्राहकांच्या Service Booking आणि कामाचे Status येथे दिसतील.':'या विभागाचे काम पुढील टप्प्यात जोडू.'}</p><span className="tag">NEXT MODULE</span></section>}
<footer>© 2026 Modern Water Purifier <span>धायरी, पुणे · All RO Brands Service</span></footer></div></main>
{show&&<div className="modalBg" onClick={()=>setShow(false)}><form className="modal" onSubmit={save} onClick={e=>e.stopPropagation()}><div className="panelHead"><h2>नवीन ग्राहक / New Customer</h2><button type="button" onClick={()=>setShow(false)}>✕</button></div>{[['name','ग्राहकाचे नाव / Customer Name'],['phone','मोबाईल नंबर / Phone Number'],['area','Area / परिसर'],['model','RO Model / मॉडेल']].map(([k,l])=><label key={k}>{l}<input required={k==='name'||k==='phone'} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}<div className="actions"><button type="button" onClick={()=>setShow(false)}>Cancel</button><button className="primary">Save Customer</button></div></form></div>}</div>}
