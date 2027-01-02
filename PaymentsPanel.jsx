import HistoricalCardRecords from './HistoricalCardRecords.jsx';
import React, {
  useState, useEffect, useCallback, useRef
} from 'react';
import PaymentFollowupPanel from './PaymentFollowupPanel.jsx';
const today = () =>
  new Date(Date.now() + 19800000).toISOString().slice(0, 10);

const dateText = d =>
  d ? d.slice(0, 10).split('-').reverse().join('-') : '—';

const money = n =>
  '₹' + Number(n || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2
  });

const total = rows =>
  rows.reduce((sum, r) =>
    sum + Math.round(Number(r.amount || 0) * 100), 0
  ) / 100;

const methods = [
  'Cash', 'UPI', 'Bank Transfer', 'Card', 'Other'
];

const categories = [
  'Water Purifier Purchase',
  'Filters & Spare Parts',
  'Technician Salary',
  'Staff Salary',
  'Petrol / Travelling',
  'Shop Rent',
  'Electricity Bill',
  'Mobile / Internet',
  'Marketing',
  'Other Expenses'
];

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

const cell = {
  padding: '12px 10px',
  whiteSpace: 'nowrap',
  borderBottom: '1px solid #e2e8f0'
};

async function readAll(makeQuery) {
  let rows = [];

  for (let offset = 0; ; offset += 500) {
    const { data, error } = await makeQuery()
      .order('id')
      .range(offset, offset + 499);

    if (error) throw error;

    rows = rows.concat(data || []);

    if (!data || data.length < 500) {
      return rows;
    }
  }
}

