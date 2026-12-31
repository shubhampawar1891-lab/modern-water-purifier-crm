// No contact is sent automatically. Generate an English, reviewable WhatsApp draft.
export const indiaToday=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
const clean=v=>String(v??'').replace(/[\r\n\t]+/g,' ').trim();
const phoneNumber=value=>{
 const raw=String(value??'').trim();
 if(!/^[+\d\s()\-]+$/.test(raw))return null;
 const m=raw.replace(/\D/g,'').match(/^(?:91|0)?([6-9]\d{9})$/);
 return m?'91'+m[1]:null;
};
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function bookingConfirmation(booking,customer,technician,today=indiaToday()){
 if(!booking?.id||booking.service_status!=='pending'||!booking.technician_id||!booking.customer_id)return null;
 if(!customer||String(customer.id)!==String(booking.customer_id)||!technician||String(technician.id)!==String(booking.technician_id))return null;
 if(String(technician.status||'').toLowerCase()==='inactive')return null;
 const mobile=phoneNumber(customer.phone),name=clean(customer.name),tech=clean(technician.technician_name),date=booking.scheduled_date;
 if(!mobile||!name||!tech||!validDate(date)||date<today)return null;
 const formatted=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
 const message=['Dear '+name+',','Your service booking with Modern Water Purifier is confirmed.','Booking ID: #'+clean(booking.id),'Service Date: '+formatted,'Assigned Technician: '+tech,'For any assistance, please call 9325579521.','Thank you,','Modern Water Purifier'].join('\n');
 return {message,href:'https://wa.me/'+mobile+'?text='+encodeURIComponent(message)};
}
