import React,{useRef,useState} from 'react';
const section={border:'1px solid #cbd5e1',borderRadius:12,padding:14,marginTop:16,background:'#f8fafc',color:'#0f172a'};
const button={border:0,borderRadius:8,background:'#087e9b',color:'#fff',padding:'12px 14px',fontWeight:700,width:'100%',marginTop:10};
const errors={payment_conflict:'आधीचे पेमेंट बदलले आहे. Refresh करून पुन्हा तपासा.',invalid_payment:'बिल, जमा रक्कम किंवा पेमेंट तारीख तपासा. बाकीपेक्षा जास्त पेमेंट नोंदवू शकत नाही.',digital_bill:'या booking साठी digital bill जोडले आहे. त्याचे पेमेंट स्वतंत्र Billing मध्ये नोंदवा; इथे बिल बदलू नका आणि नवीन पेमेंट 0 ठेवा.',not_configured:'SMS सेवा अजून जोडलेली नाही. OTP पाठवणे व पडताळणी सध्या उपलब्ध नाही.',invalid_or_expired:'सक्रिय OTP नाही किंवा रिपोर्ट/ग्राहक माहिती बदलली आहे. Technician कडून नवीन OTP पाठवा.',invalid_otp:'चुकीचा OTP. बिलावरील 6 अंक तपासा.',attempt_limit:'OTP ब्लॉक झाला. Technician कडून नवीन OTP मागवा.'};
export default function BookingOtp({supabase,bookingId,mode,onCompleted,booking}){
 const send=mode==='send';
 const [otp,setOtp]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[ok,setOk]=useState(false);
 const [charge,setCharge]=useState(String(booking?.service_charge??0)),[received,setReceived]=useState(''),[method,setMethod]=useState('Cash'),[reference,setReference]=useState(''),[due,setDue]=useState('');
 const dateParts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
 const today=dateParts.year+'-'+dateParts.month+'-'+dateParts.day;
 const [paymentDate,setPaymentDate]=useState(today);
 const previous=Number(booking?.paid_amount??0);
 const total=Number(charge),newPayment=Number(received),balance=Math.round((total-previous-newPayment)*100)/100;
 const validMoney=(v)=>/^\d+(\.\d{1,2})?$/.test(v)&&Number(v)<=1000000000;
 const valid=!!booking&&validMoney(charge)&&validMoney(received)&&balance>=0&&(newPayment===0||!!paymentDate);
 const money=(n)=>'₹'+Number(n).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
 const field={display:'block',width:'100%',boxSizing:'border-box',padding:12,marginTop:6,border:'1px solid #cbd5e1',borderRadius:8,background:'#fff',color:'#0f172a',fontSize:16};
 const group={display:'block',fontWeight:600,marginTop:12};
 const lock=useRef(false);
 async function act(){
  if(lock.current||(!send&&(!/^\d{6}$/.test(otp)||!valid)))return;
  lock.current=true;setBusy(true);setMessage('');setOk(false);
  try{
   const {data,error}=await supabase.functions.invoke('booking-otp',{body:{action:send?'send':'verify',bookingId:Number(bookingId),...(send?{}:{otp,charge:total,amount:newPayment,expectedPaid:previous,method:newPayment>0?method:null,paymentDate:newPayment>0?paymentDate:null,dueDate:balance>0?(due||null):null,reference})}});
   if(error)throw error;
   if(data?.status==='completed'&&!send){setOtp('');setOk(true);setMessage('Call Close यशस्वी!');await onCompleted?.();}
   else if(data?.status==='sent'&&send){setOk(true);setMessage('OTP पाठवण्याची विनंती स्वीकारली. ग्राहकाकडून OTP घेऊन हस्तलिखित बिलावर नोंदवा.');}
   else setMessage(errors[data?.status]||data?.message||'OTP सेवा उपलब्ध नाही.');
  }catch{setMessage('OTP सेवा उपलब्ध नाही. SMS सेटअप किंवा इंटरनेट तपासा.');}
  finally{lock.current=false;setBusy(false);}
 }
 return <section style={section} aria-label={send?'Send customer OTP':'Office call close'}>
  <h3 style={{margin:'0 0 8px'}}>{send?'ग्राहक OTP / Send OTP':'Call Close / OTP पडताळणी'}</h3>
  <p style={{fontSize:13,lineHeight:1.6,color:'#475569'}}>{send?'रिपोर्ट सेव्ह झाल्यावर ग्राहकाला OTP पाठवा. ग्राहकाकडून मिळालेला OTP हस्तलिखित बिलावर लिहा. Call Close फक्त ऑफिस Staff करेल.':'बिलाचा फोटो आणि वापरलेल्या साहित्याची नोंद आधी सेव्ह करा. हस्तलिखित बिलावरील ग्राहकाचा OTP इथे टाका. योग्य OTP नंतरच Call Close होईल आणि सेव्ह केलेले साहित्य स्टॉकमधून कमी होईल.'}</p>
  {!send&&<><label style={group}>हस्तलिखित बिलाची एकूण रक्कम (₹)<input style={field} type="number" min="0" step="0.01" inputMode="decimal" value={charge} onChange={e=>setCharge(e.target.value)} disabled={busy}/></label>
  <p>आधी जमा / Already paid: <b>{money(previous)}</b></p>
  <label style={group}>आता नवीन मिळालेले पेमेंट (₹)<input style={field} type="number" min="0" step="0.01" inputMode="decimal" placeholder="पेमेंट नसेल तर 0" value={received} onChange={e=>setReceived(e.target.value)} disabled={busy}/></label>
  {newPayment>0&&<><label style={group}>Payment Method<select style={field} value={method} onChange={e=>setMethod(e.target.value)} disabled={busy}>{['Cash','UPI','Bank Transfer','Card','Other'].map(m=><option key={m}>{m}</option>)}</select></label><label style={group}>पेमेंट मिळाल्याची तारीख<input style={field} type="date" value={paymentDate} max={today} onChange={e=>setPaymentDate(e.target.value)} disabled={busy}/></label><label style={group}>Reference (optional)<input style={field} value={reference} maxLength={250} onChange={e=>setReference(e.target.value)} disabled={busy}/></label></>}
  <p style={{fontWeight:700,color:balance<0?'#b91c1c':'#0f172a'}}>बाकी / Pending: {money(balance)}</p>
  {balance>0&&<label style={group}>बाकी पेमेंटची तारीख (ऐच्छिक)<input style={field} type="date" value={due} onChange={e=>setDue(e.target.value)} disabled={busy}/></label>}
  <p style={{fontSize:12,color:'#475569'}}>AMC चे मूळ पेमेंट किंवा Digital Bill चे पेमेंट इथे पुन्हा नोंदवू नका. फक्त या हस्तलिखित बिलाची रक्कम आणि नवीन प्राप्त पेमेंट भरा.</p>
  <label style={{display:'block',fontWeight:600}}>Customer OTP (6 digits)<input type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={otp} onChange={e=>{setOtp(e.target.value.replace(/[^0-9]/g,'').slice(0,6));setMessage('')}} disabled={busy} style={{display:'block',width:'100%',boxSizing:'border-box',padding:12,marginTop:8,border:'1px solid #cbd5e1',borderRadius:8,background:'#fff',color:'#0f172a',fontSize:18}}/></label></>}
  <button type="button" style={button} disabled={busy||(!send&&(otp.length!==6||!valid))} onClick={act}>{busy?'Please wait...':send?'Send OTP / ग्राहकाला OTP पाठवा':'Verify OTP & Close Call'}</button>
  {message&&<p role="status" style={{color:ok?'#15803d':'#b91c1c',fontWeight:600}}>{message}</p>}
  <p style={{fontSize:12,color:'#64748b'}}>OTP ला वेळेची मर्यादा नाही; एकदाच वापरता येतो. नवीन OTP पाठवल्यास जुना रद्द होतो. SMS सेवा जोडल्यावरच ही सुविधा चालेल.</p>
 </section>;
}
