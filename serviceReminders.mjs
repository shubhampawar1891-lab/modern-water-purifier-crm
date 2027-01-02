const day = d => d ? String(d).slice(0, 10) : '';
const openStatus = s => ['pending','in_progress'].includes(String(s||'').trim().toLowerCase());
export function buildServiceReminders(customers, bookings, history, now, days) {
  const limit = new Date(now + 'T00:00:00Z');
  limit.setUTCDate(limit.getUTCDate() + days);
  const end = limit.toISOString().slice(0, 10);

  const latestHistory = new Map();
  for (const h of history) {
    if(h.service_type==='AMC Warranty Visit')continue;
    const id = String(h.customer_id);
    const previous = latestHistory.get(id);
    if (!previous || day(h.service_date) >= day(previous.service_date)) {
      latestHistory.set(id, h);
    }
  }

  const latestCompleted = new Map();
  const openDates = new Map();
  for (const b of bookings) {
    if(b.work_type==='AMC Warranty Visit')continue;
    const id = String(b.customer_id);
    if (String(b.service_status || '').trim().toLowerCase() === 'completed') {
      const completed = day(b.completed_date);
      if (completed > (latestCompleted.get(id) || '')) {
        latestCompleted.set(id, completed);
      }
    } else if (openStatus(b.service_status)) {
      if (!openDates.has(id)) openDates.set(id, new Set());
      openDates.get(id).add(day(b.scheduled_date));
    }
  }

  return customers.map(c => {
    const id = String(c.id);
    const h = latestHistory.get(id);
    const date = day(c.next_service_date || h?.next_service_date);
    const last = [
      day(c.last_service_date),
      day(h?.service_date),
      latestCompleted.get(id) || ''
    ].sort().pop();
    const dates = openDates.get(id);
    return {
      ...c,
      date,
      alreadyBooked: Boolean(dates?.has(date)),
      hasOpenBooking: Boolean(dates?.size),
      valid: String(c.customer_status || '').trim().toLowerCase() !== 'inactive'
        && Boolean(date) && date > last && date <= end
    };
  }).filter(r => r.valid)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// Historical card coverage is used only for reminders, never financial balances or entitlements.
export function historicalActiveAmcs(customers, operational, cards, now, suppressRenewed=true) {
  const active = new Set(customers.filter(c=>String(c.customer_status||'').trim().toLowerCase()!=='inactive').map(c=>String(c.id)));
  const latest = new Map();
  for (const card of cards) {
    if (card.status!=='imported' || !card.customer_id || !active.has(String(card.customer_id))) continue;
    const id=String(card.customer_id);
    for (const c of Array.isArray(card.coverage)?card.coverage:[]) {
      if (c.type!=='AMC' || !/^\d{4}-\d{2}-\d{2}$/.test(c.start||'') || !/^\d{4}-\d{2}-\d{2}$/.test(c.end||'') || c.start>now || c.end<now) continue;
      const row={id:'historical-'+id,customer_id:card.customer_id,start_date:c.start,end_date:c.end,source:'historical'};
      if (!latest.has(id) || latest.get(id).end_date<row.end_date) latest.set(id,row);
    }
  }
  return [...latest.values()].filter(h=>!operational.some(a=>String(a.customer_id)===String(h.customer_id)&&String(a.contract_type).toUpperCase()==='AMC'&&day(a.start_date)&&((day(a.start_date)<=now&&day(a.end_date)>=now)||(suppressRenewed&&day(a.end_date)>=h.end_date))));
}
