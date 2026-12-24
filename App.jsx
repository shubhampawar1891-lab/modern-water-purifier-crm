import React, {useState,useEffect} from 'react';
import {createClient} from '@supabase/supabase-js';
import {
  LayoutDashboard,Users,CalendarDays,Wrench,
  ShieldCheck,Wallet,UserCog,Menu,Search,Plus,
  Droplets,ArrowUpRight,Clock3,CheckCircle2,X,
  LogOut,Eye,Pencil,Trash2
} from 'lucide-react';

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
  ['Payments','पेमेंट',Wallet],
  ['Technicians','Technicians',UserCog]
];

const emptyForm={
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

const dateFields=[
  'installation_date',
  'warranty_start_date',
  'warranty_expiry_date',
  'last_service_date',
  'next_service_date'
];

const dateMin='2000-01-01';
const dateMax='2099-12-31';

function validDate(value){
  if(!value)return true;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+'T00:00:00Z');
  return !Number.isNaN(d.getTime())
    && d.toISOString().slice(0,10)===value
    && value>=dateMin
    && value<='2100-12-31';
}

function addYear(date){
  if(!date||!validDate(date))return '';
  const [y,m,d]=date.split('-').map(Number);
  const last=new Date(Date.UTC(y+1,m,0)).getUTCDate();
  return `${y+1}-${String(m).padStart(2,'0')}-${String(Math.min(d,last)).padStart(2,'0')}`;
}

function formatDate(value){
  if(!value)return '—';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
  return value.split('-').reverse().join('-');
}

const fieldStyle={
  width:'100%',
  padding:'11px',
  border:'1px solid #cbd5e1',
  borderRadius:'8px',
  background:'#fff',
  color:'#111827',
  boxSizing:'border-box'
};

