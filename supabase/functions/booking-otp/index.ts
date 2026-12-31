import { createClient } from 'npm:@supabase/supabase-js@2';
const allowedOrigins=new Set(['https://modern-water-purifier-crm.vercel.app','https://modern-water-purifier-crm.pages.dev','https://crm.modernwaterpurifier.in']);
function requestHeaders(origin:string|null){
 const headers:Record<string,string>={'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(origin!==null&&allowedOrigins.has(origin))headers['Access-Control-Allow-Origin']=origin;
 return headers;
}
const hmac=async(key:string,value:string)=>{
 const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
};
function generateCode(){const bytes=new Uint32Array(1);do{crypto.getRandomValues(bytes)}while(bytes[0]>=4294000000);return String(bytes[0]%1000000).padStart(6,'0')}
Deno.serve(async(req)=>{
 const origin=req.headers.get('Origin');
 const headers=requestHeaders(origin);
 const reply=(status:string,message?:string,httpStatus=200)=>new Response(JSON.stringify({status,message}),{headers,status:httpStatus});
 if(origin!==null&&!allowedOrigins.has(origin))return reply('error','Origin not allowed',403);
 if(req.method==='OPTIONS')return new Response(null,{headers,status:204});
 if(req.method!=='POST')return reply('error','Invalid request');
 try{
 const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return reply('error','Login required');
 const url=Deno.env.get('SUPABASE_URL')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authError}=await db.auth.getUser(token);
 if(authError||!auth.user)return reply('error','Login required');
 const {action,bookingId,otp,charge,amount,expectedPaid,method,paymentDate,dueDate,reference}=await req.json();
 if(!['send','verify'].includes(action)||!Number.isSafeInteger(bookingId)||bookingId<=0)return reply('error','Invalid request');
 if(action==='verify'&&(typeof otp!=='string'||!/^\d{6}$/.test(otp)))return reply('invalid_otp','Enter six digits');
 const {data:context,error:contextError}=await db.rpc('crm_sms_context',{p_actor_id:auth.user.id,p_booking_id:bookingId,p_action:action});
 const key=Deno.env.get('CRM_OTP_HMAC_KEY')||'',endpoint=Deno.env.get('CRM_SMS_ENDPOINT')||'',smsToken=Deno.env.get('CRM_SMS_TOKEN')||'';
 // No provider is enabled until its approved adapter and credentials are configured.
 if(key.length<32||!endpoint||!smsToken)return reply('not_configured','SMS सेवा अजून जोडलेली नाही.');
 if(contextError||!context?.destination)return reply('invalid_or_expired','Access, report or active OTP unavailable');
 const destination=context.destination;
 const phoneMac=await hmac(key,'phone:'+destination);
 if(action==='verify'){
  const candidate=await hmac(key,'otp:'+context.challenge_id+':'+otp);
  const {data,error}=await db.rpc('crm_sms_verify_payment',{p_actor_id:auth.user.id,p_booking_id:bookingId,p_challenge_id:context.challenge_id,p_candidate_mac:candidate,p_phone_mac:phoneMac,p_destination:destination,p_charge:charge,p_amount:amount,p_expected_paid:expectedPaid,p_method:method??null,p_payment_date:paymentDate??null,p_due_date:dueDate??null,p_reference:typeof reference==='string'?reference.slice(0,250):null});
  return error?reply('error','Call Close झाले नाही. Stock व booking तपासा.'):reply(String(data));
 }
 const providerUrl=new URL(endpoint);
 if(providerUrl.protocol!=='https:')return reply('not_configured','SMS endpoint not configured');
 const challenge=crypto.randomUUID(),code=generateCode(),otpMac=await hmac(key,'otp:'+challenge+':'+code);
 const {error:reserveError}=await db.rpc('crm_sms_reserve',{p_actor_id:auth.user.id,p_booking_id:bookingId,p_challenge_id:challenge,p_otp_mac:otpMac,p_phone_mac:phoneMac,p_destination:destination});
 if(reserveError)return reply('error','OTP request unavailable. Report, mobile and resend limit तपासा.');
 let accepted=false,providerReference:null|string=null;
 try{
  // Adapter must acknowledge acceptance explicitly. Never log payload or OTP.
  const response=await fetch(providerUrl,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+smsToken,'Content-Type':'application/json'},body:JSON.stringify({destination,booking_id:bookingId,otp:code}),signal:AbortSignal.timeout(12000)});
  if(response.ok){const result=await response.json();accepted=result.accepted===true;providerReference=typeof result.reference==='string'?result.reference.slice(0,200):null;}
 }catch{/* do not expose provider errors */}
 const {data:marked,error:markError}=await db.rpc('crm_sms_delivery',{p_actor_id:auth.user.id,p_challenge_id:challenge,p_sent:accepted,p_reference:providerReference});
 if(!accepted||markError||marked!==true)return reply('error','OTP पाठवला गेला याची पुष्टी नाही. पुन्हा प्रयत्न करा.');
 return reply('sent','ग्राहकाला OTP पाठवण्याची विनंती स्वीकारली.');
 }catch{return reply('error','OTP सेवा उपलब्ध नाही. पुन्हा प्रयत्न करा.')}
});