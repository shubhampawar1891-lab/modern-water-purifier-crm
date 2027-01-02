// Local review helpers. OCR is only a suggestion; nothing is persisted until reviewed.
export const CARD_BUCKET='crm-service-card-photos';
export const CARD_MAX_BYTES=5*1024*1024;
export const CARD_TYPES=['','New Machine','AMC','One-time Work'];
const text=(v,max=300)=>String(v??'').trim().slice(0,max);
const ISO=/^\d{4}-\d{2}-\d{2}$/;
export function cardDate(value){
 const s=text(value,30); if(!s)return '';
 let d=s;const m=s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})$/);
 if(m){const year=m[3].length===2?'20'+m[3]:m[3];d=`${year}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;}
 if(!ISO.test(d)||d<'1900-01-01'||d>'2100-12-31')return '';
 const dt=new Date(d+'T00:00:00Z');return Number.isFinite(+dt)&&dt.toISOString().slice(0,10)===d?d:'';
}
export function cardPhone(v){let s=String(v??'').replace(/[\s()+.\-]/g,'');if(/^91\d{10}$/.test(s))s=s.slice(2);if(/^0\d{10}$/.test(s))s=s.slice(1);return /^[6-9]\d{9}$/.test(s)?s:'';}
export function blankCard(){return{name:'',phone:'',alternate:'',address:'',area:'',model:'',installation:'',lastService:'',nextService:'',customerType:'',note:'',coverage:[],visits:[]};}
export const blankCoverage=()=>({type:'',start:'',end:'',charged:''});
export const blankVisit=()=>({date:'',kind:'',work:'',parts:'',charged:'',paid:'',paidDate:''});
const STOP=/^(MOBILE|PHONE|WARRANTY|CONTRACT|CUSTOMER CODE|MODEL|DATE OF INSTALLATION|VISIT DATE|SERVICE INCLUDES|SERVICE CARD|HEL[P]? LINE)/i;
const DATES=/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.\-]\d{1,2}[/.\-](?:\d{4}|\d{2}))\b/g;
const linesOf=s=>String(s??'').replace(/\r/g,'').split('\n').map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean);
function findValue(lines,re,stop=STOP){const i=lines.findIndex(l=>re.test(l));if(i<0)return '';const end=lines[i].replace(re,'').replace(/^[:\s-]+/,'').trim();if(end&&!stop.test(end))return end;return lines[i+1]&&!stop.test(lines[i+1])?lines[i+1]:'';}
function dateMatches(s){return (s.match(DATES)||[]).map(cardDate).filter(Boolean);}
function phoneCandidates(s){return [...new Set((s.match(/(?:\+?91[\s.-]?)?[6-9]\d{4}[\s.-]?\d{5}/g)||[]).map(cardPhone).filter(Boolean))];}
export function parseServiceCardOCR(raw){
 const lines=linesOf(raw);const out=blankCard();
 const n=lines.findIndex(l=>/CUSTOMER\s+NAME\s*(?:&|AND)?\s*ADDRESS/i.test(l));
 if(n>=0){const rest=lines[n].replace(/^.*?CUSTOMER\s+NAME\s*(?:&|AND)?\s*ADDRESS\s*[:\-]?\s*/i,'');let block=[];if(rest&&!STOP.test(rest))block.push(rest);for(let j=n+1;j<Math.min(lines.length,n+5)&&!STOP.test(lines[j]);j++)block.push(lines[j]);out.name=text(block[0]);out.address=text(block.slice(1).join(', '),500);}
 // Only extract phones in the customer MOBILE field, not the business helpline.
 const m=lines.findIndex(l=>/^MOBILE\b/i.test(l));
 if(m>=0){const candidates=phoneCandidates(lines[m]+' '+(lines[m+1]&&!STOP.test(lines[m+1])?lines[m+1]:''));out.phone=candidates[0]||'';out.alternate=candidates[1]||'';}
 out.model=text(findValue(lines,/^MODEL\s*[:\-]?\s*/i),100);
 const install=findValue(lines,/^DATE\s+OF\s+INSTALLATION\s*[:\-]?\s*/i);
 out.installation=dateMatches(install)[0]||'';
 for(let i=0;i<lines.length;i++){
   const line=lines[i],dates=dateMatches(line);
   // Recognizers sometimes place the warranty dates on the line after the heading.
   const heading=/^(WARRANTY|AMC)(?:\s+CONTRACT)?\s*:?$/i.test(line);
   const coverageLine=heading&&/^FROM\b/i.test(lines[i+1]||'')?line+' '+lines[i+1]:line;
   const covDates=dateMatches(coverageLine);
   if(covDates.length===2&&/\b(WARRANTY|AMC|CONTRACT)\b/i.test(coverageLine)&&!/\b(VISIT|WORK|SERVICE)\b/i.test(coverageLine)&&covDates[0]<=covDates[1]){
    const type=/\bAMC\b/i.test(coverageLine)?'AMC':/\bWARRANTY\b/i.test(coverageLine)?'Warranty':'';
    if(type&&!out.coverage.some(c=>c.type===type&&c.start===covDates[0]&&c.end===covDates[1]))out.coverage.push({type,start:covDates[0],end:covDates[1],charged:''});
   }
   if(dates.length===1&&/^\d/.test(line)&&/\b(service|installation|machine|filter|contract|amc|change|repair|visit)\b/i.test(line)){
    out.visits.push({date:dates[0],kind:'',work:text(line.replace(DATES,'').trim(),500),parts:'',charged:''});
   }
 }
 out.coverage=out.coverage.slice(0,12);out.visits=out.visits.slice(0,30);
 return out;
}
function moneyString(v){const s=String(v??'').trim();return s===''?'':/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(s)?s:null;}
export function reviewCard(input){
 const errors=[],clean=blankCard(),today=new Date(Date.now()+19800000).toISOString().slice(0,10);
 for(const [k,len] of Object.entries({name:180,address:500,area:100,model:120,note:1000})){let s=String(input?.[k]??'').trim();if(s.length>len)errors.push(`${k}: maximum ${len} characters`);clean[k]=s;}
 if(!clean.name)errors.push('Customer name required');
 clean.phone=cardPhone(input?.phone);if(!clean.phone)errors.push('Valid primary Indian mobile required');
 clean.alternate=input?.alternate?cardPhone(input.alternate):'';if(input?.alternate&&!clean.alternate)errors.push('Invalid alternate phone');if(clean.alternate&&clean.alternate===clean.phone)errors.push('Primary and alternate phone identical');
 clean.customerType=text(input?.customerType,30);if(!CARD_TYPES.includes(clean.customerType))errors.push('Choose a valid customer type');
 clean.installation=cardDate(input?.installation);if(input?.installation&&!clean.installation)errors.push('Invalid installation date');if(clean.customerType==='New Machine'&&!clean.installation)errors.push('Installation date required for New Machine');
 clean.lastService=cardDate(input?.lastService);clean.nextService=cardDate(input?.nextService);
 if(input?.lastService&&(!clean.lastService||clean.lastService>today))errors.push('Invalid last service date (must have occurred)');
 if(input?.nextService&&!clean.nextService)errors.push('Invalid next service date');
 if(clean.lastService&&clean.installation&&clean.lastService<clean.installation)errors.push('Last service before installation');
 if(clean.nextService&&clean.nextService<(clean.lastService||clean.installation||'1900-01-01'))errors.push('Next service before last service or installation');
 if(!Array.isArray(input?.coverage)||input.coverage.length>12)errors.push('Maximum 12 coverage rows');
 for(const [i,r] of (Array.isArray(input?.coverage)?input.coverage:[]).entries()){
  const c={type:text(r.type,30),start:cardDate(r.start),end:cardDate(r.end),charged:moneyString(r.charged)};
  if(!['AMC','Warranty'].includes(c.type)||!c.start||!c.end||c.start>c.end||c.charged===null)errors.push(`Coverage ${i+1}: choose type, dates and optional written amount`);
  clean.coverage.push(c);
 }
 if(!Array.isArray(input?.visits)||input.visits.length>30)errors.push('Maximum 30 service history rows');
 for(const [i,r] of (Array.isArray(input?.visits)?input.visits:[]).entries()){
  const v={date:cardDate(r.date),kind:text(r.kind,40),work:String(r.work??'').trim(),parts:String(r.parts??'').trim(),charged:moneyString(r.charged),paid:moneyString(r.paid),paidDate:cardDate(r.paidDate)};
  if(v.paid===null||(r.paidDate&&(!v.paidDate||v.paidDate>today))||(v.paid!==''&&v.charged!==''&&v.charged!==null&&Number(v.paid)>Number(v.charged))||(v.paid!==null&&v.paid!==''&&Number(v.paid)>0&&!v.paidDate)||(v.paidDate&&(!v.paid||Number(v.paid)<=0)))errors.push(`Visit ${i+1}: check received amount and actual payment date`);
  if(!v.date||v.date>today||!['Installation','Free Service','One-time Service','AMC Contract','AMC Warranty Visit','Other'].includes(v.kind)||!v.work||v.work.length>500||v.parts.length>200||v.charged===null)errors.push(`Visit ${i+1}: date, kind and work required; check amount`);
  clean.visits.push(v);
 }
 const actual=clean.visits.filter(v=>['Free Service','One-time Service'].includes(v.kind)&&v.date).map(v=>v.date).sort().pop()||'';
 if(actual&&(!clean.lastService||actual>clean.lastService))clean.lastService=actual;
 if(clean.nextService&&clean.lastService&&clean.nextService<clean.lastService)errors.push('Next service before latest completed visit');
 return {ok:errors.length===0,errors,data:clean};
}
export function cardMime(bytes){const a=new Uint8Array(bytes);if(a[0]===0xff&&a[1]===0xd8&&a[2]===0xff)return 'image/jpeg';if(a.length>=8&&[137,80,78,71,13,10,26,10].every((x,i)=>a[i]===x))return 'image/png';return '';}
export async function readCardFile(file){if(!file||!file.size||file.size>CARD_MAX_BYTES)throw Error('JPG/PNG फोटो 5 MB पेक्षा लहान असावा.');const bytes=await file.arrayBuffer();const mime=cardMime(bytes);if(!mime)throw Error('JPG किंवा PNG फोटो निवडा.');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');return {file,hash,mime};}
// Only the browser-selected file is normalized. Keep small JPEG/PNG bytes exactly.
export const CARD_INPUT_MAX_BYTES=30*1024*1024;
export function cardInputMime(bytes){
 const original=cardMime(bytes);if(original)return original;
 const a=new Uint8Array(bytes);if(a.length<16||String.fromCharCode(...a.slice(4,8))!=='ftyp')return '';
 const brands=[String.fromCharCode(...a.slice(8,12))];
 for(let i=16;i+4<=a.length;i+=4)brands.push(String.fromCharCode(...a.slice(i,i+4)));
 return brands.some(b=>['heic','heix','hevc','hevx','mif1','msf1'].includes(b))?'image/heic':'';
}
export async function prepareCardFile(file){
 if(!file||!file.size)throw Error('फोटो निवडा.');
 if(file.size>CARD_INPUT_MAX_BYTES)throw Error('फोटो 30 MB पेक्षा मोठा आहे. छोटा फोटो निवडा.');
 const mime=cardInputMime(await file.slice(0,64).arrayBuffer());
 if(!mime)throw Error('JPG, PNG किंवा समर्थित HEIC फोटो निवडा.');
 if(mime!=='image/heic'&&file.size<=CARD_MAX_BYTES)return {...await readCardFile(file),compressed:false,originalSize:file.size};
 // Decode locally: no provider request or upload occurs here.
 const url=URL.createObjectURL(file);let canvas;
 try{
  const image=await new Promise((ok,bad)=>{const el=new Image();el.onload=()=>ok(el);el.onerror=()=>bad(Error('हा फोटो फोनवर उघडला नाही. Camera मध्ये JPG किंवा स्क्रीनशॉट वापरा.'));el.src=url;});
  const w=image.naturalWidth,h=image.naturalHeight;
  if(!w||!h||w*h>64_000_000)throw Error('फोटोचे resolution खूप मोठे आहे. छोटा फोटो किंवा Crop वापरा.');
  canvas=document.createElement('canvas');
  // Bound output pixels and encoding attempts; preserve full frame and handwriting.
  for(const [edge,quality] of [[3200,.94],[3200,.86],[2800,.88],[2400,.84],[1800,.8]]){
   const scale=Math.min(1,edge/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('फोटो प्रक्रिया उपलब्ध नाही.');
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const blob=await new Promise((ok,bad)=>canvas.toBlob(b=>b?ok(b):bad(Error('JPG प्रत तयार झाली नाही.')),'image/jpeg',quality));
   if(blob.size<=CARD_MAX_BYTES&&blob.size>0){
    const out=await readCardFile(blob);if(out.mime!=='image/jpeg')throw Error('JPG प्रत पडताळता आली नाही.');
    return {...out,compressed:true,originalSize:file.size};
   }
  }
  throw Error('फोटो 5 MB मध्ये आणता आला नाही. कृपया कार्डपुरता Crop करा.');
 }finally{URL.revokeObjectURL(url);if(canvas)canvas.width=canvas.height=0;}
}
export function cardPath(id,mime){if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))throw Error('Invalid card identifier');if(!['image/jpeg','image/png'].includes(mime))throw Error('Invalid card type');return `${id}/original.${mime==='image/png'?'png':'jpg'}`;}
export async function readCardOCR(file,rotation=0,progress=()=>{}){
 const url=URL.createObjectURL(file);let worker,canvas;
 try{
  const image=await new Promise((ok,fail)=>{const el=new Image();el.onload=()=>ok(el);el.onerror=()=>fail(Error('फोटो उघडता आला नाही.'));el.src=url;});
  const scale=Math.min(1,2400/Math.max(image.naturalWidth,image.naturalHeight));const w=Math.round(image.naturalWidth*scale),h=Math.round(image.naturalHeight*scale);if(!w||!h)throw Error('Invalid image');
  canvas=document.createElement('canvas');const turn=((rotation%360)+360)%360;canvas.width=turn%180?h:w;canvas.height=turn%180?w:h;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(turn*Math.PI/180);ctx.drawImage(image,-w/2,-h/2,w,h);
  const {createWorker}=await import('tesseract.js');const base=new URL('/ocr/',window.location.origin).href.replace(/\/$/,'');worker=await createWorker('eng',1,{workerPath:base+'/worker.min.js',corePath:base,langPath:base,workerBlobURL:false,logger:m=>progress(`OCR: ${m.status} ${Math.round((m.progress||0)*100)}%`)});
  await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});
  const {data}=await worker.recognize(canvas);return {text:String(data.text||'').slice(0,20000),confidence:Number.isFinite(data.confidence)?Math.round(data.confidence):null};
 }finally{URL.revokeObjectURL(url);if(worker)await worker.terminate();if(canvas)canvas.width=canvas.height=0;}
}


export function yellowCardCrop(data,w,h){
 const ys=[];
 for(let y=0;y<h;y++){let hits=0;for(let x=0;x<w;x++){let i=(y*w+x)*4,r=data[i],g=data[i+1],b=data[i+2];if(r>88&&g>52&&r>g*1.06&&g>b*1.18&&r-b>34)hits++}ys.push(hits/w>=0.52)}
 let best=[0,0],start=-1;
 for(let y=0;y<=h;y++){if(y<h&&ys[y]){if(start<0)start=y}else if(start>=0){if(y-start>best[1]-best[0])best=[start,y];start=-1}}
 const length=best[1]-best[0];
 if(length<h*0.28||length>h*0.88)return null;
 const pad=Math.ceil(h*0.055);
 return {top:Math.max(0,best[0]-pad)/h,bottom:Math.min(h,best[1]+pad)/h};
}

// Always re-encode the chosen image to remove camera EXIF and bound inference cost.
export async function readCloudCardOCR(supabase,file,rotation=0){
 const session=await supabase.auth.getSession();
 const token=session.data?.session?.access_token;
 if(session.error||!token)throw Error('Login required');
 const url=URL.createObjectURL(file);let canvas;
 try{
  const img=await new Promise((ok,bad)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>bad(Error('Photo could not be opened'));i.src=url});
  const scale=Math.min(1,2000/Math.max(img.naturalWidth,img.naturalHeight));const w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);
  if(!w||!h)throw Error('Invalid image');
  const turn=((rotation%360)+360)%360;canvas=document.createElement('canvas');canvas.width=turn%180?h:w;canvas.height=turn%180?w:h;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(turn*Math.PI/180);ctx.drawImage(img,-w/2,-h/2,w,h);
  // Strip surplus background on landscape yellow service cards only; avoid cropping uncertain cases.
  const probe=document.createElement('canvas');probe.width=120;probe.height=Math.max(20,Math.round(120*canvas.height/canvas.width));
  const pc=probe.getContext('2d',{willReadFrequently:true});pc.drawImage(canvas,0,0,probe.width,probe.height);
  const crop=yellowCardCrop(pc.getImageData(0,0,probe.width,probe.height).data,probe.width,probe.height);probe.width=probe.height=0;
  if(crop){const y=Math.floor(canvas.height*crop.top),height=Math.ceil(canvas.height*crop.bottom)-y;const c=document.createElement('canvas');c.width=canvas.width;c.height=height;c.getContext('2d').drawImage(canvas,0,y,canvas.width,height,0,0,c.width,c.height);canvas.width=canvas.height=0;canvas=c;}
  const blob=await new Promise((ok,bad)=>canvas.toBlob(x=>x?ok(x):bad(Error('Image processing failed')),'image/jpeg',0.9));
  if(blob.size>3*1024*1024)throw Error('Cloud scan photo must be below 3 MB');
  const r=await fetch('/api/service-card-ocr',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'image/jpeg'},body:blob,cache:'no-store',signal:AbortSignal.timeout(55000),redirect:'error'});
  let data;try{data=await r.json()}catch{throw Error('Cloud OCR not available; use local OCR or manual entry.')}
  if(!r.ok)throw Error(typeof data?.error==='string'?data.error:'Cloud OCR failed');
  if(typeof data?.text!=='string')throw Error('No readable text returned');
  return {text:data.text,confidence:null,provider:'Cloudflare Workers AI'};
 }finally{URL.revokeObjectURL(url);if(canvas)canvas.width=canvas.height=0}
}

// Deterministic manual-review identity; no pretend photo or storage object.
export async function manualCardHash(data){
 const bytes=new TextEncoder().encode('manual-card-v1:'+JSON.stringify(data));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
