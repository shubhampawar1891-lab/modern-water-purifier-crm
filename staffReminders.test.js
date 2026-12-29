import test from 'node:test';
import assert from 'node:assert/strict';
import {buildStaffReminders, indiaToday, reminderContact} from './staffReminders.js';
const make = (id, next_service_date, extra={}) => ({id,name:'Demo '+id,next_service_date,customer_status:'Active',...extra});
test('India date boundary',()=>assert.equal(indiaToday(Date.parse('2026-12-28T19:00:00Z')),'2026-12-29'));
test('15-day window, today, overdue, inactive, completed and booked',()=>{
  const customers = [
    make(1,'2026-12-28'),make(2,'2026-12-29'),make(3,'2027-01-13'),make(4,'2027-01-14'),
    make(5,'2027-01-12',{customer_status:'Inactive'}),
    make(6,'2026-12-27'),make(7,'2027-01-08'),make(8,'',{last_service_date:'2026-12-01'}),
    make(9,'2026-12-29',{last_service_date:'2026-12-29'})
  ];
  const bookings = [{customer_id:6,service_status:'completed',completed_date:'2026-12-28'},{customer_id:7,service_status:'pending',scheduled_date:'2027-01-08'}];
  const history = [{customer_id:8,service_date:'2026-12-01',next_service_date:'2027-01-03'}];
  const reminders = buildStaffReminders(customers,bookings,history,'2026-12-29');
  assert.deepEqual(reminders.map(r=>[r.customerId,r.status,r.booked]),[[1,'Overdue',false],[2,'Today',false],[8,'Upcoming',false],[7,'Upcoming',true],[3,'Upcoming',false]]);
});
test('invalid and valid India contacts, no financial fields on reminder',()=>{
  assert.equal(reminderContact('1234','Demo'),null);
  const contact=reminderContact('+91 90000 00000','Demo');
  assert.equal(contact.tel,'tel:+919000000000');
  assert.ok(contact.whatsapp.startsWith('https://wa.me/919000000000?text='));
  const [r]=buildStaffReminders([make(1,'2026-12-29',{amount:1000,paid_amount:10})],[],[],'2026-12-29');
  assert.equal('amount' in r,false);
  assert.equal('paid_amount' in r,false);
});
