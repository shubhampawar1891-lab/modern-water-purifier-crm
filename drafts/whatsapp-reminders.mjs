// DRY-RUN ONLY: no network, database writes, credentials or customer communications.
import {buildServiceReminders} from '../serviceReminders.mjs';
export const templates = Object.freeze({
 service: {name:'mwp_service_due_v1',language:'mr',category:'UTILITY',body:'नमस्कार {{1}}, Modern Water Purifier च्या नोंदीनुसार आपल्या वॉटर प्युरिफायरची नियोजित सर्व्हिस तारीख {{2}} आहे. अधिक माहितीसाठी या मेसेजला उत्तर द्या. धन्यवाद.'},
 amc: {name:'mwp_amc_expiry_v1',language:'mr',category:'UTILITY',body:'नमस्कार {{1}}, Modern Water Purifier सोबतचा आपला AMC करार क्रमांक {{2}} दिनांक {{3}} रोजी संपत आहे. हा आपल्या चालू कराराचा माहितीपर संदेश आहे. धन्यवाद.'},
 warranty: {name:'mwp_warranty_expiry_v1',language:'mr',category:'UTILITY',body:'नमस्कार {{1}}, Modern Water Purifier कडील आपल्या वॉटर प्युरिफायरची सध्याची वॉरंटी {{2}} रोजी संपत आहे. वॉरंटीच्या माहितीसाठी या मेसेजला उत्तर द्या. धन्यवाद.'},
 payment: {name:'mwp_payment_due_v1',language:'mr',category:'UTILITY',body:'नमस्कार {{1}}, Modern Water Purifier च्या नोंदीनुसार संदर्भ {{2}} साठी ₹{{3}} पेमेंट बाकी आहे. नियोजित पेमेंट किंवा फॉलो-अप तारीख {{4}} आहे. पेमेंट झाले असल्यास कृपया कळवा. धन्यवाद.'},
 confirmation: {name:'mwp_booking_confirmed_v1',language:'en',category:'UTILITY',body:'Dear {{1}}, your service booking {{2}} with Modern Water Purifier is confirmed for {{3}}. Assigned technician: {{4}}. For assistance, reply to this message. Thank you.'},
 cancellation: {name:'mwp_booking_cancelled_v1',language:'en',category:'UTILITY',body:'Dear {{1}}, your service booking {{2}} with Modern Water Purifier scheduled for {{3}} has been cancelled. For assistance, reply to this message. Thank you.'}
});
const day=x=>typeof x==='string'?x.slice(0,10):'';
const valid=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const label=d=>d.split('-').reverse().join('-');
const clean=x=>String(x??'').replace(/[\r\n\t]+/g,' ').trim().slice(0,120);
const lower=x=>String(x??'').trim().toLowerCase();
export const normalizePhone=x=>{const s=String(x??'').trim();if(!/^[+\d\s()-]+$/.test(s))return null;const m=s.replace(/\D/g,'').match(/^(?:91|0)?([6-9]\d{9})$/);return m?'91'+m[1]:null;};
const cents=x=>Number.isFinite(Number(x))?Math.round(Number(x)*100):NaN;
const render=(t,p)=>t.body.replace(/\{\{(\d+)\}\}/g,(_,n)=>p[Number(n)-1]);
const active=c=>lower(c?.customer_status)==='active';
export function draftReminderQueue({customers=[],bookings=[],amcs=[],history=[],settings,now,consents=[],alreadyQueued=[],limit=20}) {
 if(!valid(now)||!settings||!['service_days','amc_days','warranty_days','payment_days'].every(k=>Number.isInteger(settings[k])&&settings[k]>=0&&settings[k]<=365)||!Number.isInteger(limit)||limit<1||limit>50)throw Error('Invalid dry-run configuration');
 const map=new Map(customers.map(c=>[String(c.id),c]));
 const accepted=new Map();
 for(const item of consents) {
  if(item?.customer_id!=null)accepted.set(String(item.customer_id),item); // latest server-confirmed consent row per customer
 }
 const seen=new Set(alreadyQueued);const rows=[];const excluded=[];
 function add(kind,c,recordId,date,params) {
  const to=normalizePhone(c?.phone),consent=accepted.get(String(c?.id));
  const key=kind+':'+String(recordId)+':'+date;
  if(seen.has(key))return;
  if(!active(c)||!to||!clean(c?.name)||!consent||consent.allowed!==true||normalizePhone(consent.phone)!==to||!Array.isArray(consent.scopes)||!consent.scopes.includes(kind)){excluded.push({kind,reason:'no eligible verified consent'});return;}
  if(params.some(x=>!clean(x)))return;
  seen.add(key);
  const t=templates[kind];const p=params.map(clean);
  rows.push({key,kind,date,to,template:t.name,language:t.language,preview:render(t,p),parameters:p});
 }
 const future=(d,n)=>valid(d)&&d>=now&&d<=shift(now,n);
 const recent=(d,n)=>valid(d)&&d>=shift(now,-30)&&d<=shift(now,n);
 for(const c of buildServiceReminders(customers,bookings,history,now,settings.service_days)) {
  if(recent(c.date,settings.service_days)&&!c.hasOpenBooking)add('service',c,c.id,c.date,[c.name,label(c.date)]);
 }
 for(const a of amcs){
  const end=day(a.end_date),start=day(a.start_date),c=map.get(String(a.customer_id));
  if(lower(a.contract_type)==='amc'&&valid(start)&&start<=now&&future(end,settings.amc_days))add('amc',c,a.id,end,[c?.name,String(a.id),label(end)]);
 }
 for(const c of customers){
  const d=day(c.warranty_expiry_date);
  if(future(d,settings.warranty_days))add('warranty',c,c.id,d,[c.name,label(d)]);
 }
 const pending=[...bookings.filter(b=>lower(b.service_status)!=='cancelled').map(b=>({r:b,ref:'B-'+b.id,amount:b.service_charge})),...amcs.filter(a=>lower(a.contract_type)==='amc').map(a=>({r:a,ref:'A-'+a.id,amount:a.amount}))];
 for(const {r,ref,amount} of pending){
  const c=map.get(String(r.customer_id)),due=day(r.payment_due_date),follow=day(r.payment_followup_date);
  const date=valid(follow)?follow:due; // respect an explicitly scheduled follow-up
  const remaining=cents(amount)-cents(r.paid_amount??0);
  if(remaining>0&&recent(date,settings.payment_days))add('payment',c,ref,date,[c?.name,ref,(remaining/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}),label(date)]);
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.key.localeCompare(b.key));
 return {mode:'DRY_RUN',messages:rows.slice(0,limit),eligible:rows.length,held:Math.max(0,rows.length-limit),excluded};
}
