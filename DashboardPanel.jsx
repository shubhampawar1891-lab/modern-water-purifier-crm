import {usePagination,Pagination} from './Pagination.jsx';
import React, { useState, useEffect } from 'react';
import {fetchReminderSettings} from './ReminderSettings.jsx';
import {buildServiceReminders,historicalActiveAmcs} from './serviceReminders.mjs';

const today = () =>
  new Date(Date.now() + 19800000)
    .toISOString().slice(0, 10);

const addDays = (date, days) => {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const money = n =>
  '₹' + Number(n || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2
  });

const dateText = d =>
  d ? d.slice(0, 10).split('-').reverse().join('-') : '—';

const num = n => Math.round(Number(n || 0) * 100);

const total = rows =>
  rows.reduce((s, r) => s + num(r.amount), 0) / 100;

const day = d => d ? String(d).slice(0, 10) : '';

const box = {
  border: '1px solid #dbe5ee',
  borderRadius: 12,
  padding: 16,
  background: '#f8fafc'
};

const grid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))',
  gap: 12,
  marginBottom: 20
};

const cell = {
  padding: 12,
  textAlign: 'left',
  borderBottom: '1px solid #e2e8f0'
};

function Card({ label, value, color = '#075985' }) {
  return (
    <div className="mwp-smart-card" style={box}>
      <div style={{ color: '#475569', fontSize: 13 }}>
        {label}
      </div>
      <div style={{
        fontSize: 25,
        fontWeight: 700,
        color,
        marginTop: 6
      }}>
        {value}
      </div>
    </div>
  );
}

function Table({ title, headers, rows, empty }) {
  const pages=usePagination(rows,title);
  return (
    <section style={{ ...box, marginBottom: 18 }}>
      <h3 style={{ marginTop: 0 }}>{title} ({rows.length})</h3>
      <div style={{ overflow: 'auto', maxHeight: 420 }}>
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
                  <td key={j} style={cell}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p style={{ color: '#64748b' }}>{empty}</p>
        )}
      </div>
      <Pagination data={pages}/>
    </section>
  );
}

async function readAll(supabase, table, columns, match = null) {
  let rows = [];
  let from = 0;
  const size = 500;

  while (true) {
    let query = supabase.from(table).select(columns);
    if(match) query=query.eq(...match);
    const { data, error } = await query
      .order('id', { ascending: true })
      .range(from, from + size - 1);

    if (error) throw error;

    rows = rows.concat(data || []);

    if (!data || data.length < size) break;

    from += size;
  }

  return rows;
}

