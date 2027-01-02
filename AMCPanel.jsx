import HistoricalCardRecords from './HistoricalCardRecords.jsx';
import React, { useState, useEffect, useCallback } from 'react';
import {fetchRules,addMonths} from './ServiceRules.jsx';
import {fetchReminderSettings} from './ReminderSettings.jsx';

const today = () =>
  new Date(Date.now() + 19800000).toISOString().slice(0, 10);

const dateText = d =>
  d ? d.slice(0, 10).split('-').reverse().join('-') : '—';

const money = n =>
  '₹' + Number(n || 0).toLocaleString('en-IN');

function addDays(date, days) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function annualEnd(date,months) {
  const next=addMonths(date,months);
  return next?addDays(next,-1):'';
}

function coverageStatus(start, end, days) {
  if (!end) return 'Unknown';
  if (start && start > today()) return 'Upcoming';
  if (end < today()) return 'Expired';
  if (end <= addDays(today(), days)) return 'Expiring Soon';
  return 'Active';
}

async function readAll(makeQuery) {
  let rows = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await makeQuery()
      .order('id')
      .range(offset, offset + 499);

    if (error) throw error;
    rows = rows.concat(data || []);
    if (!data || data.length < 500) return rows;
  }
}

const field = {
  width: '100%',
  boxSizing: 'border-box',
  padding: 11,
  border: '1px solid #cbd5e1',
  borderRadius: 8,
  background: '#fff',
  color: '#172b4d'
};

const grid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))',
  gap: 12
};

