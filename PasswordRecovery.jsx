import React,{useState,useEffect,useRef} from 'react';
import {createClient} from '@supabase/supabase-js';
import {recoveryTokens,establishRecoverySession,changeRecoveredPassword,passwordProblem,verifyRecoveryCode,isRecoveryCode,RECOVERY_CODE_MAX,resetRedirect,PRODUCTION_ORIGIN,INVALID_LINK} from './passwordRecovery.mjs';

// Memory-only isolated session. Never load the CRM user session or its data here.
function initialize(){
 const origin=window.location.origin,allowed=import.meta.env.VITE_CRM_RESET_ORIGIN||PRODUCTION_ORIGIN;
 const canCode=Boolean(resetRedirect(origin,allowed));
 const tokens=canCode?recoveryTokens(window.location):null;
 window.history.replaceState(null,'','/?reset=password');
 const client=createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'mwp-isolated-recovery'}
 });
 return {client,origin,allowed,canCode,verifiedPromise:establishRecoverySession(client.auth,tokens)};
}
// Module initialization occurs once even under React StrictMode.
const {client,origin,allowed,canCode,verifiedPromise}=initialize();
export default function PasswordRecovery(){
 const [phase,setPhase]=useState('loading'),[verifiedId,setVerifiedId]=useState(null);
 const [recoveryEmail,setRecoveryEmail]=useState(''),[code,setCode]=useState('');
 const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
 const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const inFlight=useRef(false);
 useEffect(()=>{let alive=true;verifiedPromise.then(id=>{if(alive){setVerifiedId(id);setPhase(id?'ready':canCode?'code':'invalid');}});return()=>{alive=false;};},[]);
 async function verify(e){
 e.preventDefault();if(inFlight.current||phase!=='code')return;
 inFlight.current=true;setBusy(true);setNotice('');
 const id=await verifyRecoveryCode(client.auth,recoveryEmail,code,origin,allowed);
 setCode('');
 if(id){setRecoveryEmail('');setVerifiedId(id);setPhase('ready');}
 else setNotice('कोड चुकीचा किंवा expired आहे. पुन्हा तपासा किंवा नवीन code मागवा.');
 inFlight.current=false;setBusy(false);
 }
 async function save(e){
 e.preventDefault();
 if(inFlight.current||phase!=='ready'||!verifiedId)return;
 const problem=passwordProblem(password,confirmation);
 if(problem){setNotice(problem);return;}
 inFlight.current=true;setBusy(true);setNotice('');
 const result=await changeRecoveredPassword(client.auth,verifiedId,password,confirmation);
 setPassword('');setConfirmation('');
 if(result.updated){
 setVerifiedId(null);setPhase('done');
 setNotice(result.signedOut?'Password बदलला. नवीन password वापरून login करा. / Password updated. Sign in again.':'Password बदलला; इतर sessions logout झाल्याची खात्री नाही. Admin शी संपर्क साधा.');
 }else setNotice('Password बदलता आला नाही. पुन्हा प्रयत्न करा किंवा नवीन reset code मागवा.');
 inFlight.current=false;setBusy(false);
 }
 return <main className="modalBg"><section className="modal" aria-label="Password recovery">
 <div className="mwp-login-brand"><h2>Modern Water Purifier</h2></div>
 <h3>Reset Password / नवीन पासवर्ड</h3>
 {phase==='loading'&&<p role="status">Reset तपासत आहोत...</p>}
 {phase==='invalid'&&<p role="alert">{INVALID_LINK}</p>}
 {phase==='code'&&<form onSubmit={verify}>
 <p>Forgot Password मधून आलेला पूर्ण email code (६–१० अंक) टाका.</p>
 <label>Email<input type="email" autoComplete="email" required value={recoveryEmail} onChange={e=>setRecoveryEmail(e.target.value)}/></label>
 <label>Email code<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" maxLength={RECOVERY_CODE_MAX} required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,RECOVERY_CODE_MAX))}/></label>
 <button type="submit" className="primary" disabled={busy||!isRecoveryCode(code)}>{busy?'Verifying...':'Verify Email Code'}</button>
 </form>}
 {phase==='ready'&&<form onSubmit={save}>
 <label>New password<input type="password" autoComplete="new-password" minLength={12} required value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <label>Confirm password<input type="password" autoComplete="new-password" minLength={12} required value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>
 <p>किमान 12 अक्षरे; अंदाज लावायला कठीण password वापरा.</p>
 <button type="submit" className="primary" disabled={busy}>{busy?'Saving...':'Save New Password'}</button>
 </form>}
 {notice&&<p role="status">{notice}</p>}
 <button type="button" disabled={busy} onClick={()=>window.location.replace('/')}>Back to Login / लॉगिन</button>
 </section></main>;
}
