import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.jsx';
import InstallApp from './InstallApp.jsx';
import './style.css';
createRoot(document.getElementById('root')).render(<React.StrictMode><InstallApp/><App/></React.StrictMode>);
if(import.meta.env.PROD&&'serviceWorker' in navigator){
 const register=()=>navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
 if(document.readyState==='complete')register();else window.addEventListener('load',register,{once:true});
}
