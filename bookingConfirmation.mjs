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

export function bookingCancellation(booking,customer,technician){
 if(!booking?.id||booking.service_status!=='cancelled'||!booking.customer_id)return {};
 const date=booking.scheduled_date;
 const formatted=validDate(date)?new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')):null;
 const result={};
 const bookingId='#'+clean(booking.id), name=clean(customer?.name),mobile=phoneNumber(customer?.phone);
 if(customer&&String(customer.id)===String(booking.customer_id)&&name&&mobile){
  const message=['Dear '+name+',','Your service booking with Modern Water Purifier has been cancelled.','Booking ID: '+bookingId,...(formatted?['Original Service Date: '+formatted]:[]),'To reschedule or book again, please call 9325579521.','Thank you,','Modern Water Purifier'].join('\n');
  result.customer={message,href:'https://wa.me/'+mobile+'?text='+encodeURIComponent(message)};
 }
 const techName=clean(technician?.technician_name),techMobile=phoneNumber(technician?.phone_number);
 if(booking.technician_id&&technician&&String(technician.id)===String(booking.technician_id)&&techName&&techMobile){
  const message=['Dear '+techName+',','Booking '+bookingId+' has been cancelled by the office.',...(formatted?['Original Service Date: '+formatted]:[]),'Please do not visit the customer for this booking.','Modern Water Purifier'].join('\n');
  result.technician={message,href:'https://wa.me/'+techMobile+'?text='+encodeURIComponent(message)};
 }
 return result;
}
export function addCancellationNote(notes,reason){
 const cleaned=String(reason??'').trim();
 if(!cleaned||cleaned.length>500)throw Error('Cancellation reason required (1–500 characters).');
 const combined=[String(notes??'').trim(),'Cancellation reason: '+cleaned].filter(Boolean).join('\n');
 if(combined.length>2000)throw Error('Booking notes too long. Shorten the notes before saving the cancellation reason.');
 return combined;
}
