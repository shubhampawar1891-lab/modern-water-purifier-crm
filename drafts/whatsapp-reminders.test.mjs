import assert from 'node:assert/strict';
import {draftReminderQueue as queue, normalizePhone} from './whatsapp-reminders.mjs';
const input={
  "customers": [
    {
      "id": 1,
      "name": "Demo A",
      "phone": "9000000001",
      "customer_status": "Active",
      "next_service_date": "2027-01-10",
      "warranty_expiry_date": "2027-01-20"
    },
    {
      "id": 2,
      "name": "Demo B",
      "phone": "9000000002",
      "customer_status": "Inactive",
      "next_service_date": "2027-01-01"
    },
    {
      "id": 3,
      "name": "Demo C",
      "phone": "9000000003",
      "customer_status": "Active",
      "next_service_date": "2027-01-03"
    }
  ],
  "bookings": [
    {
      "id": 100,
      "customer_id": 1,
      "service_status": "completed",
      "service_charge": 1000,
      "paid_amount": 700,
      "payment_due_date": "2027-01-02"
    },
    {
      "id": 101,
      "customer_id": 1,
      "service_status": "cancelled",
      "service_charge": 200,
      "payment_due_date": "2027-01-02"
    },
    {
      "id": 102,
      "customer_id": 3,
      "service_status": "pending",
      "scheduled_date": "2027-01-03"
    }
  ],
  "amcs": [
    {
      "id": 200,
      "customer_id": 1,
      "contract_type": "AMC",
      "start_date": "2026-01-10",
      "end_date": "2027-01-09",
      "amount": 1000,
      "paid_amount": 1000
    }
  ],
  "history": [],
  "settings": {
    "service_days": 15,
    "amc_days": 30,
    "warranty_days": 30,
    "payment_days": 3
  },
  "now": "2026-12-31",
  "consents": [
    {
      "customer_id": 1,
      "phone": "9000000001",
      "allowed": true,
      "scopes": [
        "service",
        "amc",
        "warranty",
        "payment"
      ]
    },
    {
      "customer_id": 2,
      "phone": "9000000002",
      "allowed": true,
      "scopes": [
        "service",
        "amc",
        "warranty",
        "payment"
      ]
    },
    {
      "customer_id": 3,
      "phone": "9000000003",
      "allowed": true,
      "scopes": [
        "service",
        "amc",
        "warranty",
        "payment"
      ]
    }
  ]
};
const q=queue(input);
const tests=[
 ['all four eligible kinds',()=>assert.equal(q.messages.map(m=>m.kind).sort().join(),'amc,payment,service,warranty')],
 ['dry-run mode',()=>assert.equal(q.mode,'DRY_RUN')],
 ['remaining balance',()=>assert.equal(q.messages.find(m=>m.kind==='payment').parameters[2],'300.00')],
 ['booked service skipped',()=>assert.ok(!q.messages.some(m=>m.to.endsWith('003')))],
 ['inactive skipped',()=>assert.ok(!q.messages.some(m=>m.to.endsWith('002')))],
 ['unique event keys',()=>assert.equal(new Set(q.messages.map(m=>m.key)).size,q.messages.length)],
 ['missing consent blocked',()=>assert.equal(queue({...input,consents:[]}).eligible,0)],
 ['changed phone blocked',()=>assert.equal(queue({...input,consents:[{...input.consents[0],phone:'9000000009'}]}).eligible,0)],
 ['duplicate keys blocked',()=>assert.equal(queue({...input,alreadyQueued:q.messages.map(m=>m.key)}).eligible,0)],
 ['daily preview limit',()=>assert.equal(queue({...input,limit:2}).messages.length,2)],
 ['invalid phone rejected',()=>assert.equal(normalizePhone('bad9000000000'),null)],
 ['international phone normalized',()=>assert.equal(normalizePhone('+91 90000 00001'),'919000000001')],
 ['invalid calendar date rejected',()=>assert.throws(()=>queue({...input,now:'2026-02-30'}))],
 ['explicit later followup respected',()=>assert.ok(!queue({...input,bookings:input.bookings.map(b=>({...b,payment_followup_date:'2027-02-01'}))}).messages.some(m=>m.kind==='payment'))],
 ['only opted-in scope',()=>assert.equal(queue({...input,consents:[{...input.consents[0],scopes:['service']}]}).eligible,1)]
];
for(const [name,run] of tests){run();console.log('PASS:',name)}
