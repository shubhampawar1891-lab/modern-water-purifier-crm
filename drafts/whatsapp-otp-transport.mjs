// OFFLINE DRAFT: construct requests and interpret responses only.
// Call from existing authorized booking-otp Edge Function after its reserve RPC.
// Do not import in a client bundle and do not log generated request data.
export function buildOtpRequest({destination,otp,phoneNumberId,apiVersion,templateName,language='en_US'}){
 const raw=String(destination??'').trim();
 if(!/^[+\d\s()-]+$/.test(raw))throw Error('Invalid destination');
 const match=raw.replace(/\D/g,'').match(/^(?:91|0)?([6-9]\d{9})$/);
 if(!match||typeof otp!=='string'||!/^\d{6}$/.test(otp))throw Error('Invalid OTP/destination');
 if(typeof phoneNumberId!=='string'||!/^\d{5,32}$/.test(phoneNumberId)||typeof apiVersion!=='string'||!/^v\d{1,2}\.\d{1,2}$/.test(apiVersion)||typeof templateName!=='string'||!/^[a-z0-9_]{1,128}$/.test(templateName)||!['en_US','mr'].includes(language))throw Error('Invalid server configuration');
 const text={type:'text',text:otp};
 return {url:'https://graph.facebook.com/'+apiVersion+'/'+phoneNumberId+'/messages',payload:{
  messaging_product:'whatsapp',recipient_type:'individual',to:'91'+match[1],type:'template',
  template:{name:templateName,language:{code:language},components:[
    {type:'body',parameters:[{...text}]},
    {type:'button',sub_type:'url',index:'0',parameters:[{...text}]}
  ]}
 }};
}
export function interpretOtpResponse(httpStatus,body){
 // Accept only explicit provider message id. It is not proof of delivery.
 // Holds/timeouts are uncertain: do not blindly retry or double-charge.
 if(!Number.isInteger(httpStatus)||httpStatus<200||httpStatus>=300||body?.error)return {accepted:false,reference:null,state:'rejected_or_unknown'};
 const item=body?.messages?.length===1?body.messages[0]:null;
 const id=item?.id;
 if(typeof id!=='string'||!/^wamid\.[A-Za-z0-9_+=/.-]{1,194}$/.test(id))return {accepted:false,reference:null,state:'unknown'};
 if(item.message_status==='held_for_quality_assessment')return {accepted:false,reference:id,state:'held'};
 if(item.message_status&&item.message_status!=='accepted')return {accepted:false,reference:id,state:'unknown'};
 return {accepted:true,reference:id,state:'accepted_not_delivered'};
}