export default function App(){

  const [page,setPage]=useState('Dashboard');
  const [customers,setCustomers]=useState([]);
  const [query,setQuery]=useState('');
  const [typeFilter,setTypeFilter]=useState('');
  const [mobile,setMobile]=useState(false);
  const [notice,setNotice]=useState('Connecting...');
  const [form,setForm]=useState({...emptyForm});

  const [mode,setMode]=useState('');
  const [selected,setSelected]=useState(null);
  const [saving,setSaving]=useState(false);

  const [session,setSession]=useState(null);
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [loginError,setLoginError]=useState('');
  const [loading,setLoading]=useState(true);
  const [loggingIn,setLoggingIn]=useState(false);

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

    if(!session){
      setCustomers([]);
      setMode('');
      setSelected(null);
      return;
    }

    async function loadCustomers(){
      const {data,error}=await supabase
        .from('customers')
        .select('*');

      if(cancelled)return;

      if(error){
        setNotice(error.message);
        return;
      }

      setCustomers(data||[]);
      setNotice('Database Connected');
    }

    loadCustomers();

    return ()=>{cancelled=true;};
  },[session]);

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

  async function logout(){
    const {error}=await supabase.auth.signOut();
    if(error){
      alert(error.message);
      return;
    }

    setCustomers([]);
    setForm({...emptyForm});
    setMode('');
    setSelected(null);
    setPage('Dashboard');
    setQuery('');
    setTypeFilter('');
    setPassword('');
    setNotice('Connecting...');
  }

  function openCustomer(){
    setForm({...emptyForm});
    setSelected(null);
    setMode('add');
  }

  function viewCustomer(customer){
    setSelected(customer);
    setMode('view');
  }

  function editCustomer(customer){
    const next={...emptyForm};

    Object.keys(emptyForm).forEach(key=>{
      next[key]=customer[key]??emptyForm[key];
    });

    setSelected(customer);
    setForm(next);
    setMode('edit');
  }

  function closeModal(){
    if(saving)return;
    setMode('');
    setSelected(null);
    setForm({...emptyForm});
  }

  function changeField(key,value){
    setForm(prev=>{
      const next={...prev,[key]:value};

      if(
        (key==='customer_type'||key==='installation_date')
        && next.customer_type==='New Machine'
      ){
        next.warranty_start_date=next.installation_date;
        next.warranty_expiry_date=addYear(next.installation_date);
      }

      if(key==='customer_type'
        && value!=='New Machine'
        && mode==='add'){
        next.warranty_start_date='';
        next.warranty_expiry_date='';
      }

      return next;
    });
  }

  async function saveCustomer(e){
    e.preventDefault();
    if(saving)return;

    const payload={
      ...form,
      name:form.name.trim(),
      phone:form.phone.trim()
    };

    if(!payload.name){
      alert('ग्राहकाचे नाव टाका.');
      return;
    }

    if(!/^\d{10}$/.test(payload.phone)){
      alert('10 अंकी मोबाईल नंबर टाका.');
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
      payload.warranty_start_date=payload.installation_date;
      payload.warranty_expiry_date=addYear(payload.installation_date);
    }

    for(const key of dateFields){
      const value=payload[key];
      if(!validDate(value)
        ||(value && key!=='warranty_expiry_date' && value>dateMax)){
        alert('कृपया योग्य तारीख टाका: '+key);
        return;
      }
    }

    if(payload.last_service_date
      && payload.next_service_date
      && payload.next_service_date<payload.last_service_date){
      alert('Next Service Date ही Last Service Date नंतर असावी.');
      return;
    }

    dateFields.forEach(key=>{
      if(!payload[key])payload[key]=null;
    });

    setSaving(true);

    try{
      let result;

      if(mode==='edit'&&selected){
        result=await supabase
          .from('customers')
          .update(payload)
          .eq('id',selected.id)
          .select()
          .single();
      }else{
        result=await supabase
          .from('customers')
          .insert([payload])
          .select()
          .single();
      }

      const {data,error}=result;

      if(error){
        alert(error.message);
        return;
      }

      if(mode==='edit'){
        setCustomers(prev=>prev.map(
          c=>c.id===data.id?data:c
        ));
        setNotice('ग्राहकाची माहिती अपडेट झाली.');
      }else{
        setCustomers(prev=>[...prev,data]);
        setNotice('ग्राहक यशस्वीपणे सेव्ह झाला.');
      }

      setMode('');
      setSelected(null);
      setForm({...emptyForm});

    }catch(error){
      alert(error.message);
    }finally{
      setSaving(false);
    }
  }

  async function deleteCustomer(customer){
    if(saving)return;

    const confirmed=window.confirm(
      `${customer.name} हा ग्राहक कायमस्वरूपी Delete करायचा आहे का?`
    );

    if(!confirmed)return;

    setSaving(true);

    try{
      for(const table of [
        'bookings',
        'service_history',
        'amc_contracts'
      ]){
        const {count,error}=await supabase
          .from(table)
          .select('*',{count:'exact',head:true})
          .eq('customer_id',customer.id);

        if(error||count===null){
          alert('संबंधित रेकॉर्ड तपासता आले नाहीत. ग्राहक Delete केलेला नाही.');
          return;
        }

        if(count>0){
          alert('या ग्राहकाचे संबंधित रेकॉर्ड आहेत. Delete ऐवजी Inactive करा.');
          return;
        }
      }

      const {error}=await supabase
        .from('customers')
        .delete()
        .eq('id',customer.id)
        .select('id')
        .single();

      if(error){
        alert(error.message);
        return;
      }

      setCustomers(prev=>prev.filter(
        c=>c.id!==customer.id
      ));

      setSelected(null);
      setMode('');
      setNotice('ग्राहक Delete झाला.');

    }catch(error){
      alert(error.message);
    }finally{
      setSaving(false);
    }
  }

  const title=nav.find(n=>n[0]===page);

  const filtered=customers.filter(c=>{
    const text=[
      c.name,c.phone,c.area,c.ro_brand,
      c.model,c.customer_type,c.address
    ].filter(Boolean).join(' ').toLowerCase();

    return text.includes(query.toLowerCase())
      &&(!typeFilter||c.customer_type===typeFilter);
  });

  const activeCustomers=customers.filter(
    c=>!c.customer_status||c.customer_status==='Active'
  ).length;

  const detailFields=[
    ['ग्राहकाचे नाव / Name','name'],
    ['मोबाईल नंबर / Phone','phone'],
    ['परिसर / Area','area'],
    ['पूर्ण पत्ता / Address','address'],
    ['RO Brand','ro_brand'],
    ['RO Model','model'],
    ['Customer Type','customer_type'],
    ['Installation Date','installation_date'],
    ['Warranty Start','warranty_start_date'],
    ['Warranty Expiry','warranty_expiry_date'],
    ['Last Service Date','last_service_date'],
    ['Next Service Date','next_service_date'],
    ['Customer Status','customer_status'],
    ['Notes','notes']
  ];

  if(loading)return <div>Loading...</div>;

  if(!session)return(
    <div className="modalBg">
      <form className="modal" onSubmit={login}>
        <h2>Modern Water Purifier</h2>
        <p>Admin Login / लॉगिन</p>

        <label>Email
          <input type="email" value={email}
            onChange={e=>setEmail(e.target.value)}
            required/>
        </label>

        <label>Password
          <input type="password" value={password}
            onChange={e=>setPassword(e.target.value)}
            required/>
        </label>

        {loginError&&<p>{loginError}</p>}

        <button className="primary" type="submit"
          disabled={loggingIn}>
          {loggingIn?'Logging in...':'Login'}
        </button>
      </form>
    </div>
  );

  return(
    <div className="app">

      <aside className={'sidebar '+(mobile?'open':'')}>

        <div className="brand">
          <div className="brandIcon"><Droplets/></div>
          <div>
            <b>MODERN</b>
            <span>WATER PURIFIER</span>
          </div>
          <button className="closeNav"
            onClick={()=>setMobile(false)}>
            <X/>
          </button>
        </div>

        <div className="sideLabel">MAIN MENU</div>

        {nav.map(([en,mr,I])=>(
          <button key={en}
            className={'navItem '+(page===en?'active':'')}
            onClick={()=>{
              setPage(en);
              setMobile(false);
            }}>
            <I size={18}/>
            <span>{mr}</span>
            <small>{en}</small>
          </button>
        ))}

        <button className="navItem"
          disabled={saving} onClick={logout}>
          <LogOut size={18}/>
          <span>लॉगआउट</span>
          <small>Logout</small>
        </button>

        <div className="sideFoot">
          Modern Water Purifier <span>v1.2</span>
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
          <div>Modern Water Purifier / {title?.[1]}</div>
          <div className="avatar">M</div>
        </header>

        <div className="content">

          <div className="welcome">
            <div>
              <div className="eyebrow">
                BUSINESS MANAGEMENT SYSTEM
              </div>
              <h1>{title?.[1]}
                <small>{page==='Dashboard'?' Overview':''}</small>
              </h1>
              <p>तुमच्या RO Service Business चा संपूर्ण आढावा.</p>
            </div>
            <button className="primary"
              onClick={openCustomer}>
              <Plus size={17}/>
              नवीन ग्राहक / New Customer
            </button>
          </div>

          <div className="notice">ⓘ {notice}</div>

          {page==='Dashboard'&&<>

            <div className="stats">
              {[
                ['एकूण ग्राहक','Total Customers',customers.length,Users],
                ['आजची बुकिंग','Today’s Bookings',0,CalendarDays],
                ['बाकी सेवा','Pending Services',0,Clock3],
                ['सक्रिय ग्राहक','Active Customers',activeCustomers,CheckCircle2]
              ].map(([a,b,c,I])=>(
                <div className="stat" key={b}>
                  <div className="statIcon"><I/></div>
                  <div>
                    <span>{a}</span>
                    <small>{b}</small>
                    <strong>{c}</strong>
                  </div>
                  <ArrowUpRight className="trend"/>
                </div>
              ))}
            </div>

            <div className="grid2">
              <section className="panel">
                <h2>अलीकडील बुकिंग
                  <small> Recent Bookings</small>
                </h2>
                <p>Booking Module पुढील टप्प्यात जोडला जाईल.</p>
                <div className="empty">No bookings yet</div>
              </section>

              <section className="panel">
                <h2>Quick Actions</h2>
                <div className="quick">
                  <button onClick={openCustomer}>
                    ＋ ग्राहक जोडा<br/>
                    <small>Add Customer</small>
                  </button>
                  <button onClick={()=>setPage('Bookings')}>
                    ▦ सेवा बुकिंग<br/>
                    <small>New Booking</small>
                  </button>
                  <button onClick={()=>setPage('AMC & Warranty')}>
                    ◇ AMC तपासा<br/>
                    <small>Check AMC</small>
                  </button>
                  <button onClick={()=>setPage('Payments')}>
                    ₹ पेमेंट नोंदवा<br/>
                    <small>Record Payment</small>
                  </button>
                </div>
              </section>
            </div>

          </>}

          {page==='Customers'&&
            <section className="panel">

              <div className="panelHead">
                <h2>ग्राहक यादी
                  <small> Customer List</small>
                </h2>
                <button className="primary"
                  onClick={openCustomer}>
                  ＋ Add Customer
                </button>
              </div>

              <div className="search">
                <Search size={17}/>
                <input
                  placeholder="नाव / मोबाईल / परिसर शोधा..."
                  value={query}
                  onChange={e=>setQuery(e.target.value)}/>
              </div>

              <select
                style={{...fieldStyle,maxWidth:240,marginBottom:15}}
                value={typeFilter}
                onChange={e=>setTypeFilter(e.target.value)}>
                <option value="">All Customers</option>
                <option value="New Machine">New Machine</option>
                <option value="AMC">AMC</option>
                <option value="One-time Work">One-time Work</option>
              </select>

              <div className="tableWrap"
                style={{overflowX:'auto'}}>

                <table style={{minWidth:1050}}>
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Phone</th>
                      <th>Area</th>
                      <th>Brand / Model</th>
                      <th>Customer Type</th>
                      <th>Installation</th>
                      <th>Warranty Expiry</th>
                      <th>Next Service</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filtered.map(c=>(
                      <tr key={c.id}
                        style={{color:'#111827'}}>
                        <td style={{fontWeight:600}}>
                          {c.name}
                        </td>
                        <td>{c.phone}</td>
                        <td>{c.area||'—'}</td>
                        <td>
                          {[c.ro_brand,c.model].filter(Boolean).join(' / ')||'—'}
                        </td>
                        <td>{c.customer_type||'—'}</td>
                        <td>{formatDate(c.installation_date)}</td>
                        <td>{formatDate(c.warranty_expiry_date)}</td>
                        <td>{formatDate(c.next_service_date)}</td>
                        <td>
                          <span style={{
                            color:c.customer_status==='Inactive'
                              ?'#b91c1c':'#15803d',
                            fontWeight:600
                          }}>
                            {c.customer_status||'—'}
                          </span>
                        </td>
                        <td>
                          <div style={{
                            display:'flex',
                            gap:10,
                            alignItems:'center'
                          }}>
                            <button
                              title="View Customer"
                              aria-label="View Customer"
                              onClick={()=>viewCustomer(c)}
                              style={{color:'#2563eb'}}>
                              <Eye size={18}/>
                            </button>

                            <button
                              title="Edit Customer"
                              aria-label="Edit Customer"
                              disabled={saving}
                              onClick={()=>editCustomer(c)}
                              style={{color:'#15803d'}}>
                              <Pencil size={18}/>
                            </button>

                            <button
                              title="Delete Customer"
                              aria-label="Delete Customer"
                              disabled={saving}
                              onClick={()=>deleteCustomer(c)}
                              style={{color:'#dc2626'}}>
                              <Trash2 size={18}/>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {!filtered.length&&
                  <div className="empty">
                    कोणतेही ग्राहक सापडले नाहीत.
                  </div>
                }
              </div>

            </section>
          }

          {page!=='Dashboard'&&page!=='Customers'&&
            <section className="panel emptyPanel">
              <div className="emptyIcon"><Wrench/></div>
              <h2>{title?.[1]}</h2>
              <p>या विभागाचे काम पुढील टप्प्यात जोडू.</p>
              <span className="tag">NEXT MODULE</span>
            </section>
          }

          <footer>
            © 2026 Modern Water Purifier
            <span>धायरी, पुणे · All RO Brands Service</span>
          </footer>

        </div>
      </main>

      {mode==='view'&&selected&&
        <div className="modalBg" onClick={closeModal}>
          <div className="modal"
            style={{
              maxHeight:'90vh',
              overflowY:'auto',
              width:'min(600px,92vw)'
            }}
            onClick={e=>e.stopPropagation()}>

            <div className="panelHead">
              <h2>Customer Details</h2>
              <button onClick={closeModal}><X/></button>
            </div>

            {detailFields.map(([label,key])=>(
              <div key={key} style={{
                padding:'10px 0',
                borderBottom:'1px solid #e2e8f0'
              }}>
                <small style={{color:'#64748b'}}>
                  {label}
                </small>
                <div style={{
                  color:'#111827',
                  fontWeight:600,
                  overflowWrap:'anywhere',
                  whiteSpace:'pre-wrap'
                }}>
                  {dateFields.includes(key)
                    ?formatDate(selected[key])
                    :selected[key]||'—'}
                </div>
              </div>
            ))}

            <div className="actions">
              <button onClick={closeModal}>Close</button>
              <button className="primary"
                onClick={()=>editCustomer(selected)}>
                <Pencil size={16}/> Edit Customer
              </button>
            </div>
          </div>
        </div>
      }

      {(mode==='add'||mode==='edit')&&
        <div className="modalBg" onClick={closeModal}>

          <form className="modal"
            style={{
              maxHeight:'90vh',
              overflowY:'auto',
              width:'min(600px,92vw)'
            }}
            onSubmit={saveCustomer}
            onClick={e=>e.stopPropagation()}>

            <div className="panelHead">
              <h2>
                {mode==='edit'
                  ?'Edit Customer / माहिती बदला'
                  :'नवीन ग्राहक / New Customer'}
              </h2>
              <button type="button"
                disabled={saving}
                onClick={closeModal}>✕</button>
            </div>

            {[
              ['name','ग्राहकाचे नाव / Customer Name'],
              ['phone','मोबाईल नंबर / Phone Number'],
              ['area','परिसर / Area'],
              ['ro_brand','RO Brand'],
              ['model','RO Model']
            ].map(([k,l])=>(
              <label key={k}>{l}
                <input
                  style={fieldStyle}
                  type={k==='phone'?'tel':'text'}
                  pattern={k==='phone'?'[0-9]{10}':undefined}
                  maxLength={k==='phone'?10:undefined}
                  required={k==='name'||k==='phone'}
                  value={form[k]}
                  onChange={e=>changeField(k,e.target.value)}/>
              </label>
            ))}

            <label>पूर्ण पत्ता / Full Address
              <textarea style={fieldStyle} rows={2}
                value={form.address}
                onChange={e=>changeField('address',e.target.value)}/>
            </label>

            <label>ग्राहक प्रकार / Customer Type
              <select style={fieldStyle}
                required
                value={form.customer_type}
                onChange={e=>changeField('customer_type',e.target.value)}>
                <option value="">Select Type</option>
                <option value="New Machine">New Machine</option>
                <option value="AMC">AMC</option>
                <option value="One-time Work">One-time Work</option>
              </select>
            </label>

            <label>Installation Date
              <input style={fieldStyle} type="date"
                min={dateMin} max={dateMax}
                required={form.customer_type==='New Machine'}
                value={form.installation_date}
                onChange={e=>changeField('installation_date',e.target.value)}/>
            </label>

            {(form.customer_type==='New Machine'
              ||form.warranty_start_date
              ||form.warranty_expiry_date)&&<>

              <label>Warranty Start Date
                <input style={fieldStyle} type="date"
                  value={form.warranty_start_date}
                  readOnly/>
              </label>

              <label>Warranty Expiry Date
                <input style={fieldStyle} type="date"
                  value={form.warranty_expiry_date}
                  readOnly/>
              </label>

              {form.customer_type==='New Machine'&&
                <p style={{color:'#15803d',fontSize:13}}>
                  1 वर्षाची Warranty आपोआप सेट होईल.
                </p>
              }
            </>}

            <label>Last Service Date
              <input style={fieldStyle} type="date"
                min={dateMin} max={dateMax}
                value={form.last_service_date}
                onChange={e=>changeField('last_service_date',e.target.value)}/>
            </label>

            <label>Next Service Date
              <input style={fieldStyle} type="date"
                min={form.last_service_date||dateMin}
                max={dateMax}
                value={form.next_service_date}
                onChange={e=>changeField('next_service_date',e.target.value)}/>
            </label>

            <label>Customer Status
              <select style={fieldStyle}
                value={form.customer_status}
                onChange={e=>changeField('customer_status',e.target.value)}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </label>

            <label>अतिरिक्त माहिती / Notes
              <textarea style={fieldStyle} rows={3}
                value={form.notes}
                onChange={e=>changeField('notes',e.target.value)}/>
            </label>

            <div className="actions">
              <button type="button"
                disabled={saving}
                onClick={closeModal}>
                Cancel
              </button>

              <button className="primary"
                type="submit" disabled={saving}>
                {saving?'Saving...':
                  mode==='edit'?'Update Customer':'Save Customer'}
              </button>
            </div>

          </form>
        </div>
      }

    </div>
  );
}
