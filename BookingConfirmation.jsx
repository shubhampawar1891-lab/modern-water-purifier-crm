import React from 'react';
import {bookingConfirmation} from './bookingConfirmation.mjs';
export default function BookingConfirmation({booking,customer,technician,disabled=false}){
 const draft=bookingConfirmation(booking,customer,technician);
 if(!draft)return null;
 if(disabled)return <span aria-disabled="true" style={{color:'#64748b',fontSize:12}}>Booking confirmation unavailable while saving</span>;
 return <a className="mwp-confirmation-link" href={draft.href} target="_blank" rel="noopener noreferrer"
 aria-label="Booking confirmation WhatsApp draft" title="Review the English message and send it yourself in WhatsApp"
 style={{display:'inline-flex',justifyContent:'center',alignItems:'center',gap:6,minHeight:44,color:'#166534',background:'#ecfdf5',border:'1px solid #86efac',borderRadius:8,padding:'8px 10px',fontWeight:650,fontSize:13,textDecoration:'none',whiteSpace:'normal',maxWidth:'100%',boxSizing:'border-box'}}>
 Confirm Booking · WhatsApp
 </a>;
}
