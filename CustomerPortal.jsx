import React,{useState} from 'react';
import {Droplets,ShieldCheck,Smartphone,CalendarDays,Wrench,FileText,ChevronRight,ArrowLeft,CheckCircle2} from 'lucide-react';
import './customer-portal.css';

export default function CustomerPortal(){
 const [name,setName]=useState(''),[phone,setPhone]=useState(''),[preview,setPreview]=useState(false),[notice,setNotice]=useState(false);
 const valid=name.trim().length>0&&/^[6-9][0-9]{9}$/.test(phone);
 return <div className="cp-shell">
  <header className="cp-header"><div className="cp-brand"><span className="cp-logo"><Droplets size={25}/></span><div><b>Modern Water Purifier</b><small>ग्राहक सुविधा / Customer Portal</small></div></div></header>
  <main className="cp-main">
  {!preview?<><div className="cp-intro"><h1>माझे वॉटर प्युरिफायर</h1><p>My water purifier</p></div>
  <section className="cp-card"><div className="cp-heading"><span className="cp-symbol"><Smartphone size={24}/></span><div><h2>ग्राहक लॉगिन</h2><p>Customer login</p></div></div>
   <form onSubmit={e=>{e.preventDefault();if(valid)setNotice(true)}} className="cp-form">
    <label>ग्राहकाचे नाव / Full name<input autoComplete="name" required maxLength={150} value={name} onChange={e=>{setName(e.target.value);setNotice(false)}} placeholder="नाव टाका"/></label>
    <label>नोंदणीकृत मोबाईल / Registered mobile<div className="cp-phone"><span>+91</span><input autoComplete="tel-national" inputMode="numeric" type="tel" required pattern="[6-9][0-9]{9}" maxLength={10} value={phone} onChange={e=>{setPhone(e.target.value.replace(/\D/g,'').slice(0,10));setNotice(false)}} placeholder="10 digit mobile number"/></div></label>
    <button className="cp-primary" type="submit" disabled={!valid}>SMS OTP पाठवा / Send OTP <ChevronRight size={18}/></button>
   </form>
   <div className="cp-status" role="status"><ShieldCheck size={19}/><span>{notice?'SMS अजून सुरू केलेला नाही. OTP पाठवलेला नाही; तुमची माहिती जतन केलेली नाही.':'SMS पडताळणी लवकरच उपलब्ध होईल. सध्या हा फक्त पूर्वावलोकन फॉर्म आहे.'}</span></div>
  </section><button type="button" className="cp-preview" onClick={()=>{setName('');setPhone('');setNotice(false);setPreview(true)}}>ग्राहकाला काय दिसेल? / View sample <ChevronRight size={18}/></button>
  </>:<><button className="cp-back" onClick={()=>setPreview(false)}><ArrowLeft size={17}/> लॉगिनकडे परत / Back</button><div className="cp-demo">नमुना माहिती / Demo only — खरा ग्राहक डेटा नाही</div><div className="cp-intro"><h1>माझे वॉटर प्युरिफायर</h1><p>Sample customer</p></div>
   <section className="cp-card"><div className="cp-heading"><span className="cp-symbol"><Droplets size={24}/></span><div><h2>RO Water Purifier</h2><p>Sample model · MH-001</p></div></div><div className="cp-grid"><div><small>Installation / इंस्टॉलेशन</small><b>01-04-2026</b></div><div><small>Next service / पुढील सर्व्हिस</small><b>01-04-2027</b></div></div></section>
   <section className="cp-card"><h2><ShieldCheck size={20}/> AMC & Warranty</h2><div className="cp-grid"><div><small>Warranty</small><b>31-03-2027</b></div><div><small>AMC</small><b>Not started</b></div></div></section>
   <section className="cp-card"><h2><Wrench size={20}/> सेवा इतिहास / Service history</h2><div className="cp-history"><CheckCircle2 size={19}/><div><b>Regular service</b><p><CalendarDays size={14}/> 01-12-2026</p><p>Filter cleaned · PP filter replaced</p></div></div><div className="cp-history"><CheckCircle2 size={19}/><div><b>Installation</b><p><CalendarDays size={14}/> 01-04-2026</p><p>Machine installed and tested.</p></div></div></section>
   <section className="cp-card"><h2><FileText size={20}/> बिल आणि पेमेंट / Bills</h2><div className="cp-grid"><div><small>Service charge</small><b>₹350</b></div><div><small>Pending / बाकी</small><b>₹0</b></div></div><p className="cp-muted">खरे बिल SMS पडताळणीनंतर उपलब्ध होईल.</p></section>
   <section className="cp-card"><h2>नवीन सर्व्हिस / Book service</h2><button type="button" className="cp-primary" disabled>Booking — SMS जोडल्यावर उपलब्ध</button></section>
  </>}
  <footer>© {new Date().getFullYear()} Modern Water Purifier</footer>
  </main></div>;
}
