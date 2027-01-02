import QuickBookingCustomer from './QuickBookingCustomer.jsx';
import {usePagination,Pagination} from './Pagination.jsx';
import React, {
  useState,
  useEffect,
  useCallback,
  useRef
} from 'react';
import {fetchRules,addMonths} from './ServiceRules.jsx';
import {fetchReminderSettings} from './ReminderSettings.jsx';
import {buildServiceReminders} from './serviceReminders.mjs';
import BillPhotoPanel from './BillPhotoPanel.jsx';
import ServiceCardImport from './ServiceCardImport.jsx';
import BookingOtp from './BookingOtp.jsx';
import TradePanel from './TradePanel.jsx';
import BookingConfirmation from './BookingConfirmation.jsx';
import {addCancellationNote} from './bookingConfirmation.mjs';


export function useCRMRole(supabase, session) {
  const id = session?.user?.id;
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;

    setResult(null);

    if (!id) return;

    let checking=false;
    let signature=null;
    async function checkRole() {
      if(!active||checking||document.visibilityState==='hidden')return;
      checking=true;
      try {
        const { data, error } = await supabase
          .from('crm_user_roles')
          .select('role,technician_id')
          .eq('user_id', id)
          .maybeSingle();

        if (error) throw error;
        if (active) {
          const nextSignature=(data?.role||'')+':'+(data?.technician_id??'');
          if(signature!==null&&signature!==nextSignature){
            window.location.reload();
            return;
          }
          signature=nextSignature;
          setResult(prev=>prev?.id===id&&prev?.role===(data?.role||'')&&!prev?.error?prev:{
            id,
            role: data?.role || '',
            error: ''
          });
        }
      } catch (e) {
        if (active) {
          setResult({
            id,
            role: '',
            error: e.message || 'Role check failed'
          });
        }
      } finally {checking=false;}
    }

    checkRole();
    const timer=window.setInterval(checkRole,60000);
    window.addEventListener('focus',checkRole);
    document.addEventListener('visibilitychange',checkRole);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus',checkRole);
      document.removeEventListener('visibilitychange',checkRole);
    };

  }, [supabase, id]);

  if (!id) {
    return {
      loading: false,
      role: '',
      error: ''
    };
  }

  if (!result || result.id !== id) {
    return {
      loading: true,
      role: '',
      error: ''
    };
  }

  return {
    loading: false,
    role: result.role,
    error: result.error
  };
}


const today = () =>
  new Date(Date.now() + 19800000)
    .toISOString().slice(0, 10);

const day = d => d ? String(d).slice(0, 10) : '';

const dateText = d =>
  d ? day(d).split('-').reverse().join('-') : '—';

const money = n =>
  '₹' + Number(n || 0).toLocaleString('en-IN');

const number = n => Number(n || 0);

const uid = () => crypto.randomUUID();

const openStatus = s =>
  ['pending', 'in_progress'].includes(
    String(s || '').trim().toLowerCase()
  );


function ReminderContact({ customer }) {
  const match = String(customer.phone || '')
    .replace(/\D/g, '')
    .match(/^(?:91|0)?([6-9]\d{9})$/);
  if (!match) return 'Invalid Mobile';

  const mobile = '91' + match[1];
  const message = encodeURIComponent(
    `नमस्कार ${customer.name}, Modern Water Purifier कडून आपल्या RO सर्व्हिसची आठवण देत आहोत. सर्व्हिससाठी कृपया संपर्क साधा. धन्यवाद!`
  );
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <a href={`tel:+${mobile}`}>Call</a>
      <a href={`https://wa.me/${mobile}?text=${message}`}
        target="_blank" rel="noopener noreferrer"
        style={{ color: '#15803d', fontWeight: 600 }}>
        WhatsApp
      </a>
    </div>
  );
}

const workTypes = [
  'New Machine Installation',
  'Warranty Service',
  'AMC Service',
  'AMC Warranty Visit',
  'One-time Service',
  'Repair',
  'Filter Replacement',
  'Other'
];


const box = {
  background: '#fff',
  border: '1px solid #dbe5ee',
  borderRadius: 12,
  padding: 16,
  marginBottom: 16
};

const grid = {
  display: 'grid',
  gridTemplateColumns:
    'repeat(auto-fit,minmax(180px,1fr))',
  gap: 12
};

const inputStyle = {
  width: '100%',
  padding: 10,
  borderRadius: 8,
  border: '1px solid #cbd5e1',
  color: '#0f172a',
  background: '#fff',
  boxSizing: 'border-box'
};

const btn = {
  padding: '9px 14px',
  borderRadius: 8,
  border: 0,
  background: '#0284c7',
  color: '#fff',
  cursor: 'pointer'
};

