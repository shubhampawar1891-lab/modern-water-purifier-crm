import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bookingConfirmation} from './bookingConfirmation.mjs';
const booking={id:12,customer_id:1,technician_id:2,scheduled_date:'2027-01-01',service_status:'pending',notes:'PRIVATE_INTERNAL'};
const customer={id:1,name:'Test Customer',phone:'9876543210'};
const tech={id:2,technician_name:'Test Technician',status:'Active'};
const today='2026-12-31';
test('English draft contains only intended fields and correct customer',()=>{
 const draft=bookingConfirmation(booking,customer,tech,today);
 assert.ok(draft.href.startsWith('https://wa.me/919876543210?text='));
 assert.match(draft.message,/Your service booking .* is confirmed/);
 assert.match(draft.message,/Assigned Technician: Test Technician/);
 assert.match(draft.message,/1 January 2027/);
 assert.ok(!draft.message.includes('PRIVATE_INTERNAL'));
 assert.equal(new URL(draft.href).searchParams.get('text'),draft.message);
});
test('normalizes Indian country code',()=>assert.equal(bookingConfirmation(booking,{...customer,phone:'+91 98765 43210'},tech,today).href,bookingConfirmation(booking,customer,tech,today).href));
for(const [label,b,c,t] of [
 ['cancelled',{...booking,service_status:'cancelled'},customer,tech],
 ['completed',{...booking,service_status:'completed'},customer,tech],
 ['unassigned',{...booking,technician_id:null},customer,tech],
 ['wrong customer',booking,{...customer,id:4},tech],
 ['wrong technician',booking,customer,{...tech,id:4}],
 ['inactive technician',booking,customer,{...tech,status:'Inactive'}],
 ['bad customer number',booking,{...customer,phone:'abc9876543210'},tech],
 ['past date',{...booking,scheduled_date:'2026-12-30'},customer,tech],
 ['impossible date',{...booking,scheduled_date:'2027-02-31'},customer,tech]
])test('no draft for '+label,()=>assert.equal(bookingConfirmation(b,c,t,today),null));
