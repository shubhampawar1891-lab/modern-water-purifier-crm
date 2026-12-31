import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bookingCancellation,addCancellationNote} from './bookingConfirmation.mjs';
const b={id:12,customer_id:1,technician_id:2,scheduled_date:'2027-01-01',service_status:'cancelled',notes:'INTERNAL SECRET'};
const c={id:1,name:'Sample Customer',phone:'9876543210'};
const t={id:2,technician_name:'Sample Technician',phone_number:'9876543211'};
test('cancelled customer and assigned technician get separate English drafts',()=>{
 const d=bookingCancellation(b,c,t);
 assert.match(d.customer.message,/has been cancelled/);assert.match(d.customer.href,/^https:\/\/wa.me\/919876543210/);
 assert.match(d.technician.message,/do not visit/);assert.match(d.technician.href,/^https:\/\/wa.me\/919876543211/);
 assert.ok(!d.customer.message.includes('INTERNAL SECRET')&&!d.technician.message.includes('INTERNAL SECRET'));
 assert.ok(!d.technician.message.includes(c.name)&&!d.technician.message.includes(c.phone));
});
test('not cancelled: no messages',()=>assert.deepEqual(bookingCancellation({...b,service_status:'pending'},c,t),{}));
test('wrong customer or technician never receives a draft',()=>assert.deepEqual(bookingCancellation(b,{...c,id:4},{...t,id:5}),{}));
test('bad customer number prevents customer draft',()=>assert.equal(bookingCancellation(b,{...c,phone:'0000000000'},t).customer,undefined));
test('no assignment: no technician draft',()=>assert.equal(bookingCancellation({...b,technician_id:null},c,t).technician,undefined));
test('reason preserves existing notes',()=>assert.equal(addCancellationNote('Existing note','Client unavailable'),'Existing note\nCancellation reason: Client unavailable'));
test('blank or overly long reason blocked',()=>{assert.throws(()=>addCancellationNote('',' '));assert.throws(()=>addCancellationNote('','a'.repeat(501)))});

test('never silently truncate earlier notes or reason',()=>assert.throws(()=>addCancellationNote('x'.repeat(1990),'Client unavailable')));
