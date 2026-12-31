import React from 'react';
import {bookingConfirmation,bookingCancellation} from './bookingConfirmation.mjs';
const style={display:'inline-flex',justifyContent:'center',alignItems:'center',gap:6,minHeight:44,color:'#166534',background:'#ecfdf5',border:'1px solid #86efac',borderRadius:8,padding:'8px 10px',fontWeight:650,fontSize:13,textDecoration:'none',whiteSpace:'normal',maxWidth:'100%',boxSizing:'border-box'};
function DraftLink({draft,label,aria,kind='confirm'}){
 if(!draft)return null;
 return <a className={'mwp-'+kind+'-link'} href={draft.href} target="_blank" rel="noopener noreferrer" aria-label={aria} title="Review the English message and send it yourself in WhatsApp" style={style}>{label}</a>;
}
export default function BookingConfirmation({booking,customer,technician,disabled=false}){
 const draft=bookingConfirmation(booking,customer,technician),cancel=bookingCancellation(booking,customer,technician);
 if(!draft&&!cancel.customer&&!cancel.technician)return null;
 if(disabled)return <span aria-disabled="true" style={{color:'#64748b',fontSize:12}}>Message unavailable while saving</span>;
 return <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
  <DraftLink draft={draft} label="Confirm Booking · WhatsApp" aria="Booking confirmation WhatsApp draft" kind="confirmation"/>
  <DraftLink draft={cancel.customer} label="Cancel Confirmation · WhatsApp" aria="Customer cancellation WhatsApp draft" kind="cancellation"/>
  <DraftLink draft={cancel.technician} label="Notify Technician · WhatsApp" aria="Technician cancellation WhatsApp draft" kind="technician-cancellation"/>
 </div>;
}
