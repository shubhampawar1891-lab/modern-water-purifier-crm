// A recorded customer request is not an approval. Do not infer cancellation or a new date.
export function hasRecordedCustomerChange(booking){
 const status=String(booking?.service_status||'').trim().toLowerCase();
 if(!['pending','assigned','in_progress'].includes(status))return false;
 return String(booking?.notes||'').split(/\r?\n/).some(line=>line==='Customer QR: CANCELLATION REQUESTED (not cancelled)'||line==='Customer QR: RESCHEDULE REQUESTED (not confirmed)');
}
