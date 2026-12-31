const day = d => d ? String(d).slice(0, 10) : '';
const openStatus = s => ['pending','in_progress'].includes(String(s||'').trim().toLowerCase());
export function buildServiceReminders(customers, bookings, history, now, days) {
  const limit = new Date(now + 'T00:00:00Z');
  limit.setUTCDate(limit.getUTCDate() + days);
  const end = limit.toISOString().slice(0, 10);

  const latestHistory = new Map();
  for (const h of history) {
    const id = String(h.customer_id);
    const previous = latestHistory.get(id);
    if (!previous || day(h.service_date) >= day(previous.service_date)) {
      latestHistory.set(id, h);
    }
  }

  const latestCompleted = new Map();
  const openDates = new Map();
  for (const b of bookings) {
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