export default function AMCPanel({ supabase, renewal, onRenewalHandled, onChanged }) {
  const [customers, setCustomers] = useState([]);
  const [reminders,setReminders]=useState({amc_days:30,warranty_days:30});
  const [contracts, setContracts] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [tab, setTab] = useState('AMC');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const [c, a, b, rules] = await Promise.all([
        readAll(() => supabase.from('customers').select(
          'id,name,phone,area,warranty_start_date,warranty_expiry_date'
        )),
        readAll(() => supabase.from('amc_contracts')
          .select('*').eq('contract_type', 'AMC')),
        readAll(() => supabase.from('bookings')
          .select('id,amc_contract_id')
          .eq('service_status', 'completed')
          .not('amc_contract_id', 'is', null)),
        fetchReminderSettings(supabase)
      ]);

      setCustomers(c);
      setContracts(a);
      setBookings(b);
      setReminders(rules);
    } catch (e) {
      setError(e.message || 'Unable to load records');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load]);

  const customerOf = id =>
    customers.find(c => String(c.id) === String(id));

  const servicesUsed = id =>
    bookings.filter(b =>
      String(b.amc_contract_id) === String(id)
    ).length;

  const match = c =>
    [c?.name, c?.phone, c?.area]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase());

  async function newAMC(previous = null) {
    if(busy)return;
    setBusy(true);setError('');
    let rules;
    try{rules=await fetchRules(supabase);}catch(e){setError(e.message||'Unable to load AMC rules');return;}finally{setBusy(false);}
    const start = previous?.end_date >= today()
      ? addDays(previous.end_date, 1)
      : today();

    setError('');
    setMessage('');
    setTab('AMC');

    setForm({
      customer_id: previous?.customer_id || '',
      start_date: start,
      amount: previous?.amount ?? '',
      payment_status: 'Pending',
      notes: '',
      id: null,
      amc_months:rules.amc_months,
      included_services:rules.included_services,
      service_interval_months:rules.service_interval_months,
      contract_work_date:'',contract_work_done:'',contract_parts_changed:''
    });
  }

  useEffect(()=>{
    if(!renewal)return;
    newAMC(renewal).finally(()=>onRenewalHandled?.());
  },[renewal]);

  function editAMC(a) {
    setError('');
    setMessage('');

    setForm({
      id: a.id,
      customer_id: a.customer_id,
      start_date: a.start_date,
      end_date: a.end_date,
      included_services: a.included_services,
      amount: a.amount ?? '',
      payment_status: a.payment_status || 'Pending',
      notes: a.notes || '',
      contract_work_date:a.contract_work_date||'',contract_work_done:a.contract_work_done||'',contract_parts_changed:a.contract_parts_changed||''
    });
  }

  function change(key, value) {
    setForm(f => ({ ...f, [key]: value }));
  }

  const end = form
    ? (form.id ? form.end_date : annualEnd(form.start_date,form.amc_months))
    : '';

  async function save(e) {
    e.preventDefault();
    if (busy || loading || !form) return;

    setError('');
    setMessage('');

    const amount = Number(form.amount);

    if (!form.customer_id || !form.start_date || !end ||
        form.amount === '' ||
        !Number.isFinite(amount) || amount < 0) {
      setError('कृपया योग्य माहिती भरा.');
      return;
    }

    const workDone=String(form.contract_work_done||'').trim();
    const partsChanged=String(form.contract_parts_changed||'').trim();
    const workDate=form.contract_work_date||'';
    if(((workDone||partsChanged)&&!workDate)||(workDate&&workDate>today())||workDone.length>1500||partsChanged.length>1000){setError('AMC कामाची प्रत्यक्ष तारीख व तपशील तपासा.');return;}
    setBusy(true);

    try {
      const payment = {
        amount,
        payment_status: form.payment_status,
        notes: form.notes.trim(),
        contract_work_date:workDate||null,contract_work_done:workDone||null,contract_parts_changed:partsChanged||null
      };

      if (form.id) {
        const { error } = await supabase
          .from('amc_contracts')
          .update(payment)
          .eq('id', form.id)
          .select('id')
          .single();

        if (error) throw error;

      } else {
        const { data: customer, error: ce } = await supabase
          .from('customers')
          .select('id,warranty_expiry_date')
          .eq('id', form.customer_id)
          .single();

        if (ce) throw ce;

        if (customer.warranty_expiry_date &&
            customer.warranty_expiry_date >= form.start_date) {
          throw new Error(
            'Warranty संपल्यानंतर AMC सुरू करा.'
          );
        }

        const { data: overlap, error: oe } = await supabase
          .from('amc_contracts')
          .select('id')
          .eq('customer_id', form.customer_id)
          .eq('contract_type', 'AMC')
          .lte('start_date', end)
          .gte('end_date', form.start_date)
          .limit(1);

        if (oe) throw oe;

        const {data: archived,error: ae}=await supabase.from('crm_service_card_imports').select('coverage:card_data->coverage').eq('customer_id',form.customer_id).eq('status','imported');
        if(ae)throw ae;
        const oldOverlap=(archived||[]).some(r=>(Array.isArray(r.coverage)?r.coverage:[]).some(v=>v.type==='AMC'&&v.start&&v.end&&v.start<=end&&v.end>=form.start_date));
        if (overlap?.length||oldOverlap) {
          throw new Error(
            'या कालावधीत ग्राहकाचा AMC आधीच आहे.'
          );
        }

        const { error } = await supabase
          .from('amc_contracts')
          .insert({
            ...payment,
            customer_id: form.customer_id,
            contract_type: 'AMC',
            start_date: form.start_date,
            end_date: end,
            included_services: form.included_services
          })
          .select('id')
          .single();

        if (error) throw error;
      }

      setForm(null);
      setMessage('AMC माहिती यशस्वीपणे सेव्ह झाली.');
      await load();
      if(onChanged)await onChanged();

    } catch (e) {
      setError(e.message || 'AMC save failed');
    } finally {
      setBusy(false);
    }
  }

  const amcRows = contracts.map(a => ({
    ...a,
    customer: customerOf(a.customer_id),
    status: coverageStatus(a.start_date, a.end_date, reminders.amc_days)
  }));

  const warrantyRows = customers
    .filter(c => c.warranty_expiry_date)
    .map(c => ({
      id: c.id,
      customer: c,
      start_date: c.warranty_start_date,
      end_date: c.warranty_expiry_date,
      status: coverageStatus(
        c.warranty_start_date,
        c.warranty_expiry_date, reminders.warranty_days
      )
    }));

  const allRows = tab === 'AMC' ? amcRows : warrantyRows;

  const rows = allRows
    .filter(a => match(a.customer))
    .filter(a => filter === 'All' || a.status === filter)
    .sort((a, b) =>
      String(a.end_date || '').localeCompare(
        String(b.end_date || '')
      )
    );

  const colors = {
    Active: '#15803d',
    'Expiring Soon': '#c2410c',
    Expired: '#b91c1c',
    Upcoming: '#1d4ed8',
    Unknown: '#64748b'
  };

  const cell = {
    padding: '12px 10px',
    whiteSpace: 'nowrap',
    borderBottom: '1px solid #e2e8f0'
  };

  return (
    <section className="panel">
      <style>{`
        .mwp-coverage-mobile{display:none}
        @media(max-width:700px){
          .mwp-coverage-stats{grid-template-columns:repeat(2,minmax(0,1fr)) !important}
          .mwp-coverage-stats > div{padding:12px !important;min-width:0}
          .mwp-coverage-stats small{overflow-wrap:anywhere}
          .mwp-coverage-stats h2{margin:5px 0 0}
          .mwp-coverage-desktop{display:none}
          .mwp-coverage-mobile{display:grid;gap:12px}
          .mwp-coverage-card{border:1px solid #e1e8ef;border-radius:12px;padding:14px;background:#fff;min-width:0}
          .mwp-coverage-heading{display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:8px}
          .mwp-coverage-name{font-size:16px;line-height:1.35;overflow-wrap:anywhere;min-width:0}
          .mwp-coverage-status{font-size:13px;font-weight:600}
          .mwp-coverage-contact{font-size:13px;color:#475569;margin-top:6px;overflow-wrap:anywhere}
          .mwp-coverage-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}
          .mwp-coverage-grid dt{font-size:11px;color:#64748b;margin-bottom:4px}
          .mwp-coverage-grid dd{margin:0;font-size:13px;font-weight:600;overflow-wrap:anywhere}
          .mwp-coverage-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding-top:12px;border-top:1px solid #e7edf3}
          .mwp-coverage-actions button{min-height:44px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:#1b2c40;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
          .mwp-coverage-actions button:disabled{opacity:.5;cursor:default}
        }
      `}</style>
      <div style={{
        display: 'flex', alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10, flexWrap: 'wrap'
      }}>
        <h2 style={{ margin: 0 }}>AMC & Warranty</h2>
        <button className="primary"
          type="button"
          disabled={loading || busy}
          onClick={() => newAMC()}>
          + New AMC
        </button>
      </div>

      <HistoricalCardRecords supabase={supabase} mode="amc"/>
      <div style={{
        display: 'flex', gap: 8,
        flexWrap: 'wrap', margin: '18px 0'
      }}>
        {['AMC', 'Warranty'].map(t => (
          <button key={t} type="button"
            className={tab === t ? 'primary' : ''}
            onClick={() => {
              setTab(t);
              setFilter('All');
            }}>
            {t}
          </button>
        ))}

        <button type="button"
          onClick={load}
          disabled={loading || busy}>
          Refresh
        </button>
      </div>

      <div className="mwp-coverage-stats" style={grid}>
        {['Active', 'Expiring Soon', 'Expired', 'Upcoming']
          .map(s => (
            <div key={s} style={{
              padding: 16,
              border: '1px solid #dbeafe',
              borderRadius: 10,
              background: '#f8fafc',
              color: colors[s]
            }}>
              <small>{s}</small>
              <h2>{allRows.filter(a => a.status === s).length}</h2>
            </div>
          ))}
      </div>

      <div style={{ ...grid, margin: '18px 0' }}>
        <input
          style={field}
          placeholder="ग्राहक नाव / फोन / एरिया शोधा..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        <select style={field} value={filter}
          onChange={e => setFilter(e.target.value)}>
          {['All', 'Active', 'Expiring Soon',
            'Expired', 'Upcoming', 'Unknown'].map(s => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>

      {error && (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {error}
        </p>
      )}

      {message && (
        <p style={{ color: '#15803d' }}>{message}</p>
      )}

      {form && (
        <form onSubmit={save} style={{
          padding: 18,
          border: '1px solid #bfdbfe',
          borderRadius: 12,
          marginBottom: 20,
          background: '#f8fafc'
        }}>
          <h3>{form.id ? 'Edit AMC' : 'New / Renew AMC'}</h3>

          <div style={grid}>
            <label>
              ग्राहक / Customer
              <select style={field}
                required
                disabled={busy || !!form.id}
                value={form.customer_id}
                onChange={e => change(
                  'customer_id', e.target.value
                )}>
                <option value="">Select Customer</option>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} - {c.phone}
                  </option>
                ))}
              </select>
            </label>

            <label>
              AMC Start Date
              <input style={field}
                type="date" required
                min="2000-01-01" max="2098-12-31"
                disabled={busy || !!form.id}
                value={form.start_date || ''}
                onChange={e => change(
                  'start_date', e.target.value
                )}
              />
            </label>

            <label>
              AMC End Date
              <input style={field}
                value={dateText(end)} readOnly />
            </label>

            {!form.id&&<label>
              First Free Service / पहिली फ्री सर्व्हिस
              <input style={field} readOnly value={dateText(addMonths(form.start_date,form.service_interval_months)<=end?addMonths(form.start_date,form.service_interval_months):'')}/>
            </label>}
            <label>
              Included Services
              <input style={field} value={form.included_services} readOnly />
            </label>

            <label>
              AMC Amount (₹)
              <input style={field}
                type="number" min="0"
                step="0.01" required disabled={busy}
                value={form.amount}
                onChange={e => change(
                  'amount', e.target.value
                )}
              />
            </label>

            <label>
              Payment Status
              <select style={field}
                disabled={busy}
                value={form.payment_status}
                onChange={e => change(
                  'payment_status', e.target.value
                )}>
                <option>Pending</option>
                <option>Partial</option>
                <option>Paid</option>
              </select>
            </label>
          </div>

          <h4>AMC काम / Contract work (पहिली Free Service नाही)</h4>
          <p style={{fontSize:13}}>AMC घेताना किंवा Renew करताना प्रत्यक्ष केलेले काम लिहा. हे काम स्वतंत्र नोंद आहे; 1st आणि 2nd Free Service च्या गणनेत धरले जाणार नाही.</p>
          <div style={grid}>
            <label>AMC Work Date / कामाची तारीख<input style={field} type="date" max={today()} value={form.contract_work_date||''} onChange={e=>change('contract_work_date',e.target.value)} disabled={busy}/></label>
            <label>Work Done / काय काम केले<textarea style={field} maxLength={1500} rows={2} value={form.contract_work_done||''} onChange={e=>change('contract_work_done',e.target.value)} disabled={busy}/></label>
            <label>Parts Changed / बदललेले पार्ट्स<textarea style={field} maxLength={1000} rows={2} value={form.contract_parts_changed||''} onChange={e=>change('contract_parts_changed',e.target.value)} disabled={busy}/></label>
          </div>
          <label style={{
            display: 'block', marginTop: 12
          }}>
            Notes
            <textarea style={field}
              disabled={busy}
              value={form.notes}
              onChange={e => change(
                'notes', e.target.value
              )}
            />
          </label>

          <div style={{
            display: 'flex', gap: 10,
            justifyContent: 'flex-end', marginTop: 12
          }}>
            <button type="button" disabled={busy}
              onClick={() => setForm(null)}>
              Cancel
            </button>
            <button className="primary"
              disabled={busy || loading} type="submit">
              {busy ? 'Saving...' : 'Save AMC'}
            </button>
          </div>
        </form>
      )}

      {loading ? <p>Loading records...</p> : (
        <div>
          <div className="mwp-coverage-desktop" style={{ overflowX: 'auto' }}>
          <table style={{
            width: '100%',
            borderCollapse: 'collapse',
            textAlign: 'left'
          }}>
            <thead>
              <tr>
                {['Customer', 'Phone', 'Start Date',
                  'Expiry Date', 'Status'].map(h => (
                  <th style={cell} key={h}>{h}</th>
                ))}

                {tab === 'AMC' &&
                  ['Amount', 'Payment', 'Total Services',
                    'Completed', 'Remaining', 'Actions']
                    .map(h => (
                      <th style={cell} key={h}>{h}</th>
                    ))
                }
              </tr>
            </thead>

            <tbody>
              {rows.map(a => (
                <tr key={a.id}>
                  <td style={cell}>
                    <b>{a.customer?.name || 'Unknown'}</b>
                  </td>
                  <td style={cell}>
                    {a.customer?.phone || '—'}
                  </td>
                  <td style={cell}>{dateText(a.start_date)}</td>
                  <td style={cell}>{dateText(a.end_date)}</td>
                  <td style={{
                    ...cell, color: colors[a.status]
                  }}>
                    <b>{a.status}</b>
                  </td>

                  {tab === 'AMC' && (
                    <>
                      <td style={cell}>{money(a.amount)}</td>
                      <td style={cell}>
                        {a.payment_status || '—'}
                      </td>
                      <td style={cell}>{a.included_services}</td>
                      <td style={cell}>{servicesUsed(a.id)}</td>
                      <td style={cell}>
                        <b>{Math.max(
                          0,
                          a.included_services - servicesUsed(a.id)
                        )}</b>
                      </td>
                      <td style={cell}>
                        <div style={{
                          display: 'flex', gap: 6
                        }}>
                          <button type="button"
                            disabled={busy}
                            onClick={() => editAMC(a)}>
                            Edit
                          </button>
                          <button type="button"
                            disabled={busy}
                            onClick={() => newAMC(a)}>
                            Renew
                          </button>
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <div className="mwp-coverage-mobile" aria-label={tab + ' records'}>
            {rows.map(a => (
              <article className="mwp-coverage-card" key={a.id}>
                <div className="mwp-coverage-heading">
                  <strong className="mwp-coverage-name">{a.customer?.name || 'Unknown'}</strong>
                  <span className="mwp-coverage-status" style={{color:colors[a.status]}}>{a.status}</span>
                </div>
                <div className="mwp-coverage-contact">{a.customer?.phone || '—'}</div>
                {a.customer?.area && <div className="mwp-coverage-contact">{a.customer.area}</div>}
                <dl className="mwp-coverage-grid">
                  <div><dt>Start Date</dt><dd>{dateText(a.start_date)}</dd></div>
                  <div><dt>Expiry Date</dt><dd>{dateText(a.end_date)}</dd></div>
                  {tab === 'AMC' && (
                    <>
                      <div><dt>AMC Amount</dt><dd>{money(a.amount)}</dd></div>
                      <div><dt>Payment Status</dt><dd>{a.payment_status || '—'}</dd></div>
                      <div><dt>Total Services</dt><dd>{a.included_services}</dd></div>
                      <div><dt>Completed</dt><dd>{servicesUsed(a.id)}</dd></div>
                      <div><dt>Remaining</dt><dd>{Math.max(0, a.included_services - servicesUsed(a.id))}</dd></div>
                    </>
                  )}
                </dl>
                {tab === 'AMC' && (
                  <div className="mwp-coverage-actions">
                    <button type="button" disabled={busy} onClick={() => editAMC(a)}>Edit</button>
                    <button type="button" disabled={busy} onClick={() => newAMC(a)}>Renew</button>
                  </div>
                )}
              </article>
            ))}
          </div>

          {!rows.length && (
            <p style={{ padding: 15 }}>
              कोणतीही नोंद सापडली नाही.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
