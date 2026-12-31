import React from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import {isPublicServiceOrigin} from './portalRoutes.mjs';
import {resolveEntryRoute} from './entryRoute.mjs';

const root=createRoot(document.getElementById('root'));
function StartupMessage({title,details}){
 return <main style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:18,background:'#edf4fa',color:'#0f172a'}}><section role="alert" style={{width:'min(100%,460px)',background:'#fff',border:'1px solid #dbe5ee',borderRadius:16,padding:24}}><h2>Modern Water Purifier</h2><h3>{title}</h3><p style={{lineHeight:1.6,overflowWrap:'anywhere'}}>{details}</p><button className="primary" type="button" onClick={()=>window.location.reload()}>Refresh / पुन्हा प्रयत्न करा</button></section></main>;
}
class AppBoundary extends React.Component{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?<StartupMessage title="CRM स्क्रीन लोड झाली नाही" details="पुन्हा प्रयत्न करा. समस्या राहिल्यास Admin शी संपर्क साधा."/>:this.props.children;}
}
async function start(){
 try{
  const entry=resolveEntryRoute(window.location);
  if(entry==='customer'){
   const {default:CustomerPortal}=await import('./CustomerPortal.jsx');
   root.render(<React.StrictMode><AppBoundary><CustomerPortal publicService={isPublicServiceOrigin(window.location)}/></AppBoundary></React.StrictMode>);
   return;
  }
  if(entry==='recovery'){
   if(!import.meta.env.VITE_SUPABASE_URL?.trim()||!import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()){
    root.render(<StartupMessage title="Database configuration missing" details="CRM administrator शी संपर्क साधा."/>);return;
   }
   const {default:PasswordRecovery}=await import('./PasswordRecovery.jsx');
   root.render(<React.StrictMode><AppBoundary><PasswordRecovery/></AppBoundary></React.StrictMode>);
   return;
  }
  const missing=[];
  if(!import.meta.env.VITE_SUPABASE_URL?.trim())missing.push('VITE_SUPABASE_URL');
  if(!import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim())missing.push('VITE_SUPABASE_PUBLISHABLE_KEY');
  if(missing.length){root.render(<StartupMessage title="Database configuration missing" details={'या deployment मध्ये configuration उपलब्ध नाही: '+missing.join(', ')+'. Hosting Environment Variables तपासा.'}/>);return;}
  const [{default:App},{default:InstallApp}]=await Promise.all([import('./App.jsx'),import('./InstallApp.jsx')]);
  root.render(<React.StrictMode><AppBoundary><InstallApp/><App/></AppBoundary></React.StrictMode>);
 }catch{root.render(<StartupMessage title="CRM सुरू झाला नाही" details="Database configuration किंवा app load मध्ये अडचण आली. Admin ला कळवा."/>);}
}
start();
if(import.meta.env.PROD&&'serviceWorker' in navigator){
 const register=()=>navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
 if(document.readyState==='complete')register();else window.addEventListener('load',register,{once:true});
}
