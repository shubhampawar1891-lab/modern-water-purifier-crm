import React, {
  useState, useEffect, useCallback, useRef
} from 'react';
import {fetchReminderSettings} from './ReminderSettings.jsx';

const today = () =>
  new Date(Date.now() + 19800000).toISOString().slice(0,10);

const dateText = d =>
  d ? d.split('-').reverse().join('-') : '—';

const money = n =>
  '₹' + Number(n || 0).toLocaleString('en-IN');

const field = {
  width: '100%',
  boxSizing: 'border-box',
  padding: 10,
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

const cell = {
  padding: '12px 10px',
  whiteSpace: 'nowrap',
  borderBottom: '1px solid #e2e8f0'
};

const colors = {
  Overdue: '#b91c1c',
  'Due Today': '#c2410c',
  Upcoming: '#a16207',
  Scheduled: '#15803d',
  'Date Not Set': '#64748b'
};

function reminderStatus(due, followup, upcomingDays) {
  const dates = [due, followup].filter(Boolean).sort();

  if (!dates.length) return 'Date Not Set';

  const date = dates[0];

  const days = Math.round(
    (Date.parse(date) - Date.parse(today())) / 86400000
  );

  if (days < 0) return 'Overdue';
  if (days === 0) return 'Due Today';
  if (days <= upcomingDays) return 'Upcoming';

  return 'Scheduled';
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

function phoneNumber(phone) {
  const n = String(phone || '').replace(/\D/g, '');

  if (/^[6-9]\d{9}$/.test(n)) return '91' + n;
  if (/^91[6-9]\d{9}$/.test(n)) return n;

  return '';
}

export default function PaymentFollowupPanel({
  supabase, refreshKey
}) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const formRef = useRef(null);
  const savingRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setReady(false);
    setError('');

    try {
      const [customers, bookings, amc, reminders] =
        await Promise.all([
          readAll(() =>
            supabase.from('customers')
              .select('id,name,phone')
          ),

          readAll(() =>
            supabase.from('bookings').select(
              'id,customer_id,work_type,service_status,service_charge,paid_amount,payment_due_date,payment_followup_date,payment_followup_notes'
            )
          ),

          readAll(() =>
            supabase.from('amc_contracts').select(
              'id,customer_id,amount,paid_amount,payment_due_date,payment_followup_date,payment_followup_notes'
            ).eq('contract_type', 'AMC')
          ),
          fetchReminderSettings(supabase)
        ]);

      const customerOf = id =>
        customers.find(c => String(c.id) === String(id));

      const all = [
        ...bookings
          .filter(b => b.service_status !== 'cancelled')
          .map(b => ({
            ...b,
            key: 'B-' + b.id,
            table: 'bookings',
            label: b.work_type + ' #' + b.id,
            amount: Number(b.service_charge || 0)
          })),

        ...amc.map(a => ({
          ...a,
          key: 'A-' + a.id,
          table: 'amc_contracts',
          label: 'AMC #' + a.id,
          amount: Number(a.amount || 0)
        }))
      ].map(r => ({
        ...r,
        customer: customerOf(r.customer_id),

        pending: Math.round(
          (r.amount - Number(r.paid_amount || 0)) * 100
        ) / 100,

        status: reminderStatus(
          r.payment_due_date,
          r.payment_followup_date, reminders.payment_days
        )
      })).filter(r => r.pending > 0);

      setRows(all);
      setReady(true);

    } catch (e) {
      setError(e.message || 'Unable to load follow-ups');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  function openForm(r) {
    setError('');
    setMessage('');

    setForm({
      id: r.id,
      table: r.table,
      label: r.label,
      name: r.customer?.name || '',
      due: r.payment_due_date || '',
      followup: r.payment_followup_date || '',
      notes: r.payment_followup_notes || ''
    });
  }

  useEffect(() => {
    if (form) {
      formRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      });
    }
  }, [form?.id]);

  function change(key, value) {
    setForm(f => ({ ...f, [key]: value }));
  }

  async function save(e) {
    e.preventDefault();

    if (!form || !ready || savingRef.current) return;

    savingRef.current = true;
    setBusy(true);
    setError('');
    setMessage('');

    try {
      const { error } = await supabase
        .from(form.table)
        .update({
          payment_due_date: form.due || null,
          payment_followup_date: form.followup || null,
          payment_followup_notes: form.notes.trim()
        })
        .eq('id', form.id)
        .select('id')
        .single();

      if (error) throw error;

      setForm(null);
      setMessage('Follow-up माहिती सेव्ह झाली.');
      await load();

    } catch (e) {
      setError(e.message || 'Save failed');
    } finally {
      savingRef.current = false;
      setBusy(false);
    }
  }

  const statuses = [
    'Overdue', 'Due Today', 'Upcoming',
    'Scheduled', 'Date Not Set'
  ];

  const visible = rows
    .filter(r => filter === 'All' || r.status === filter)
    .filter(r => [
      r.customer?.name,
      r.customer?.phone,
      r.label,
      r.payment_followup_notes
    ].join(' ').toLowerCase().includes(
      search.trim().toLowerCase()
    ))
    .sort((a,b) =>
      statuses.indexOf(a.status) -
      statuses.indexOf(b.status)
    );

  function whatsappLink(r) {
    const number = phoneNumber(r.customer?.phone);

    if (!number) return '';

    const message =
      'नमस्कार ' + (r.customer?.name || '') +
      ', Modern Water Purifier कडून नम्र आठवण. ' +
      'आपले ' + money(r.pending) +
      ' पेमेंट बाकी आहे. ' +
      (r.payment_due_date
        ? 'पेमेंटची तारीख: ' +
          dateText(r.payment_due_date) + '. '
        : '') +
      'पेमेंट झाले असल्यास कृपया कळवावे. धन्यवाद.';

    return 'https://wa.me/' + number +
      '?text=' + encodeURIComponent(message);
  }

  return (
    <section style={{
      marginTop: 24,
      paddingTop: 18,
      borderTop: '1px solid #dbeafe'
    }}>
      <style>{`
        .mwp-follow-mobile{display:none}
        @media(max-width:700px){
          .mwp-follow-stats{grid-template-columns:repeat(2,minmax(0,1fr)) !important}
          .mwp-follow-stats > button{padding:12px !important;min-width:0;overflow-wrap:anywhere;white-space:normal}
          .mwp-follow-stats h2{margin:5px 0 0}
          .mwp-follow-desktop{display:none}
          .mwp-follow-mobile{display:grid;gap:12px}
          .mwp-follow-card{border:1px solid #e1e8ef;border-radius:12px;padding:14px;background:#fff;min-width:0}
          .mwp-follow-heading{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;overflow-wrap:anywhere}
          .mwp-follow-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}
          .mwp-follow-grid dt{font-size:11px;color:#64748b;margin-bottom:4px}
          .mwp-follow-grid dd{margin:0;font-size:13px;font-weight:600;overflow-wrap:anywhere}
          .mwp-follow-wide{grid-column:1/-1}
          .mwp-follow-actions{display:flex;flex-wrap:wrap;gap:8px;padding-top:12px;border-top:1px solid #e7edf3}
          .mwp-follow-actions button,.mwp-follow-actions a{min-height:44px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:#1b2c40;font:inherit;font-size:13px;font-weight:600;padding:8px;display:flex;align-items:center;justify-content:center;flex:1 1 auto;box-sizing:border-box}
        }
      `}</style>

      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10
      }}>
        <h2>Payment Follow-up / पेमेंट रिमाइंडर</h2>

        <button type="button"
          disabled={loading || busy}
          onClick={load}>
          Refresh
        </button>
      </div>

      <div className="mwp-follow-stats" style={grid}>
        {statuses.map(s => (
          <button type="button"
            key={s}
            onClick={() => setFilter(
              filter === s ? 'All' : s
            )}
            style={{
              padding: 14,
              textAlign: 'left',
              border: '1px solid #dbeafe',
              borderRadius: 10,
              background: filter === s
                ? '#dbeafe' : '#f8fafc',
              color: colors[s]
            }}>
            <small>{s}</small>
            <h2>
              {ready
                ? rows.filter(r => r.status === s).length
                : '—'}
            </h2>
          </button>
        ))}
      </div>

      <div style={{
        ...grid, margin: '18px 0'
      }}>
        <input style={field}
          placeholder="ग्राहक नाव / फोन शोधा..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        <select style={field}
          value={filter}
          onChange={e => setFilter(e.target.value)}>
          {['All', ...statuses].map(s => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>

      {error && (
        <p role="alert" style={{color:'#b91c1c'}}>
          {error}
        </p>
      )}

      {message && (
        <p style={{color:'#15803d'}}>{message}</p>
      )}

      {form && (
        <form ref={formRef}
          onSubmit={save}
          style={{
            padding: 16,
            background: '#f8fafc',
            border: '1px solid #bfdbfe',
            borderRadius: 12,
            marginBottom: 18
          }}>

          <h3>{form.name} - {form.label}</h3>

          <div style={grid}>
            <label>
              Payment Due Date
              <input style={field}
                type="date"
                min="2000-01-01"
                max="2099-12-31"
                disabled={busy}
                value={form.due}
                onChange={e => change(
                  'due', e.target.value
                )}
              />
            </label>

            <label>
              Next Follow-up Date
              <input style={field}
                type="date"
                min="2000-01-01"
                max="2099-12-31"
                disabled={busy}
                value={form.followup}
                onChange={e => change(
                  'followup', e.target.value
                )}
              />
            </label>
          </div>

          <label style={{
            display:'block', marginTop:12
          }}>
            Follow-up Notes
            <textarea style={field}
              disabled={busy}
              value={form.notes}
              onChange={e => change(
                'notes', e.target.value
              )}
            />
          </label>

          {error && (
            <p style={{color:'#b91c1c'}}>{error}</p>
          )}

          <div style={{
            display:'flex',
            justifyContent:'flex-end',
            gap:8
          }}>
            <button type="button"
              disabled={busy}
              onClick={() => setForm(null)}>
              Cancel
            </button>

            <button type="submit"
              className="primary"
              disabled={busy || !ready}>
              {busy ? 'Saving...' : 'Save Follow-up'}
            </button>
          </div>
        </form>
      )}

      {loading && <p>Loading reminders...</p>}

      {!loading && ready && (
        <div>
          <div className="mwp-follow-desktop" style={{overflowX:'auto'}}>
          <table style={{
            width:'100%',
            borderCollapse:'collapse',
            textAlign:'left'
          }}>
            <thead>
              <tr>
                {[
                  'Customer', 'Type', 'Pending',
                  'Due Date', 'Follow-up', 'Status',
                  'Notes', 'Actions'
                ].map(h => (
                  <th key={h} style={cell}>{h}</th>
                ))}
              </tr>
            </thead>

            <tbody>
              {visible.map(r => (
                <tr key={r.key}>
                  <td style={cell}>
                    <b>{r.customer?.name || 'Unknown'}</b>
                  </td>

                  <td style={cell}>{r.label}</td>

                  <td style={{
                    ...cell, color:'#c2410c'
                  }}>
                    <b>{money(r.pending)}</b>
                  </td>

                  <td style={cell}>
                    {dateText(r.payment_due_date)}
                  </td>

                  <td style={cell}>
                    {dateText(r.payment_followup_date)}
                  </td>

                  <td style={{
                    ...cell, color:colors[r.status]
                  }}>
                    <b>{r.status}</b>
                  </td>

                  <td style={{
                    ...cell,
                    whiteSpace:'normal',
                    minWidth:120
                  }}>
                    {r.payment_followup_notes || '—'}
                  </td>

                  <td style={cell}>
                    <div style={{
                      display:'flex',
                      alignItems:'center',
                      gap:10
                    }}>
                      <button type="button"
                        disabled={busy}
                        onClick={() => openForm(r)}>
                        Set Date
                      </button>

                      {phoneNumber(r.customer?.phone) && (
                        <>
                          <a href={
                            'tel:+' +
                            phoneNumber(r.customer.phone)
                          }>
                            Call
                          </a>

                          <a href={whatsappLink(r)}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{color:'#15803d'}}>
                            WhatsApp
                          </a>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <div className="mwp-follow-mobile">
            {visible.map(r => (
              <article className="mwp-follow-card" key={r.key}>
                <div className="mwp-follow-heading">
                  <strong>{r.customer?.name || 'Unknown'}</strong>
                  <b style={{color:colors[r.status]}}>{r.status}</b>
                </div>
                <dl className="mwp-follow-grid">
                  <div className="mwp-follow-wide"><dt>Type</dt><dd>{r.label}</dd></div>
                  <div><dt>Pending</dt><dd style={{color:'#c2410c'}}>{money(r.pending)}</dd></div>
                  <div><dt>Due Date</dt><dd>{dateText(r.payment_due_date)}</dd></div>
                  <div><dt>Follow-up</dt><dd>{dateText(r.payment_followup_date)}</dd></div>
                  <div className="mwp-follow-wide"><dt>Notes</dt><dd>{r.payment_followup_notes || '—'}</dd></div>
                </dl>
                <div className="mwp-follow-actions">
                  <button type="button" disabled={busy} onClick={() => openForm(r)}>Set Date</button>
                  {phoneNumber(r.customer?.phone) && (
                    <>
                      <a href={'tel:+' + phoneNumber(r.customer.phone)}>Call</a>
                      <a href={whatsappLink(r)} target="_blank" rel="noopener noreferrer" style={{color:'#15803d'}}>WhatsApp</a>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>

          {!visible.length && (
            <p>कोणतेही बाकी पेमेंट सापडले नाही.</p>
          )}
        </div>
      )}

    </section>
  );
}