export default function DashboardPanel({ supabase, onOpenCustomer }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');

    try {
      const [
        customers,
        bookings,
        amcs,
        technicians,
        payments,
        expenses,
        history, reminders, historicalResult
      ] = await Promise.all([
        readAll(supabase, 'customers',
          'id,name,phone,area,warranty_expiry_date,next_service_date,last_service_date,customer_status'),

        readAll(supabase, 'bookings',
          'id,customer_id,technician_id,work_type,scheduled_date,service_status,completed_date,amc_contract_id,service_charge,paid_amount,payment_due_date,payment_followup_date'),

        readAll(supabase, 'amc_contracts',
          'id,customer_id,contract_type,start_date,end_date,included_services,amount,paid_amount,payment_due_date,payment_followup_date'),

        readAll(supabase, 'technicians',
          'id,technician_name'),

        readAll(supabase, 'payments',
          'id,amount,payment_date'),

        readAll(supabase, 'expenses',
          'id,amount,expense_date'),

        readAll(supabase, 'service_history',
          'id,customer_id,service_date,next_service_date,service_type'),
        fetchReminderSettings(supabase),
        readAll(supabase,'crm_service_card_imports','customer_id,status,coverage:card_data->coverage',['status','imported'])
          .then(cards=>({cards,error:null})).catch(()=>({cards:[],error:'जुन्या AMC नोंदी लोड झाल्या नाहीत. Dashboard Refresh करा.'}))
      ]);

      setData({
        customers, bookings, amcs, technicians,
        payments, expenses, history, reminders, historicalResult
      });

    } catch (e) {
      setError(e.message || 'Dashboard load failed');
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [supabase]);

  if (loading) {
    return (
      <section className="panel">
        Dashboard लोड होत आहे...
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="panel">
        <p style={{ color: '#b91c1c' }}>{error}</p>
        <button onClick={load}>Retry</button>
      </section>
    );
  }

  const {
    customers, bookings, amcs, technicians,
    payments, expenses, history, reminders, historicalResult
  } = data;

  const now = today();
  const tomorrow = addDays(now, 1);
  const nextPayment = addDays(now, reminders.payment_days);
  const next7 = addDays(now, 7);
  const nextAMC = addDays(now, reminders.amc_days);
  const nextWarranty = addDays(now, reminders.warranty_days);
  const month = now.slice(0, 7);

  const customerMap = new Map(
    customers.map(c => [String(c.id), c])
  );

  const techMap = new Map(
    technicians.map(t => [String(t.id), t.technician_name])
  );

  const customerName = id =>
    customerMap.get(String(id))?.name || 'Unknown';

  const techName = id =>
    id ? techMap.get(String(id)) || 'Unknown' : 'Not Assigned';

  const status = b =>
    String(b.service_status || '').trim().toLowerCase();

  const open = bookings.filter(b =>
    ['pending', 'in_progress'].includes(status(b))
  );

  const todayJobs = open.filter(b =>
    day(b.scheduled_date) === now
  );

  const tomorrowJobs = open.filter(b =>
    day(b.scheduled_date) === tomorrow
  );

  const lateJobs = open.filter(b =>
    day(b.scheduled_date) && day(b.scheduled_date) < now
  );

  const completedToday = bookings.filter(b =>
    status(b) === 'completed' &&
    day(b.completed_date) === now
  );

  const pending = open.filter(b => status(b) === 'pending');

  const inProgress = open.filter(b =>
    status(b) === 'in_progress'
  );

  const upcomingJobs = open.filter(b =>
    day(b.scheduled_date) &&
    day(b.scheduled_date) <= next7
  ).sort((a, b) =>
    day(a.scheduled_date).localeCompare(day(b.scheduled_date))
  );

  const activeAmcs = amcs.filter(a =>
    String(a.contract_type).toUpperCase() === 'AMC' &&
    day(a.start_date) && day(a.start_date) <= now &&
    day(a.end_date) >= now
  );

  const archivedAmcs=historicalActiveAmcs(customers,amcs,historicalResult.cards,now);
  const allActiveHistorical=historicalActiveAmcs(customers,amcs,historicalResult.cards,now,false);
  const reminderAmcs=[...activeAmcs,...archivedAmcs];
  const expiringAmcs = reminderAmcs.filter(a =>
    day(a.end_date) <= nextAMC
  ).sort((a, b) =>
    day(a.end_date).localeCompare(day(b.end_date))
  );

  const expiringWarranty = customers.filter(c =>
    day(c.warranty_expiry_date) >= now &&
    day(c.warranty_expiry_date) <= nextWarranty
  ).sort((a, b) =>
    day(a.warranty_expiry_date).localeCompare(
      day(b.warranty_expiry_date)
    )
  );

  const incomeToday = total(payments.filter(p =>
    day(p.payment_date) === now
  ));

  const expenseToday = total(expenses.filter(e =>
    day(e.expense_date) === now
  ));

  const incomeMonth = total(payments.filter(p =>
    day(p.payment_date).startsWith(month) &&
    day(p.payment_date) <= now
  ));

  const expenseMonth = total(expenses.filter(e =>
    day(e.expense_date).startsWith(month) &&
    day(e.expense_date) <= now
  ));

  const dueRows = [
    ...bookings.filter(b =>
      status(b) !== 'cancelled'
    ).map(b => ({
      customer: b.customer_id,
      type: b.work_type + ' #' + b.id,
      pending: (num(b.service_charge) -
                num(b.paid_amount)) / 100,
      due: day(b.payment_due_date),
      followup: day(b.payment_followup_date)
    })),

    ...amcs.filter(a =>
      String(a.contract_type).toUpperCase() === 'AMC'
    ).map(a => ({
      customer: a.customer_id,
      type: 'AMC #' + a.id,
      pending: (num(a.amount) -
                num(a.paid_amount)) / 100,
      due: day(a.payment_due_date),
      followup: day(a.payment_followup_date)
    }))
  ].filter(r => r.pending > 0).map(r => {
    const reminder = [r.due, r.followup]
      .filter(Boolean).sort()[0] || '';

    const state =
      !reminder ? 'Date Not Set' :
      reminder < now ? 'Overdue' :
      reminder === now ? 'Due Today' :
      reminder <= nextPayment ? 'Upcoming' :
      'Scheduled';

    return { ...r, reminder, state };
  });

  const allDue = dueRows.reduce(
    (s, r) => s + num(r.pending), 0
  ) / 100;

  const overdue = dueRows.filter(r =>
    r.state === 'Overdue'
  );

  const dueToday = dueRows.filter(r =>
    r.state === 'Due Today'
  );

  const paymentAlerts = dueRows.filter(r =>
    ['Overdue', 'Due Today', 'Upcoming'].includes(r.state)
  ).sort((a, b) => a.reminder.localeCompare(b.reminder));

  const serviceReminders = buildServiceReminders(customers, bookings, history, now, reminders.service_days).flatMap(r=>{
    const coverage=activeAmcs.find(a=>String(a.customer_id)===String(r.id));
    if(!coverage){
      const old=allActiveHistorical.find(a=>String(a.customer_id)===String(r.id)&&r.date>=day(a.start_date)&&r.date<=day(a.end_date));
      return [old?{...r,oldFree:true}:r];
    }
    if(r.date<day(coverage.start_date)||r.date>day(coverage.end_date))return [r];
    const remaining=Number(coverage.included_services)-bookings.filter(b=>String(b.amc_contract_id)===String(coverage.id)&&status(b)==='completed').length;
    return remaining>0?[{...r,freeRemaining:remaining}]:[];
  });

  const techWork = new Map();

  open.forEach(b => {
    const key = String(b.technician_id || 'none');

    if (!techWork.has(key)) {
      techWork.set(key, {
        name: techName(b.technician_id),
        pending: 0,
        progress: 0
      });
    }

    const row = techWork.get(key);

    if (status(b) === 'pending') row.pending++;
    if (status(b) === 'in_progress') row.progress++;
  });

  return (
    <section className="panel mwp-smart-dashboard">

      <div className="mwp-smart-heading" style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10,
        marginBottom: 18
      }}>
        <div>
          <h2 style={{ margin: 0 }}>Smart Dashboard</h2>
          <p style={{ color: '#64748b' }}>
            आजची तारीख: {dateText(now)}
          </p>
        </div>

        <button onClick={load} style={{
          padding: '10px 18px',
          border: 0,
          borderRadius: 8,
          background: '#0284c7',
          color: 'white',
          cursor: 'pointer'
        }}>
          Refresh Dashboard
        </button>
      </div>

      <h3>आजचे काम / Service Overview</h3>

      <div style={grid}>
        <Card label="एकूण ग्राहक" value={customers.length}/>
        <Card label="आजची बाकी कामे" value={todayJobs.length}/>
        <Card label="उद्याची कामे" value={tomorrowJobs.length}/>
        <Card label="तारीख उलटलेली कामे"
          value={lateJobs.length} color="#b91c1c"/>
        <Card label="Pending Bookings" value={pending.length}/>
        <Card label="In Progress" value={inProgress.length}/>
        <Card label="आज पूर्ण झालेली कामे"
          value={completedToday.length} color="#15803d"/>
      </div>

      <h3>AMC & Warranty</h3>
      {historicalResult.error&&<p role="alert" style={{color:"#b91c1c"}}>{historicalResult.error}</p>}

      <div style={grid}>
        <Card label="Active AMC" value={activeAmcs.length+allActiveHistorical.length}/>
        <Card label={`AMC Expiring - ${reminders.amc_days} Days`}
          value={expiringAmcs.length} color="#b45309"/>
        <Card label={`Warranty Expiring - ${reminders.warranty_days} Days`}
          value={expiringWarranty.length} color="#b45309"/>
      </div>

      <h3>पेमेंट रिमाइंडर / Payment Alerts</h3>

      <div style={grid}>
        <Card label="एकूण येणे बाकी"
          value={money(allDue)} color="#b91c1c"/>
        <Card label="Overdue Reminders"
          value={overdue.length} color="#b91c1c"/>
        <Card label="आजचे Payment Follow-up"
          value={dueToday.length} color="#b45309"/>
      </div>

      <h3>आजचा हिशोब / Today</h3>

      <div style={grid}>
        <Card label="आजची जमा"
          value={money(incomeToday)} color="#15803d"/>
        <Card label="आजचा खर्च"
          value={money(expenseToday)} color="#b91c1c"/>
        <Card label="निव्वळ जमा - खर्च"
          value={money((num(incomeToday) -
            num(expenseToday)) / 100)}/>
      </div>

      <h3>या महिन्याचा हिशोब / This Month</h3>

      <div style={grid}>
        <Card label="महिन्याची जमा"
          value={money(incomeMonth)} color="#15803d"/>
        <Card label="महिन्याचा खर्च"
          value={money(expenseMonth)} color="#b91c1c"/>
        <Card label="निव्वळ जमा - खर्च"
          value={money((num(incomeMonth) -
            num(expenseMonth)) / 100)}/>
      </div>

      <Table
        title="Payment Follow-up"
        headers={['Customer','Type','Pending','Follow-up','Status']}
        rows={paymentAlerts.map(r => [
          customerName(r.customer),
          r.type,
          money(r.pending),
          dateText(r.reminder),
          r.state
        ])}
        empty="सध्या तातडीचे पेमेंट रिमाइंडर नाहीत."
      />

      <Table
        title="बाकी व पुढील 7 दिवसांच्या Bookings"
        headers={['Customer','Work','Service Date','Technician','Status']}
        rows={upcomingJobs.map(b => [
          customerName(b.customer_id),
          b.work_type,
          dateText(b.scheduled_date),
          techName(b.technician_id),
          status(b) === 'in_progress' ? 'In Progress' : 'Pending'
        ])}
        empty="कोणतीही नियोजित बाकी बुकिंग नाही."
      />

      <Table
  title={`Service Reminders - पुढील ${reminders.service_days} दिवस`}
  headers={['Customer','Area','Service Date','Status','Contact']}
  rows={serviceReminders.map(r => {
    const match = String(r.phone || '')
      .replace(/\D/g, '')
      .match(/^(?:91|0)?([6-9]\d{9})$/);

    const mobile = match ? '91' + match[1] : '';

    const message = encodeURIComponent(
      `नमस्कार ${r.name}, Modern Water Purifier कडून आपल्या RO सर्व्हिसची आठवण देत आहोत. सर्व्हिससाठी कृपया संपर्क साधा. धन्यवाद!`
    );

    return [
      onOpenCustomer?<button type="button" onClick={()=>onOpenCustomer(r.id)} aria-label={'Open service customer profile '+r.name} style={{border:0,background:'transparent',color:'#075985',fontWeight:700,textDecoration:'underline',minHeight:44,cursor:'pointer',textAlign:'left'}}>{r.name} ↗</button>:r.name,
      r.area || '-',
      dateText(r.date),
      <span style={{
        color: r.date < now ? '#dc2626' : '#15803d',
        fontWeight: 600
      }}>
        {r.date < now ? 'Overdue' :
         r.date === now ? 'Today' : 'Upcoming'}
        {r.alreadyBooked ? ' / Booked' : ''}
        {r.freeRemaining!=null?' · AMC Free Service ('+r.freeRemaining+' बाकी)':r.oldFree?' · AMC Service / जुना करार':''}
      </span>,
      mobile ? (
        <div style={{display:'flex', gap:12}}>
          <a href={`tel:+${mobile}`}>
            Call
          </a>
          <a
            href={`https://wa.me/${mobile}?text=${message}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{color:'#15803d', fontWeight:600}}
          >
            WhatsApp
          </a>
        </div>
      ) : 'Invalid Mobile'
    ];
  })}
  empty="सध्या सर्व्हिस रिमाइंडर नाहीत."
/>
      <Table
        title={`AMC Expiry - पुढील ${reminders.amc_days} दिवस`}
        headers={['Customer','Expiry Date','AMC Amount','Source']}
        rows={expiringAmcs.map(a => [
          onOpenCustomer&&customerMap.has(String(a.customer_id))?<button type="button" onClick={()=>onOpenCustomer(a.customer_id,a.end_date)} aria-label={'Open customer profile '+customerName(a.customer_id)} style={{border:0,background:'transparent',color:'#075985',fontWeight:700,textDecoration:'underline',padding:'8px 0',cursor:'pointer',minHeight:44,textAlign:'left'}}>{customerName(a.customer_id)} ↗</button>:customerName(a.customer_id),
          dateText(a.end_date),
          a.source==='historical'?'—':money(a.amount),
          a.source==='historical'?'Old Card / जुनी नोंद':'CRM'
        ])}
        empty={`पुढील ${reminders.amc_days} दिवसांत AMC संपत नाही.`}
      />

      <Table
        title={`Warranty Expiry - पुढील ${reminders.warranty_days} दिवस`}
        headers={['Customer','Area','Expiry Date']}
        rows={expiringWarranty.map(c => [
          onOpenCustomer?<button type="button" onClick={()=>onOpenCustomer(c.id)} aria-label={'Open warranty customer profile '+c.name} style={{border:0,background:'transparent',color:'#075985',fontWeight:700,textDecoration:'underline',padding:'8px 0',cursor:'pointer',minHeight:44,textAlign:'left'}}>{c.name} ↗</button>:c.name,
          c.area || '—',
          dateText(c.warranty_expiry_date)
        ])}
        empty={`पुढील ${reminders.warranty_days} दिवसांत Warranty संपत नाही.`}
      />

      <Table
        title="Technician Workload"
        headers={['Technician','Pending','In Progress','Total']}
        rows={Array.from(techWork.values()).map(t => [
          t.name,
          t.pending,
          t.progress,
          t.pending + t.progress
        ])}
        empty="Technician ची बाकी कामे नाहीत."
      />

    </section>
  );
}