function DataTable({ headers, children }) {
  return (
    <div>
      <div className="mwp-pay-desktop" style={{ overflowX: 'auto' }}>
      <table style={{
        width: '100%',
        borderCollapse: 'collapse',
        textAlign: 'left'
      }}>
        <thead>
          <tr>
            {headers.map(h => (
              <th key={h} style={cell}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      </div>
      <div className="mwp-pay-mobile">
        {React.Children.map(children, row => (
          <article className="mwp-pay-card">
            <dl className="mwp-pay-card-grid">
              {React.Children.map(row.props.children, (td, index) => (
                <div className={['Customer','Type','Category','Notes','Action'].includes(headers[index]) ? 'mwp-pay-wide' : ''}>
                  <dt>{headers[index]}</dt>
                  <dd style={{color:td.props.style?.color}}>{td.props.children}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function PaymentsPanel({ supabase, allowBilling = false }) {
  const [customers, setCustomers] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [payments, setPayments] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [bills,setBills]=useState([]);
  const [billPayments,setBillPayments]=useState([]);
  const [tradeDocs,setTradeDocs]=useState([]);
  const [tradePayments,setTradePayments]=useState([]);

  const [tab, setTab] = useState('Due');
  const [period, setPeriod] = useState('This Month');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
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
      const [c, b, a, p, e, bills, billPayments, tradeDocs, tradePayments] = await Promise.all([
        readAll(() => supabase
          .from('customers')
          .select('id,name,phone')),

        readAll(() => supabase
          .from('bookings')
          .select(
            'id,customer_id,work_type,service_status,service_charge,paid_amount'
          )),

        readAll(() => supabase
          .from('amc_contracts')
          .select(
            'id,customer_id,amount,paid_amount,start_date,end_date'
          )
          .eq('contract_type', 'AMC')),

        readAll(() => supabase.from('payments').select('*')),

        readAll(() => supabase.from('expenses').select('*')),
        allowBilling ? readAll(()=>supabase.from('crm_billing_documents').select('id,doc_type,doc_number,document_date,customer_name,customer_phone,total').eq('doc_type','bill')) : Promise.resolve([]),
        allowBilling ? readAll(()=>supabase.from('crm_bill_payments').select('*')) : Promise.resolve([]),
        allowBilling ? readAll(()=>supabase.from('crm_trade_documents').select('id,number,kind,party_name')) : Promise.resolve([]),
        allowBilling ? readAll(()=>supabase.from('crm_trade_payments').select('*')) : Promise.resolve([])
      ]);

      setCustomers(c);
      setBookings(b);
      setContracts(a);
      setPayments(p);
      setExpenses(e);
      setBills(bills);setBillPayments(billPayments);setTradeDocs(tradeDocs);setTradePayments(tradePayments);
      setReady(true);

    } catch (e) {
      setError(e.message || 'Unable to load accounts');
    } finally {
      setLoading(false);
    }
  }, [supabase,allowBilling]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (form?.kind) {
      formRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }
  }, [form?.kind]);

  const customerOf = id => customers.find(c =>
    String(c.id) === String(id)
  );

  const billPaid=new Map();
  for(const p of billPayments)billPaid.set(p.billing_document_id,(billPaid.get(p.billing_document_id)||0)+Math.round(Number(p.amount)*100));
  const accounts = [
    ...(allowBilling?bills.map(d=>({key:'I-'+d.id,id:d.id,kind:'Bill',label:'Bill '+d.doc_number,customer:{name:d.customer_name,phone:d.customer_phone},amount:Number(d.total),paid:(billPaid.get(d.id)||0)/100,cancelled:false,date:d.document_date})):[]),
    ...bookings.map(b => ({
      key: 'B-' + b.id,
      id: b.id,
      kind: 'Booking',
      label: b.work_type + ' #' + b.id,
      customer: customerOf(b.customer_id),
      amount: Number(b.service_charge || 0),
      paid: Number(b.paid_amount || 0),
      cancelled: b.service_status === 'cancelled'
    })),

    ...contracts.map(a => ({
      key: 'A-' + a.id,
      id: a.id,
      kind: 'AMC',
      label: 'AMC #' + a.id + ' (' +
        dateText(a.start_date) + ')',
      customer: customerOf(a.customer_id),
      amount: Number(a.amount || 0),
      paid: Number(a.paid_amount || 0),
      cancelled: false
    }))
  ].map(a => ({
    ...a,
    pending: Math.max(
      0,
      Math.round((a.amount - a.paid) * 100) / 100
    )
  }));

  const due = accounts.filter(a =>
    !a.cancelled && a.pending > 0
  );

  const pendingTotal = due.reduce((sum, a) =>
    sum + Math.round(a.pending * 100), 0
  ) / 100;

  const matches = (...values) =>
    values.join(' ').toLowerCase().includes(
      search.trim().toLowerCase()
    );

  function inPeriod(date) {
    if (!date) return false;
    if (period === 'Today') return date === today();

    if (period === 'This Month') {
      return date.slice(0, 7) === today().slice(0, 7);
    }

    if (period === 'This Year') {
      return date.slice(0, 4) === today().slice(0, 4);
    }

    return true;
  }

  const tradeMap=new Map(tradeDocs.map(d=>[d.id,d]));
  const tradeIncome=tradePayments.filter(p=>tradeMap.get(p.document_id)?.kind==='sale').map(p=>({...p,trade:tradeMap.get(p.document_id)}));
  const tradeExpense=tradePayments.filter(p=>tradeMap.get(p.document_id)?.kind==='purchase').map(p=>({...p,expense_date:p.payment_date,category:'Wholesale purchase',paid_to:tradeMap.get(p.document_id)?.party_name}));
  const periodPayments = [...payments,...(allowBilling?billPayments:[]),...tradeIncome].filter(p =>
    inPeriod(p.payment_date)
  );

  const periodExpenses = [...expenses,...tradeExpense].filter(e =>
    inPeriod(e.expense_date)
  );

  const income = total(periodPayments);
  const outgoing = total(periodExpenses);
  const balance = Math.round(
    (income - outgoing) * 100
  ) / 100;

  function accountOf(p) {
    if(p.trade)return {customer:{name:p.trade.party_name},label:'Wholesale WS-'+String(p.trade.number).padStart(5,'0')};
    const key = p.billing_document_id ? 'I-'+p.billing_document_id : p.booking_id != null
      ? 'B-' + p.booking_id
      : 'A-' + p.amc_contract_id;

    return accounts.find(a => a.key === key);
  }

  function openPayment(account = null) {
    setError('');
    setMessage('');
    setForm({
      kind: 'payment',
      requestId:crypto.randomUUID(),
      target: account?.key || '',
      date: today(),
      amount: account ? String(account.pending) : '',
      method: 'Cash',
      reference: '',
      notes: ''
    });
  }

  function openExpense() {
    setError('');
    setMessage('');
    setTab('Expenses');

    setForm({
      kind: 'expense',
      category: categories[0],
      date: today(),
      amount: '',
      method: 'Cash',
      paidTo: '',
      reference: '',
      notes: ''
    });
  }

  function change(key, value) {
    setForm(f => ({ ...f, [key]: value }));
  }

  const selected = accounts.find(a =>
    a.key === form?.target
  );

  async function save(e) {
    e.preventDefault();

    if (!ready || savingRef.current || !form) return;

    setError('');
    setMessage('');

    const raw = String(form.amount).trim();
    const amount = Number(raw);

    if (!/^\d+(\.\d{1,2})?$/.test(raw) ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > 9999999999.99 ||
        !form.date ||
        form.date > today()) {
      setError('कृपया योग्य रक्कम आणि तारीख भरा.');
      return;
    }

    if (form.kind === 'payment' &&
        (!selected || selected.cancelled ||
         amount > selected.pending)) {
      setError('बाकी रकमेपेक्षा जास्त पेमेंट घेता येणार नाही.');
      return;
    }

    savingRef.current = true;
    setBusy(true);

    try {
      const common = {
        amount,
        payment_method: form.method,
        reference_number: form.reference.trim() || null,
        notes: form.notes.trim()
      };

      if (form.kind === 'payment') {
        if(selected.kind==='Bill'){
          const {error}=await supabase.rpc('crm_receive_bill_payment',{p_request_id:form.requestId,p_billing_document_id:selected.id,p_amount:amount,p_payment_date:form.date,p_payment_method:form.method,p_reference_number:common.reference_number,p_notes:common.notes});if(error)throw error;
        }else{
        const { error } = await supabase
          .from('payments')
          .insert({
            ...common,
            payment_date: form.date,
            booking_id: selected.kind === 'Booking'
              ? selected.id : null,
            amc_contract_id: selected.kind === 'AMC'
              ? selected.id : null
          })
          .select('id')
          .single();

        if (error) throw error;
        }
        setTab('Payments');
        setMessage('पेमेंट यशस्वीपणे नोंदवले.');

      } else {
        const { error } = await supabase
          .from('expenses')
          .insert({
            ...common,
            expense_date: form.date,
            category: form.category,
            paid_to: form.paidTo.trim()
          })
          .select('id')
          .single();

        if (error) throw error;

        setTab('Expenses');
        setMessage('खर्च यशस्वीपणे नोंदवला.');
      }

      setForm(null);
      setPeriod('All Time');
      setSearch('');
      await load();

    } catch (e) {
      setError(
        (e.message || 'Save failed') +
        ' — पुन्हा Save करण्याआधी History तपासा.'
      );
    } finally {
      savingRef.current = false;
      setBusy(false);
    }
  }

  const dueRows = due.filter(a =>
    matches(a.customer?.name, a.customer?.phone, a.label)
  );

  const paymentRows = periodPayments.filter(p => {
    const a = accountOf(p);

    return matches(
      a?.customer?.name,
      a?.customer?.phone,
      a?.label,
      p.payment_method,
      p.reference_number,
      p.notes
    );
  }).sort((a, b) =>
    b.payment_date.localeCompare(a.payment_date)
  );

  const expenseRows = periodExpenses.filter(e =>
    matches(
      e.category, e.paid_to, e.payment_method,
      e.notes, e.reference_number
    )
  ).sort((a, b) =>
    b.expense_date.localeCompare(a.expense_date)
  );

  return (
    <section className="panel">
      <style>{`
        .mwp-pay-mobile{display:none}
        @media(max-width:700px){
          .mwp-pay-stats{grid-template-columns:repeat(2,minmax(0,1fr)) !important}
          .mwp-pay-stats > div{padding:12px !important;min-width:0;overflow-wrap:anywhere}
          .mwp-pay-stats h2{font-size:18px;margin:5px 0 0}
          .mwp-pay-stats small{font-size:12px}
          .mwp-pay-desktop{display:none}
          .mwp-pay-mobile{display:grid;gap:12px}
          .mwp-pay-card{border:1px solid #e1e8ef;border-radius:12px;padding:14px;background:#fff;min-width:0}
          .mwp-pay-card-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:0}
          .mwp-pay-card-grid dt{font-size:11px;color:#64748b;margin-bottom:4px}
          .mwp-pay-card-grid dd{margin:0;font-weight:600;font-size:13px;overflow-wrap:anywhere}
          .mwp-pay-wide{grid-column:1/-1}
          .mwp-pay-card button{min-height:44px;width:100%}
        }
      `}</style>

      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10
      }}>
        <h2>Payments & Expenses</h2>

        <div style={{
          display: 'flex', flexWrap: 'wrap', gap: 8
        }}>
          <button type="button" className="primary"
            disabled={!ready || busy || !due.length}
            onClick={() => openPayment()}>
            + Receive Payment
          </button>

          <button type="button" className="primary"
            disabled={!ready || busy}
            onClick={openExpense}>
            + Add Expense
          </button>
        </div>
      </div>

      <HistoricalCardRecords supabase={supabase} mode="payments"/>
      <div style={{
        display: 'flex',
        gap: 10,
        margin: '12px 0'
      }}>
        <select style={{
          ...field, maxWidth: 220
        }}
          value={period}
          onChange={e => setPeriod(e.target.value)}>
          {['Today', 'This Month', 'This Year', 'All Time']
            .map(p => (
              <option key={p}>{p}</option>
            ))}
        </select>

        <button type="button"
          disabled={busy || loading}
          onClick={load}>
          Refresh
        </button>
      </div>

      <div className="mwp-pay-stats" style={grid}>
        {[
          ['एकूण जमा / Income', income, '#15803d'],
          ['एकूण खर्च / Expenses', outgoing, '#b91c1c'],
          ['निव्वळ रोख शिल्लक', balance, '#1d4ed8'],
          ['येणे बाकी / All Due', pendingTotal, '#c2410c']
        ].map(([label, value, color]) => (
          <div key={label} style={{
            padding: 16,
            border: '1px solid #dbeafe',
            borderRadius: 12,
            background: '#f8fafc'
          }}>
            <small style={{ color: '#475569' }}>
              {label}
            </small>
            <h2 style={{ color }}>
              {ready ? money(value) : '—'}
            </h2>
          </div>
        ))}
      </div>

      <p style={{ color: '#64748b', fontSize: 13 }}>
        जमा व खर्च निवडलेल्या कालावधीचे आहेत.
        येणे बाकी ही सर्व नोंदींची रक्कम आहे. {allowBilling&&'बिलांची जमा रक्कम समाविष्ट आहे. एकाच पेमेंटची Bill आणि Booking/AMC मध्ये दुबार नोंद करू नका.'}
      </p>

      {message && (
        <p style={{ color: '#15803d' }}>{message}</p>
      )}

      {error && (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {error}
        </p>
      )}

      {form && (
        <form ref={formRef} onSubmit={save}
          style={{
            padding: 18,
            background: '#f8fafc',
            border: '1px solid #bfdbfe',
            borderRadius: 12,
            margin: '18px 0'
          }}>

          <h3>
            {form.kind === 'payment'
              ? 'Receive Payment'
              : 'New Expense'}
          </h3>

          <div style={grid}>
            {form.kind === 'payment' ? (
              <label>
                ग्राहक / Booking / AMC {allowBilling?' / Bill':''}
                <select style={field}
                  required disabled={busy}
                  value={form.target}
                  onChange={e => {
                    const a = due.find(x =>
                      x.key === e.target.value
                    );

                    setForm(f => ({
                      ...f,
                      target: e.target.value,
                      requestId: crypto.randomUUID(),
                      amount: a ? String(a.pending) : ''
                    }));
                  }}>
                  <option value="">Select Account</option>
                  {due.map(a => (
                    <option key={a.key} value={a.key}>
                      {a.customer?.name} - {a.label} -
                      {money(a.pending)}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label>
                Expense Category
                <select style={field}
                  disabled={busy}
                  value={form.category}
                  onChange={e => change(
                    'category', e.target.value
                  )}>
                  {categories.map(c => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            )}

            <label>
              Date
              <input style={field}
                type="date" required
                min={form.kind==='payment'&&selected?.kind==='Bill'?selected.date:'2000-01-01'}
                max={today()}
                disabled={busy}
                value={form.date}
                onChange={e => change(
                  'date', e.target.value
                )}/>
            </label>

            <label>
              Amount (₹)
              <input style={field}
                type="text" inputMode="decimal"
                required disabled={busy}
                value={form.amount}
                onChange={e => change(
                  'amount', e.target.value
                )}/>
            </label>

            <label>
              Payment Method
              <select style={field}
                disabled={busy}
                value={form.method}
                onChange={e => change(
                  'method', e.target.value
                )}>
                {methods.map(m => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>

            {form.kind === 'expense' && (
              <label>
                Paid To
                <input style={field}
                  disabled={busy}
                  value={form.paidTo}
                  onChange={e => change(
                    'paidTo', e.target.value
                  )}/>
              </label>
            )}

            <label>
              Reference Number (Optional)
              <input style={field}
                disabled={busy}
                value={form.reference}
                onChange={e => change(
                  'reference', e.target.value
                )}/>
            </label>
          </div>

          {selected && form.kind === 'payment' && (
            <p>
              एकूण: {money(selected.amount)} |
              जमा: {money(selected.paid)} |
              बाकी: {money(selected.pending)}
            </p>
          )}

          <label style={{
            display: 'block', marginTop: 12
          }}>
            Notes
            <textarea style={field}
              disabled={busy}
              value={form.notes}
              onChange={e => change(
                'notes', e.target.value
              )}/>
          </label>

          {error && (
            <p role="alert" style={{
              color: '#b91c1c'
            }}>{error}</p>
          )}

          <div style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 10,
            marginTop: 10
          }}>
            <button type="button"
              disabled={busy}
              onClick={() => setForm(null)}>
              Cancel
            </button>

            <button className="primary"
              type="submit"
              disabled={busy || !ready}>
              {busy ? 'Saving...' : 'Save Record'}
            </button>
          </div>
        </form>
      )}

      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        margin: '18px 0'
      }}>
        {[
          ['Due', 'बाकी पेमेंट'],
          ['Payments', 'Payment History'],
          ['Expenses', 'Expenses']
        ].map(([key, label]) => (
          <button type="button"
            key={key}
            className={tab === key ? 'primary' : ''}
            onClick={() => {
              setTab(key);
              setSearch('');
            }}>
            {label}
          </button>
        ))}
      </div>

      <input style={{ ...field, marginBottom: 14 }}
        placeholder="ग्राहक / पेमेंट / खर्च शोधा..."
        value={search}
        onChange={e => setSearch(e.target.value)}
      />

      {loading && <p>Loading records...</p>}

      {!loading && ready && tab === 'Due' && (
        <DataTable headers={[
          'Customer', 'Phone', 'Type', 'Total',
          'Paid', 'Pending', 'Action'
        ]}>
          {dueRows.map(a => (
            <tr key={a.key}>
              <td style={cell}>
                {a.customer?.name || 'Unknown'}
              </td>
              <td style={cell}>
                {a.customer?.phone || '—'}
              </td>
              <td style={cell}>{a.label}</td>
              <td style={cell}>{money(a.amount)}</td>
              <td style={cell}>{money(a.paid)}</td>
              <td style={{
                ...cell, color: '#c2410c'
              }}>
                <b>{money(a.pending)}</b>
              </td>
              <td style={cell}>
                <button className="primary"
                  type="button" disabled={busy}
                  onClick={() => openPayment(a)}>
                  Receive
                </button>
              </td>
            </tr>
          ))}
        </DataTable>
      )}

      {!loading && ready && tab === 'Payments' && (
        <DataTable headers={[
          'ID', 'Date', 'Customer', 'Type', 'Amount',
          'Method', 'Reference', 'Notes'
        ]}>
          {paymentRows.map(p => {
            const a = accountOf(p);

            return (
              <tr key={p.id}>
                <td style={cell}>#{p.billing_document_id?p.id.slice(0,8):p.id}</td>
                <td style={cell}>
                  {dateText(p.payment_date)}
                </td>
                <td style={cell}>
                  {a?.customer?.name || 'Unknown'}
                </td>
                <td style={cell}>
                  {a?.label || '—'}
                </td>
                <td style={{
                  ...cell, color: '#15803d'
                }}>
                  {money(p.amount)}
                </td>
                <td style={cell}>
                  {p.payment_method}
                </td>
                <td style={cell}>
                  {p.reference_number || '—'}
                </td>
                <td style={cell}>{p.notes || '—'}</td>
              </tr>
            );
          })}
        </DataTable>
      )}

      {!loading && ready && tab === 'Expenses' && (
        <DataTable headers={[
          'ID', 'Date', 'Category', 'Paid To',
          'Amount', 'Method', 'Reference', 'Notes'
        ]}>
          {expenseRows.map(e => (
            <tr key={e.id}>
              <td style={cell}>#{e.id}</td>
              <td style={cell}>
                {dateText(e.expense_date)}
              </td>
              <td style={cell}>{e.category}</td>
              <td style={cell}>{e.paid_to || '—'}</td>
              <td style={{
                ...cell, color: '#b91c1c'
              }}>
                {money(e.amount)}
              </td>
              <td style={cell}>{e.payment_method}</td>
              <td style={cell}>
                {e.reference_number || '—'}
              </td>
              <td style={cell}>{e.notes || '—'}</td>
            </tr>
          ))}
        </DataTable>
      )}

      {!loading && ready &&
        (tab === 'Due' ? dueRows.length === 0 :
         tab === 'Payments' ? paymentRows.length === 0 :
         expenseRows.length === 0) && (
          <p style={{ padding: 15 }}>
            कोणतीही नोंद सापडली नाही.
          </p>
        )}
<PaymentFollowupPanel supabase={supabase} refreshKey={payments}/>
    </section>
  );
}
