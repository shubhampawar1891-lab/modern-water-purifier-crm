import React,{useState,useEffect,useRef} from 'react';
import {createClient} from '@supabase/supabase-js';
import {recoveryTokens,establishRecoverySession,changeRecoveredPassword,passwordProblem,INVALID_LINK} from './passwordRecovery.mjs';

// Memory-only isolated session. Never load the CRM user session or its data here.
function initialize(){
 const tokens=recoveryTokens(window.location);
 window.history.replaceState(null,'','/?reset=password');
 const client=createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'mwp-isolated-recovery'}
 });
 return {client,verifiedPromise:establishRecoverySession(client.auth,tokens)};
}
// Module initialization occurs once even under React StrictMode.
const {client,verifiedPromise}=initialize();
export default function PasswordRecovery(){
 const [phase,setPhase]=useState('loading'),[verifiedId,setVerifiedId]=useState(null);
 const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
 const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const inFlight=useRef(false);
 useEffect(()=>{let alive=true;verifiedPromise.then(id=>{if(alive){setVerifiedId(id);setPhase(id?'ready':'invalid');}});return()=>{alive=false;};},[]);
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
 }else setNotice('Password बदलता आला नाही. पुन्हा प्रयत्न करा किंवा नवीन reset link मागवा.');
 inFlight.current=false;setBusy(false);
 }
 return <main className="modalBg"><section className="modal" aria-label="Password recovery">
 <div className="mwp-login-brand"><h2>Modern Water Purifier</h2></div>
 <h3>Reset Password / नवीन पासवर्ड</h3>
 {phase==='loading'&&<p role="status">Reset link तपासत आहोत...</p>}
 {phase==='invalid'&&<p role="alert">{INVALID_LINK}</p>}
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
