// Shared date-only logic. All dates use the business's India calendar.
export const indiaToday = (now = Date.now()) =>
  new Date(now + 19_800_000).toISOString().slice(0, 10);

const dateOnly = value => {
  const day = String(value ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  const parsed = new Date(day + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0,10) === day ? day : '';
};

function addDays(date, count) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

export function buildStaffReminders(customers, bookings, history, today = indiaToday()) {
  const cutoff = addDays(today, 15);
  const lastHistory = new Map();
  const lastCompletion = new Map();
  const openDates = new Set();
  for (const entry of history) {
    const id = String(entry.customer_id);
    const service = dateOnly(entry.service_date);
    if (service && service >= dateOnly(lastHistory.get(id)?.service_date)) {
      lastHistory.set(id, entry);
    }
  }
  for (const booking of bookings) {
    const id = String(booking.customer_id);
    const status = String(booking.service_status ?? '').toLowerCase();
    if (['pending','in_progress'].includes(status)) {
      openDates.add(id + '|' + dateOnly(booking.scheduled_date));
    }
    if (status === 'completed') {
      const complete = dateOnly(booking.completed_date);
      if (complete > (lastCompletion.get(id) || '')) lastCompletion.set(id, complete);
    }
  }
  return customers.flatMap(customer => {
    const status = String(customer.customer_status || 'active').trim().toLowerCase();
    if (['inactive','archived','disabled'].includes(status)) return [];
    const id = String(customer.id);
    const last = lastHistory.get(id);
    const serviceDue = dateOnly(customer.next_service_date) || dateOnly(last?.next_service_date);
    const lastService = [dateOnly(customer.last_service_date), dateOnly(last?.service_date), lastCompletion.get(id) || ''].sort().pop();
    if (!serviceDue || serviceDue <= lastService || serviceDue > cutoff) return [];
    return [{
      customerId: customer.id,
      name: customer.name,
      area: customer.area || '—',
      phone: customer.phone,
      date: serviceDue,
      status: serviceDue < today ? 'Overdue' : serviceDue === today ? 'Today' : 'Upcoming',
      booked: openDates.has(id + '|' + serviceDue)
    }];
  }).sort((a,b) => a.date.localeCompare(b.date) || String(a.name).localeCompare(String(b.name)));
}

export function reminderContact(phone, name) {
  const match = String(phone ?? '').replace(/\D/g, '').match(/^(?:91|0)?([6-9]\d{9})$/);
  if (!match) return null;
  const mobile = '91' + match[1];
  const message = encodeURIComponent(
    `नमस्कार ${name}, Modern Water Purifier कडून आपल्या RO सर्व्हिसची आठवण देत आहोत. सर्व्हिससाठी कृपया संपर्क साधा. धन्यवाद!`
  );
  return { tel: 'tel:+' + mobile, whatsapp: 'https://wa.me/' + mobile + '?text=' + message };
}