const secondary = {
  ...btn,
  color: '#334155',
  background: '#e2e8f0'
};

const cell = {
  textAlign: 'left',
  padding: 10,
  borderBottom: '1px solid #e2e8f0'
};


function Field({
  label,
  value,
  change,
  type = 'text',
  required = false,
  readOnly = false,
  options
}) {
  return (
    <label style={{
      display: 'grid',
      gap: 5,
      fontSize: 13,
      fontWeight: 600
    }}>
      {label}

      {options ? (
        <select
          style={inputStyle}
          required={required}
          value={value ?? ''}
          onChange={e => change(e.target.value)}
        >
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      ) : type === 'textarea' ? (
        <textarea
          style={inputStyle}
          rows={3}
          required={required}
          value={value ?? ''}
          onChange={e => change(e.target.value)}
        />
      ) : (
        <input
          style={inputStyle}
          type={type}
          required={required}
          readOnly={readOnly}
          step={type === 'number' ? '0.01' : undefined}
          min={type === 'number' ? '0' : undefined}
          value={value ?? ''}
          onChange={e => change(e.target.value)}
        />
      )}
    </label>
  );
}


function Table({ headers, rows, resetKey="" }) {
  const pages=usePagination(rows,JSON.stringify([headers,resetKey]));
  return (
    <div className="mwp-staff-table-wrap">
      <div className="mwp-staff-desktop" style={{ overflowX: 'auto' }}>
      <table style={{
        width: '100%',
        borderCollapse: 'collapse',
        fontSize: 13
      }}>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i} style={cell}>{h}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {pages.visible.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} style={cell}>
                  {v ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="mwp-staff-cards">
        {pages.visible.map((r,i)=>(
          <article key={i} className="mwp-staff-card">
            <dl className="mwp-staff-card-grid">
              {headers.map((h,j)=>(
                <div key={j} className={j===0||['Action','Contact','Work Done'].includes(h)?'mwp-staff-wide':''}>
                  <dt>{h}</dt>
                  <dd>{r[j]??'—'}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>

      <Pagination data={pages}/>
      {!rows.length && (
        <p>कोणतीही नोंद सापडली नाही.</p>
      )}

    </div>
  );
}


async function readAll(supabase, table, columns) {
  let rows = [];
  let from = 0;
  const size = 500;

  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order('id')
      .range(from, from + size - 1);

    if (error) throw error;

    rows = rows.concat(data || []);

    if (!data || data.length < size) break;

    from += size;
  }

  return rows;
}


export default function StaffPanel({
  supabase,
  onLogout,
  onRefreshApp
}) {
  const [tab, setTab] = useState('Dashboard');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [query, setQuery] = useState('');
  const [customerId, setCustomerId] = useState('');

  const [form, setForm] = useState(null);
  const formPanelRef = useRef(null);
  const formHeadingRef = useRef(null);
  const openedFormRequest = form?.requestId;
  useEffect(() => {
    if (!openedFormRequest) return;
    const frame = requestAnimationFrame(() => {
      const panel = formPanelRef.current;
      if (!panel) return;
      formHeadingRef.current?.focus({preventScroll:true});
      panel.scrollIntoView({block:'start',behavior:'auto'});
    });
    return () => cancelAnimationFrame(frame);
  }, [openedFormRequest]);
  const [billBooking,setBillBooking]=useState(null);
  const openBillPhoto=(b)=>{setBillBooking(b);setTimeout(()=>document.getElementById('staff-bill-photo')?.scrollIntoView({behavior:'smooth',block:'start'}),80);};
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');


  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');

    try {
      const [
        customers,
        bookings,
        amcs,
        history,
        technicians, reminders
      ] = await Promise.all([

        readAll(supabase, 'customers',
          'id,name,phone,area,address,ro_brand,model,customer_type,customer_status,installation_date,warranty_start_date,warranty_expiry_date,last_service_date,next_service_date,notes'),

        readAll(supabase, 'bookings',
          'id,customer_id,technician_id,work_type,booking_source,booking_date,scheduled_date,service_status,completed_date,service_charge,paid_amount,pending_amount,notes,amc_contract_id,payment_due_date,payment_followup_date'),

        readAll(supabase, 'amc_contracts',
          'id,customer_id,contract_type,start_date,end_date,amount,paid_amount,pending_amount,included_services,payment_status,payment_due_date,payment_followup_date'),

        readAll(supabase, 'service_history',
          'id,booking_id,customer_id,service_date,service_type,technician_name,work_done,parts_replaced,next_service_date,notes'),

        readAll(supabase, 'crm_staff_technicians',
          'id,technician_name,phone_number,status'),
        fetchReminderSettings(supabase)
      ]);

      setData({
        customers,
        bookings,
        amcs,
        history,
        technicians, reminders
      });

    } catch (e) {
      setData(null);
      setLoadError(e.message || 'Load failed');

    } finally {
      setLoading(false);
    }

  }, [supabase]);


  useEffect(() => {
    load();
  }, [load]);


  const changeTab = next => {
    if (busyRef.current) return;

    setTab(next);
    setBillBooking(null);
    setQuery('');
    setForm(null);
    setError('');
    setMessage('');
  };


  const patch = (name, value) => {
    setForm(old => {
      const values={...old.values,[name]:value};
      if(old.kind==='customer'&&['installation_date','customer_type'].includes(name)&&old.originalType!=='New Machine'){
        if(values.customer_type==='New Machine'){
          values.warranty_start_date=values.installation_date;
          values.warranty_expiry_date=addMonths(values.installation_date,old.rules.warranty_months);
        }else if(name==='customer_type'){
          values.warranty_start_date=old.originalWarrantyStart;
          values.warranty_expiry_date=old.originalWarrantyEnd;
        }
      }
      return {...old,values};
    });
  };


  async function startCustomer(c = null) {
    setError('');
    setMessage('');
    let rules;
    try{rules=await fetchRules(supabase);}catch(e){setError(e.message||'Service rules unavailable');return;}

    setForm({
      kind: 'customer',
      id: c?.id || null,
      rules,
      originalType:c?.customer_type||'',
      originalWarrantyStart:day(c?.warranty_start_date),
      originalWarrantyEnd:day(c?.warranty_expiry_date),
      requestId: uid(),

      values: {
        name: c?.name || '',
        phone: c?.phone || '',
        area: c?.area || '',
        address: c?.address || '',
        ro_brand: c?.ro_brand || '',
        model: c?.model || '',
        customer_type: c?.customer_type || '',
        installation_date: day(c?.installation_date),
        warranty_start_date: day(c?.warranty_start_date),
        warranty_expiry_date: day(c?.warranty_expiry_date),
        next_service_date: day(c?.next_service_date),
        notes: c?.notes || ''
      }
    });
  }


  function startBooking(b = null) {
    setError('');
    setMessage('');

    setForm({
      kind: 'booking',
      id: b?.id || null,
      requestId: uid(),

      values: {
        customer_id: b?.customer_id || '',
        technician_id: b?.technician_id || '',
        work_type: b?.work_type || 'One-time Service',
        booking_source: b?.booking_source || 'Phone',
        booking_date: day(b?.booking_date) || today(),
        scheduled_date: day(b?.scheduled_date) || today(),
        service_status: b?.service_status || 'pending',
        service_charge: b?.service_charge ?? 0,
        notes: b?.notes || ''
      }
    });
  }


  function startPayment(kind, r) {
    setError('');
    setMessage('');

    setForm({
      kind: 'payment',
      target: kind,
      id: r.id,
      requestId: uid(),
      pending: number(r.pending_amount),

      values: {
        amount: number(r.pending_amount),
        method: 'Cash',
        reference: '',
        notes: ''
      }
    });
  }


  async function save(e) {
    e.preventDefault();

    if (!form || busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError('');
    setMessage('');

    try {
      const v = form.values;

      if (form.kind === 'customer') {

        const name = v.name.trim();
        const phone = v.phone.replace(/\D/g,'');

        if (!name || !/^\d{10}$/.test(phone)) {
          throw new Error(
            'ग्राहकाचे नाव आणि 10 अंकी मोबाईल नंबर टाका.'
          );
        }

        if(v.customer_type==='New Machine'&&!v.installation_date)throw new Error('Installation Date टाका.');
        const payload = {
          ...v,
          name,
          phone,
          installation_date:
            v.installation_date || null,

          warranty_start_date:
            v.warranty_start_date || null,

          warranty_expiry_date:
            v.warranty_expiry_date || null,

          next_service_date:
            v.next_service_date || null
        };

        if (!payload.customer_type) {
          delete payload.customer_type;
        }

        const request = form.id
          ? supabase
              .from('customers')
              .update(payload)
              .eq('id', form.id)
          : supabase
              .from('customers')
              .insert({
                ...payload,
                id: form.requestId
              });

        const { error } = await request
          .select('id')
          .single();

        if (error) throw error;

      } else if (form.kind === 'booking') {

        const {cancellation_reason,...bookingData}=v;
        const originalBooking=data?.bookings?.find(b=>String(b.id)===String(form.id));
        if(bookingData.service_status==='cancelled'&&originalBooking?.service_status!=='cancelled')
          bookingData.notes=addCancellationNote(bookingData.notes,cancellation_reason);
        const { error } = await supabase.rpc(
          'crm_staff_save_booking',
          {
            p_booking_id: form.id,
            p_data: bookingData,
            p_request_id: form.requestId
          }
        );

        if (error) throw error;

      } else if (form.kind === 'payment') {

        const amount = Number(v.amount);

        if (
          !Number.isFinite(amount) ||
          amount <= 0 ||
          amount > form.pending
        ) {
          throw new Error(
            'योग्य पेमेंट रक्कम टाका.'
          );
        }

        const { error } = await supabase.rpc(
          'crm_staff_receive_payment',
          {
            p_booking_id:
              form.target === 'booking'
                ? form.id : null,

            p_amc_id:
              form.target === 'amc'
                ? form.id : null,

            p_amount: amount,
            p_method: v.method,
            p_reference: v.reference || null,
            p_notes: v.notes || null,
            p_request_id: form.requestId
          }
        );

        if (error) throw error;
      }

      setForm(null);
      setMessage('माहिती यशस्वीपणे सेव्ह झाली.');
      await load();

    } catch (e) {
      setError(
        (e.message || 'Save failed') +
        ' — पेमेंट किंवा नवीन Booking पुन्हा करण्याआधी नोंद तपासा.'
      );

    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }


  const nav = [
    ['Dashboard','डॅशबोर्ड'],
    ['Customers','ग्राहक'],
    ['Bookings','सेवा बुकिंग'],
    ['History','सेवा इतिहास'],
    ['AMC','AMC आणि Warranty'],
    ['Payment','ग्राहक पेमेंट'],
    ['Wholesale','होलसेल / Stock Tally'],
    ['Technicians','Technicians']
  ];


  const customers = data?.customers || [];
  const bookings = data?.bookings || [];
  const technicians = data?.technicians || [];
  const amcs = data?.amcs || [];
  const history = data?.history || [];
  const reminderDays = data?.reminders?.service_days ?? 15;

  const findCustomer = id =>
    customers.find(c =>
      String(c.id) === String(id)
    );

  const customerName = id =>
    findCustomer(id)?.name || 'Unknown';

  const techName = id =>
    technicians.find(t =>
      String(t.id) === String(id)
    )?.technician_name || 'Not Assigned';

  const matches = (...values) =>
    values.join(' ').toLowerCase()
      .includes(query.toLowerCase().trim());

  const customerMatches = id => {
    const c = findCustomer(id);
    return matches(c?.name, c?.phone, c?.area);
  };

  const open = bookings.filter(b =>
    openStatus(b.service_status)
  );

  const todayJobs = open.filter(b =>
    day(b.scheduled_date) === today()
  );

  const lateJobs = open.filter(b =>
    day(b.scheduled_date) &&
    day(b.scheduled_date) < today()
  );

  const reminderToday = today();
  const serviceReminders = tab === 'Dashboard'
    ? buildServiceReminders(customers, bookings, history, reminderToday, reminderDays)
    : [];

  const types = Array.from(new Set([
    'New Machine',
    'AMC',
    'One-time Service',
    ...customers.map(c => c.customer_type).filter(Boolean)
  ]));

  const customerOptions = [
    ['', 'Select Customer'],
    ...customers.map(c => [
      c.id,
      c.name + ' - ' + (c.phone || '')
    ])
  ];

  const techOptions = [
    ['', 'Not Assigned'],
    ...technicians.map(t => [
      String(t.id),
      t.technician_name
    ])
  ];


  return (
    <div className="mwp-staff-root" style={{
      minHeight: '100vh',
      background: '#edf4fa',
      color: '#0f172a',
      fontFamily: 'Arial, sans-serif'
    }}>

      <style>{`
        .mwp-staff-cards{display:none}
        @media(max-width:700px){
          .mwp-staff-desktop{display:none}
          .mwp-staff-cards{display:grid;gap:12px;margin-top:12px}
          .mwp-staff-card{border:1px solid #dbe5ee;border-radius:12px;padding:14px;min-width:0;background:#fff}
          .mwp-staff-card-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:0}
          .mwp-staff-card-grid>div{min-width:0;overflow-wrap:anywhere}
          .mwp-staff-wide{grid-column:1/-1}
          .mwp-staff-card-grid dt{font-size:11px;color:#64748b;margin-bottom:5px}
          .mwp-staff-card-grid dd{font-size:14px;font-weight:600;margin:0}
          .mwp-staff-card-grid dd button{width:100%;min-height:44px}
          .mwp-staff-card-grid dd a{display:inline-flex;align-items:center;min-height:44px;padding:4px 8px}
          .mwp-staff-stats{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important}
          .mwp-staff-stats>div{padding:12px!important;margin-bottom:0!important;min-width:0;overflow-wrap:anywhere}
          .mwp-staff-stats h2{margin:8px 0 0}
          .mwp-staff-quick{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important}
          .mwp-staff-quick button{min-height:44px}
          .mwp-staff-quick button:last-child{grid-column:1/-1}
          .mwp-staff-root input,.mwp-staff-root select,.mwp-staff-root textarea{min-width:0;max-width:100%;box-sizing:border-box;font-size:16px}
          .mwp-staff-root label{min-width:0}
        }
      `}</style>

      <header style={{
        background: '#075985',
        color: 'white',
        padding: '16px 20px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 10,
        flexWrap: 'wrap'
      }}>

        <div className="mwp-workspace-brand">
        <div>
          <strong style={{ fontSize: 19 }}>
            Modern Water Purifier
          </strong>

          <div style={{
            fontSize: 12,
            marginTop: 5
          }}>
            Staff Workspace
          </div>
        </div></div>

        <button type="button" style={secondary} disabled={busy} onClick={onRefreshApp}>↻ App Refresh / ॲप अपडेट</button>
        <button
          style={secondary}
          disabled={busy}
          onClick={onLogout}
        >
          Logout / लॉगआउट
        </button>

      </header>


      <nav style={{
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap',
        padding: 14,
        background: '#fff',
        borderBottom: '1px solid #dbe5ee'
      }}>
        {nav.map(([key, label]) => (
          <button
            key={key}
            disabled={busy}
            style={tab === key ? btn : secondary}
            onClick={() => changeTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>


      <main style={{
        maxWidth: 1250,
        margin: 'auto',
        padding: 16
      }}>

        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 15,
          flexWrap: 'wrap',
          gap: 8
        }}>

          <h2 style={{ margin: 0 }}>
            {nav.find(n => n[0] === tab)?.[1]}
          </h2>

          <button
            style={secondary}
            disabled={loading || busy}
            onClick={load}
          >
            Refresh
          </button>

        </div>

        {message && (
          <p style={{
            color: '#15803d',
            fontWeight: 600
          }}>
            {message}
          </p>
        )}

        {error && (
          <p style={{ color: '#b91c1c' }}>
            {error}
          </p>
        )}

        {loadError && (
          <p style={{ color: '#b91c1c' }}>
            {loadError}
          </p>
        )}

        {loading && (
          <p>माहिती लोड होत आहे...</p>
        )}


        {data && !loading && (
          <>

            {tab === 'Wholesale' && <TradePanel supabase={supabase}/>}
            {tab === 'Dashboard' && (
              <>

                <div className="mwp-staff-stats" style={grid}>
                  {[
                    ['एकूण ग्राहक', customers.length],
                    ['आजची बाकी कामे', todayJobs.length],
                    ['एकूण बाकी कामे', open.length],
                    ['तारीख उलटलेली कामे', lateJobs.length]
                  ].map(([label, count]) => (
                    <div key={label} style={box}>
                      <div style={{ color: '#475569' }}>
                        {label}
                      </div>

                      <h2 style={{ color: '#0284c7' }}>
                        {count}
                      </h2>
                    </div>
                  ))}
                </div>


                <section style={box}>
                  <h3>Quick Actions</h3>

                  <div className="mwp-staff-quick" style={grid}>
                    <button style={btn}
                      onClick={() => {
                        changeTab('Customers');
                        startCustomer();
                      }}>
                      + New Customer
                    </button>

                    <button style={btn}
                      onClick={() => {
                        changeTab('Bookings');
                        startBooking();
                      }}>
                      + New Booking
                    </button>

                    <button style={btn}
                      onClick={() => changeTab('Payment')}>
                      Receive Payment
                    </button>
                  </div>
                </section>


                <section style={box}>
                  <h3>Service Reminders - पुढील {reminderDays} दिवस ({serviceReminders.length})</h3>
                  <Table resetKey={query}
                    headers={['Customer','Area','Service Date','Status','Contact']}
                    rows={serviceReminders.map(r => [
                      r.name,
                      r.area || '—',
                      dateText(r.date),
                      <span style={{
                        color: r.date < reminderToday ? '#dc2626' :
                          r.date === reminderToday ? '#b45309' : '#15803d',
                        fontWeight: 600
                      }}>
                        {r.date < reminderToday ? 'Overdue' :
                          r.date === reminderToday ? 'Today' : 'Upcoming'}
                        {r.alreadyBooked ? ' / Booked' :
                          r.hasOpenBooking ? ' / Open booking (other date)' : ''}
                      </span>,
                      <ReminderContact customer={r}/>
                    ])}
                  />
                  <p style={{ fontSize: 12, color: '#475569' }}>
                    WhatsApp मेसेज तपासून स्वतः Send करा.
                  </p>
                </section>


                <section style={box}>
                  <h3>आजची कामे</h3>

                  <Table resetKey={query}
                    headers={[
                      'Customer','Service','Technician'
                    ]}
                    rows={todayJobs.map(b => [
                      customerName(b.customer_id),
                      b.work_type,
                      techName(b.technician_id)
                    ])}
                  />
                </section>

              </>
            )}


            {['Customers','Bookings','History','AMC']
              .includes(tab) && (
              <input
                style={{
                  ...inputStyle,
                  marginBottom: 14
                }}
                placeholder="ग्राहक नाव / फोन / एरिया शोधा..."
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            )}


            {tab === 'Customers' && (
              <section style={box}>

                <button
                  style={btn}
                  disabled={busy}
                  onClick={() => startCustomer()}
                >
                  + New Customer
                </button>

                <ServiceCardImport supabase={supabase} role="staff" customers={customers}/>

                <Table resetKey={query}
                  headers={[
                    'Name','Phone','Area','Type','Action'
                  ]}

                  rows={customers.filter(c =>
                    matches(c.name,c.phone,c.area)
                  ).map(c => [
                    c.name,
                    c.phone,
                    c.area,
                    c.customer_type,

                    <button
                      style={secondary}
                      disabled={busy}
                      onClick={() => startCustomer(c)}
                    >
                      Edit
                    </button>
                  ])}
                />

              </section>
            )}


            {tab === 'Bookings' && (
              <section style={box}>
                {billBooking&&<div id="staff-bill-photo"><BillPhotoPanel key={billBooking.id} supabase={supabase} bookingId={billBooking.id} canUpload={billBooking.service_status!=='cancelled'} onClose={()=>setBillBooking(null)}/>{billBooking.service_status==='in_progress'&&<BookingOtp key={'close-'+billBooking.id} supabase={supabase} bookingId={billBooking.id} booking={billBooking} mode="verify" onCompleted={async()=>{setBillBooking(null);setMessage('Call Close यशस्वी!');await load();}}/>}</div>}

                <button
                  style={btn}
                  disabled={busy}
                  onClick={() => startBooking()}
                >
                  + New Booking
                </button>

                <Table resetKey={query}
                  headers={[
                    'ID','Customer','Work','Date',
                    'Technician','Status','Action'
                  ]}

                  rows={bookings.filter(b =>
                    customerMatches(b.customer_id)
                  ).slice().reverse().map(b => [
                    b.id,
                    customerName(b.customer_id),
                    b.work_type,
                    dateText(b.scheduled_date),
                    techName(b.technician_id),
                    b.service_status,

                    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                    {openStatus(b.service_status) ? (
                      <button style={secondary} disabled={busy} onClick={()=>startBooking(b)}>Edit</button>
                    ) : <span>Locked</span>}
                    <button type="button" style={secondary} disabled={busy} onClick={()=>openBillPhoto(b)}>{b.service_status==='in_progress'?'Bill / Stock / Call Close':'Bill Photo / बिल प्रत'}</button>
                    <BookingConfirmation booking={b} customer={findCustomer(b.customer_id)} technician={technicians.find(t=>String(t.id)===String(b.technician_id))} disabled={busy}/>
                    </div>
                  ])}
                />

              </section>
            )}


            {tab === 'History' && (
              <section style={box}>
                {billBooking&&<div id="staff-bill-photo"><BillPhotoPanel key={billBooking.id} supabase={supabase} bookingId={billBooking.id} canUpload={billBooking.service_status!=='cancelled'} onClose={()=>setBillBooking(null)}/></div>}

                <Table resetKey={query}
                  headers={[
                    'Customer','Service Date','Work',
                    'Technician','Work Done','Next Service','Bill Photo'
                  ]}

                  rows={history.filter(h =>
                    customerMatches(h.customer_id)
                  ).slice().reverse().map(h => [
                    customerName(h.customer_id),
                    dateText(h.service_date),
                    h.service_type,
                    h.technician_name,
                    h.work_done,
                    dateText(h.next_service_date),
                    h.booking_id?<button type="button" style={secondary} disabled={busy} onClick={()=>openBillPhoto({id:h.booking_id,service_status:'completed'})}>Bill Photo / बिल प्रत</button>:'—'
                  ])}
                />

              </section>
            )}


            {tab === 'AMC' && (
              <>
                <section style={box}>

                  <h3>AMC Records</h3>

                  <Table resetKey={query}
                    headers={[
                      'Customer','Start','Expiry','Status',
                      'Total Services','Remaining'
                    ]}

                    rows={amcs.filter(a =>
                      customerMatches(a.customer_id) &&
                      String(a.contract_type)
                        .toUpperCase() === 'AMC'
                    ).map(a => {

                      const completed = bookings.filter(b =>
                        String(b.amc_contract_id) ===
                          String(a.id) &&
                        b.service_status === 'completed'
                      ).length;

                      return [
                        customerName(a.customer_id),
                        dateText(a.start_date),
                        dateText(a.end_date),

                        day(a.end_date) < today()
                          ? 'Expired'
                          : day(a.start_date) > today()
                            ? 'Upcoming' : 'Active',

                        a.included_services,

                        Math.max(
                          0,
                          number(a.included_services) -
                          completed
                        )
                      ];
                    })}
                  />

                </section>


                <section style={box}>
                  <h3>Warranty Records</h3>

                  <Table resetKey={query}
                    headers={[
                      'Customer','Model','Warranty Expiry'
                    ]}

                    rows={customers.filter(c =>
                      c.warranty_expiry_date &&
                      customerMatches(c.id)
                    ).map(c => [
                      c.name,
                      c.model,
                      dateText(c.warranty_expiry_date)
                    ])}
                  />
                </section>
              </>
            )}


            {tab === 'Payment' && (
              <section style={box}>

                <h3>ग्राहकाचे पेमेंट जमा करा</h3>

                <Field
                  label="Customer"
                  value={customerId}
                  change={v => {
                    if (!busy) {
                      setCustomerId(v);
                      setForm(null);
                    }
                  }}
                  options={customerOptions}
                />

                {customerId && (
                  <Table resetKey={query}
                    headers={[
                      'Type','Total','Paid',
                      'Pending','Due Date','Action'
                    ]}

                    rows={[

                      ...bookings.filter(b =>
                        String(b.customer_id) === customerId &&
                        b.service_status !== 'cancelled' &&
                        number(b.pending_amount) > 0
                      ).map(b => [
                        b.work_type + ' #' + b.id,
                        money(b.service_charge),
                        money(b.paid_amount),
                        money(b.pending_amount),
                        dateText(b.payment_due_date),

                        <button
                          style={btn}
                          disabled={busy}
                          onClick={() =>
                            startPayment('booking',b)
                          }
                        >
                          Receive
                        </button>
                      ]),

                      ...amcs.filter(a =>
                        String(a.customer_id) === customerId &&
                        String(a.contract_type)
                          .toUpperCase() === 'AMC' &&
                        number(a.pending_amount) > 0
                      ).map(a => [
                        'AMC #' + a.id,
                        money(a.amount),
                        money(a.paid_amount),
                        money(a.pending_amount),
                        dateText(a.payment_due_date),

                        <button
                          style={btn}
                          disabled={busy}
                          onClick={() =>
                            startPayment('amc',a)
                          }
                        >
                          Receive
                        </button>
                      ])

                    ]}
                  />
                )}

              </section>
            )}


            {tab === 'Technicians' && (
              <section style={box}>

                <Table resetKey={query}
                  headers={[
                    'Technician','Phone','Status'
                  ]}

                  rows={technicians.map(t => [
                    t.technician_name,
                    t.phone_number,
                    t.status
                  ])}
                />

              </section>
            )}


            {form && (
              <section ref={formPanelRef} style={{
                ...box,
                scrollMarginTop: 12,
                border: '2px solid #0284c7'
              }}>

                <h3 tabIndex={-1} ref={formHeadingRef}>
                  {form.kind === 'customer'
                    ? 'Customer Details'
                    : form.kind === 'booking'
                      ? 'Booking Details'
                      : 'Receive Payment'}
                </h3>


                <form onSubmit={save}>

                  <fieldset disabled={busy} style={{
                    border: 0,
                    padding: 0,
                    margin: 0,
                    minWidth: 0
                  }}>

                    <div style={grid}>

                      {form.kind === 'customer' && (
                        <>

                          {[
                            ['name','Customer Name'],
                            ['phone','Mobile Number'],
                            ['area','Area'],
                            ['address','Address'],
                            ['ro_brand','RO Brand'],
                            ['model','Model']
                          ].map(([key,label]) => (
                            <Field
                              key={key}
                              label={label}
                              value={form.values[key]}
                              required={
                                key === 'name' ||
                                key === 'phone'
                              }
                              change={v => patch(key,v)}
                            />
                          ))}

                          <Field
                            label="Customer Type"
                            value={form.values.customer_type}
                            options={[
                              ['', 'Select Type'],
                              ...types.map(t => [t,t])
                            ]}
                            change={v =>
                              patch('customer_type',v)
                            }
                          />

                          {[
                            ['installation_date','Installation Date'],
                            ['warranty_start_date','Warranty Start'],
                            ['warranty_expiry_date','Warranty Expiry'],
                            ['next_service_date','Next Service']
                          ].map(([key,label]) => (
                            <Field
                              key={key}
                              label={label}
                              type="date"
                              required={key==='installation_date'&&form.values.customer_type==='New Machine'}
                              readOnly={['warranty_start_date','warranty_expiry_date'].includes(key)&&form.values.customer_type==='New Machine'&&form.originalType!=='New Machine'}
                              value={form.values[key]}
                              change={v => patch(key,v)}
                            />
                          ))}

                        </>
                      )}


                      {form.kind === 'booking' && (
                        <>

                          <Field
                            label="Customer"
                            value={form.values.customer_id}
                            options={customerOptions}
                            required
                            change={v =>
                              patch('customer_id',v)
                            }
                          />

                          {!form.id&&!form.values.customer_id&&<QuickBookingCustomer supabase={supabase} customers={customers} busy={busy} onBusy={v=>{busyRef.current=v;setBusy(v);}} onChoose={c=>{
                            setData(prev=>({...prev,customers:prev.customers.some(x=>String(x.id)===String(c.id))?prev.customers:[...prev.customers,c]}));
                            patch('customer_id',String(c.id));
                          }}/>}
                          <Field
                            label="Work Type"
                            value={form.values.work_type}
                            options={workTypes.map(t => [t,t])}
                            change={v => patch('work_type',v)}
                          />

                          <Field
                            label="Booking Source"
                            value={form.values.booking_source}
                            options={Array.from(new Set([
                              'Phone','WhatsApp',
                              'Walk-in','Other',
                              form.values.booking_source
                            ])).map(t => [t,t])}
                            change={v => patch('booking_source',v)}
                          />

                          <Field
                            label="Booking Date"
                            type="date"
                            required
                            value={form.values.booking_date}
                            change={v => patch('booking_date',v)}
                          />

                          <Field
                            label="Service Date"
                            type="date"
                            required
                            value={form.values.scheduled_date}
                            change={v => patch('scheduled_date',v)}
                          />

                          <Field
                            label="Technician"
                            value={form.values.technician_id}
                            options={techOptions}
                            change={v => patch('technician_id',v)}
                          />

                          <Field
                            label="Booking Status"
                            value={form.values.service_status}
                            options={[
                              ['pending','Pending'],
                              ['in_progress','In Progress'],
                              
                              ['cancelled','Cancelled']
                            ]}
                            change={v => patch('service_status',v)}
                          />

                          {form.values.service_status==='cancelled'&&<Field label="Cancellation reason / रद्द करण्याचे कारण" type="textarea" required value={form.values.cancellation_reason||''} change={v=>patch('cancellation_reason',v)}/>}
                          <Field
                            label="Service Charge (₹)"
                            type="number"
                            required
                            value={form.values.service_charge}
                            change={v => patch('service_charge',v)}
                          />
                          {form.id&&<div style={{gridColumn:'1/-1'}}><BillPhotoPanel key={form.id} supabase={supabase} bookingId={form.id}/></div>}

                        </>
                      )}


                      {form.kind === 'payment' && (
                        <>

                          <div style={box}>
                            बाकी रक्कम:
                            <h2>{money(form.pending)}</h2>
                          </div>

                          <Field
                            label="Amount (₹)"
                            type="number"
                            required
                            value={form.values.amount}
                            change={v => patch('amount',v)}
                          />

                          <Field
                            label="Payment Method"
                            value={form.values.method}
                            options={[
                              'Cash','UPI','Bank Transfer',
                              'Card','Other'
                            ].map(t => [t,t])}
                            change={v => patch('method',v)}
                          />

                          <Field
                            label="Reference Number"
                            value={form.values.reference}
                            change={v => patch('reference',v)}
                          />

                        </>
                      )}

                    </div>


                    <div style={{ marginTop: 12 }}>
                      <Field
                        label="Notes"
                        type="textarea"
                        value={form.values.notes}
                        change={v => patch('notes',v)}
                      />
                    </div>


                    <div style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      gap: 10,
                      marginTop: 16
                    }}>

                      <button
                        type="button"
                        style={secondary}
                        disabled={busy}
                        onClick={() => {
                          setForm(null);
                          setError('');
                        }}
                      >
                        Cancel
                      </button>

                      <button
                        type="submit"
                        style={btn}
                        disabled={busy}
                      >
                        {busy ? 'Saving...' : 'Save Record'}
                      </button>

                    </div>

                  </fieldset>

                </form>

                {error && (
                  <p style={{ color: '#b91c1c' }}>
                    {error}
                  </p>
                )}

              </section>
            )}

          </>
        )}

        <footer style={{
          color: '#64748b',
          fontSize: 12,
          textAlign: 'center',
          marginTop: 25
        }}>
          © 2026 Modern Water Purifier
        </footer>

      </main>
    </div>
  );
}

