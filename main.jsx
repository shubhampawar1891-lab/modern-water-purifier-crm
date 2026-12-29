import React from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const root = createRoot(document.getElementById('root'));

function StartupMessage({ title, details }) {
  return <main style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:18,background:'#edf4fa',color:'#0f172a'}}>
    <section role="alert" style={{width:'min(100%,460px)',background:'#fff',border:'1px solid #dbe5ee',borderRadius:16,padding:24,boxSizing:'border-box'}}>
      <h2>Modern Water Purifier</h2>
      <h3>{title}</h3>
      <p style={{lineHeight:1.6}}>{details}</p>
      <button type="button" onClick={()=>window.location.reload()} style={{padding:'10px 16px',border:0,background:'#075985',color:'white',borderRadius:8}}>Refresh / पुन्हा प्रयत्न करा</button>
    </section>
  </main>;
}

class AppBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <StartupMessage title="CRM स्क्रीन लोड झाली नाही" details="कृपया Refresh करा. समस्या राहिल्यास Admin शी संपर्क साधा."/>
      : this.props.children;
  }
}

async function start() {
  const missing = [];
  if (!import.meta.env.VITE_SUPABASE_URL?.trim()) missing.push('VITE_SUPABASE_URL');
  if (!import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY');

  if (missing.length) {
    root.render(<StartupMessage title="Database configuration missing" details={'या deployment मध्ये आवश्यक configuration उपलब्ध नाही: '+missing.join(', ')+'. Vercel Environment Variables तपासा.'}/>);
    return;
  }

  try {
    const { default: App } = await import('./App.jsx');
    root.render(<React.StrictMode><AppBoundary><App/></AppBoundary></React.StrictMode>);
  } catch {
    root.render(<StartupMessage title="CRM सुरू झाला नाही" details="Database configuration किंवा app load मध्ये अडचण आली. Admin ला कळवा."/>);
  }
}

start();
