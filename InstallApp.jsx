import React,{useEffect,useState} from 'react';

let installEvent=null;
const isStandalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
window.addEventListener('beforeinstallprompt',e=>{
 e.preventDefault();installEvent=e;window.dispatchEvent(new Event('mwp-install-ready'));
});
window.addEventListener('appinstalled',()=>{installEvent=null;});
export default function InstallApp(){
 const [standalone,setStandalone]=useState(isStandalone);
 const [ready,setReady]=useState(!!installEvent);
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  const media=window.matchMedia('(display-mode: standalone)');
  const sync=()=>{setStandalone(isStandalone());setReady(!!installEvent)};
  const installed=()=>{setStandalone(true);setOpen(false)};
  window.addEventListener('mwp-install-ready',sync);
  window.addEventListener('appinstalled',installed);
  media.addEventListener?.('change',sync);sync();
  return()=>{window.removeEventListener('mwp-install-ready',sync);window.removeEventListener('appinstalled',installed);media.removeEventListener?.('change',sync)};
 },[]);
 if(standalone)return null;
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const android=/Android/i.test(navigator.userAgent);
 const mobile=ios||android||window.matchMedia('(max-width: 768px)').matches;
 if(!mobile&&!ready)return null;
 async function install(){
  if(!installEvent){setOpen(v=>!v);return}
  const event=installEvent;installEvent=null;setReady(false);setBusy(true);
  try{await event.prompt();const choice=await event.userChoice;if(choice.outcome!=='accepted')setOpen(true)}
  catch{setOpen(true)}finally{setBusy(false)}
 }
 return <aside aria-label="Install CRM app" style={{padding:'8px 14px',background:'#e3f2f5',color:'#16445a',borderBottom:'1px solid #c5e1e8',fontSize:14}}>
 <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}>
 <span style={{fontWeight:600}}>Modern Water Purifier</span>
 <button type="button" disabled={busy} onClick={install} style={{minHeight:40,background:'#117b96',color:'white',border:0,borderRadius:9,padding:'8px 14px',fontWeight:600}}>{busy?'Opening…':'Install App / ॲप इन्स्टॉल'}</button>
 </div>
 {open&&<div style={{margin:'8px 0 4px',lineHeight:1.6}}>
 {ios?<p>Safari मध्ये CRM लिंक उघडा → Share → Add to Home Screen → Open as Web App → Add.</p>:android?<p>Chrome मध्ये CRM लिंक उघडा → ⋮ Menu → Install app किंवा Add to Home screen.</p>:<p>Chrome किंवा Edge च्या मेनूमध्ये Install app पर्याय वापरा.</p>}
 <p>ChatGPT / WhatsApp मधून उघडले असल्यास मूळ Safari किंवा Chrome मध्ये लिंक उघडा. ॲप वापरण्यास इंटरनेट आवश्यक आहे.</p>
 <button type="button" onClick={()=>setOpen(false)}>Close / बंद करा</button></div>}
 </aside>;
}
