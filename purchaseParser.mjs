const num=s=>{const x=String(s??'').replace(/^[₹¥$%?]\s*/,'').replace(/[₹,\s]/g,'').replace(/^Rs\.?/i,'');return /^\d+(?:\.\d+)?$/.test(x)?Number(x):NaN};
const iso=s=>{let m=s?.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/);if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');m=s?.match(/\b(\d{4})[-/](\d{2})[-/](\d{2})\b/);return m?m[1]+'-'+m[2]+'-'+m[3]:''};
export const normalize=s=>String(s||'').toLowerCase().replace(/["″“”]/g,' inch ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const compact=s=>normalize(s).replace(/ /g,'');
function distance(a,b){let prev=Array.from({length:b.length+1},(_,i)=>i);for(let i=0;i<a.length;i++){const row=[i+1];for(let j=0;j<b.length;j++)row.push(Math.min(row[j]+1,prev[j+1]+1,prev[j]+(a[i]!==b[j])));prev=row;}return prev[b.length]}
const numbers=s=>normalize(s).match(/\d+/g)?.join(',')||'';
export function suggestions(name,products,history=[]){
 const n=compact(name);if(!n)return [];
 return products.map(p=>{const candidate=compact(p.name),alias=history.includes(p.id),differentSize=!!(numbers(name)!==numbers(p.name)&&(numbers(name)||numbers(p.name)));const score=alias?1.2:n===candidate||n===compact(p.sku)?1:1-distance(n,candidate)/Math.max(n.length,candidate.length,1);return {...p,score,differentSize,alias}}).filter(p=>p.score>=.34).sort((a,b)=>Number(b.alias)-Number(a.alias)||Number(a.differentSize)-Number(b.differentSize)||b.score-a.score).slice(0,5)
}
function join(items){let out='',end=null;for(const i of items){const x=i.transform[4];if(end!==null&&x-end>1.5)out+=' ';out+=i.str;end=Math.max(end??x,x+i.width);}return out.trim()}
function rowsOf(page){const rows=[];for(const i of page.filter(i=>i.str?.trim())){const y=i.transform[5];let r=rows.find(r=>Math.abs(r.y-y)<=2.5);if(!r){r={y,items:[]};rows.push(r)}r.items.push(i)}rows.sort((a,b)=>b.y-a.y);for(const r of rows){r.items.sort((a,b)=>a.transform[4]-b.transform[4]);r.text=join(r.items)}return rows}
function runs(items){let out=[];for(const i of items){const prev=out.at(-1),x=i.transform[4];if(prev&&x-prev.end<=9){prev.items.push(i);prev.end=Math.max(prev.end,x+i.width);prev.text=join(prev.items)}else out.push({x,end:x+i.width,text:i.str,items:[i]})}return out}
const headerType=s=>{s=s.trim().toLowerCase().replace(/\s+/g,' ');if(/^(item\s*(name|description)?|description|product\s*(name|description)?|material\s*(name|description)?|particulars|name of (goods|item)|goods\/services)$/.test(s))return 'name';if(/^(qty\.?|quantity|qnty)$/.test(s))return 'qty';if(/^(price\s*\/\s*unit|rate(?:\s*\/\s*unit)?|unit price|price|purchase rate|unit rate)$/.test(s))return 'rate';if(/^(amount|total|line total|taxable amount|net amount|value)$/.test(s))return 'amount';if(/^(hsn.*|sac|unit|uom|sku|item code|discount.*|tax.*|gst.*|cgst.*|sgst.*|igst.*|mrp|batch.*)$/.test(s))return 'extra';return ''};
function columns(r){
 let hs=runs(r.items).map(g=>({...g,type:headerType(g.text)})).filter(g=>g.type);
 // A header may be split across PDF text objects; use individual tokens if grouping lost one.
 for(const t of ['name','qty','rate','amount'])if(!hs.some(g=>g.type===t)){const i=r.items.find(i=>headerType(i.str)===t);if(i)hs.push({x:i.transform[4],type:t})}
 if(!['name','qty','rate','amount'].every(t=>hs.some(g=>g.type===t)))return null;
 hs.sort((a,b)=>a.x-b.x);hs=hs.filter((g,i)=>i===0||g.x-hs[i-1].x>3);
 return hs.map((h,i)=>({...h,left:h.x-(h.type==='name'?3:h.type==='extra'?13:24),right:i+1<hs.length?hs[i+1].x-(hs[i+1].type==='extra'?13:24):Infinity}));
}
function cells(r,cols){const out={};for(const c of cols){if(c.type==='extra')continue;out[c.type]=join(r.items.filter(t=>t.transform[4]>=c.left&&t.transform[4]<c.right));}return out}
function realName(s){return s&&!/^total\b|^sub\s*total\b|^grand total\b|^amount in words|^terms and conditions/i.test(s)}
function moneyAtEnd(s){const m=s.match(/(?:₹|Rs\.?\s*)?\s*([\d,]+(?:\.\d+)?)\s*$/i);return m?num(m[1]):null}
export function parsePages(pages){
 let all=[],lines=[],skipped=[],headerSeen=false,unfinished=false,previousCols=null,tableTotals=[],foundTotals=[];
 for(const page of pages){
  const rows=rowsOf(page); all.push(...rows.map(r=>r.text));let cols=previousCols,segment=[];
  function flush(){
   if(!segment.length||!cols){segment=[];return}
   const anchors=segment.map((r,i)=>({...r,i,v:cells(r,cols)})).filter(r=>Number.isFinite(num(r.v.qty))&&Number.isFinite(num(r.v.rate))&&Number.isFinite(num(r.v.amount)));
   const used=new Set();
   for(const a of anchors){const c=a.v;const nearby=segment.map((r,i)=>({r,i,v:cells(r,cols)})).filter(b=>realName(b.v.name)&&!b.v.qty&&!b.v.rate&&!b.v.amount&&Math.abs(b.r.y-a.y)<=12&&anchors.every(other=>other===a||Math.abs(b.r.y-a.y)<Math.abs(b.r.y-other.y)));let parts=[...nearby.map(b=>({y:b.r.y,name:b.v.name})),...(realName(c.name)?[{y:a.y,name:c.name}]:[])].sort((a,b)=>b.y-a.y);
    nearby.forEach(b=>used.add(b.i));used.add(a.i);const name=parts.map(p=>p.name).join(' ').trim(),q=num(c.qty),rate=num(c.rate),amount=num(c.amount);
    if(!name){unfinished=true;continue}if(q===0&&amount===0){skipped.push({name,reason:'Zero quantity'});continue}
    if(q<=0||rate<0||amount<0){unfinished=true;continue}lines.push({original_name:name,quantity:String(q),rate:String(rate),amount});if(Math.abs(q*rate-amount)>.011)unfinished=true;
   }
   if(segment.some((r,i)=>!used.has(i)&&Object.values(cells(r,cols)).some(Boolean)))unfinished=true;
   segment=[];
  }
  for(const r of rows){
   const newCols=columns(r);if(newCols){flush();cols=newCols;previousCols=newCols;headerSeen=true;continue}
   if(/^\s*(?:grand\s+)?total\b|^sub\s*total\b|^invoice amount|^bill amount|^terms and conditions|^amount in words/i.test(r.text)){
    if(cols){if(/^\s*(?:grand\s+)?total\b/i.test(r.text)){const v=cells(r,cols);if(Number.isFinite(num(v.amount)))tableTotals.push(num(v.amount))}flush();cols=null;previousCols=null}
    if(/^\s*(?:grand\s+)?total\b/i.test(r.text)){const x=moneyAtEnd(r.text);if(x!=null&&Number.isFinite(x))foundTotals.push(x)}continue;
   }
   if(cols)segment.push(r);
  }
  flush();
 }
 const joined=all.join('\n');
 const refLabel=/(?:invoice|bill|purchase invoice)\s*(?:no\.?|number|#|id)[ \t]*[:#-]?[ \t]*([^\n]*)/i;
 let reference='';const m=joined.match(refLabel);
 if(m){const tail=m[1].trim();if(tail&&!/^(date|due|place|time|bill|invoice)\b/i.test(tail)){reference=tail.match(/^[\w/-]+/)?.[0]||''}else if(!tail){const next=joined.slice(m.index+m[0].length).match(/^\s*\n\s*([A-Z0-9][\w/-]*)\s*(?:\n|$)/i);reference=next?.[1]||''}}
 const date=iso(joined.match(/(?:^|\n|\s)(?<!due )(?<!due\s)Date\s*[: -]\s*(?:\d{1,4}[-/.]){2}\d{1,4}/i)?.[0]);
 const due_date=iso(joined.match(/Due\s*Date\s*[: -]\s*(?:\d{1,4}[-/.]){2}\d{1,4}/i)?.[0]);
 let dealer='';
 for(const page of pages){const rows=rowsOf(page);const header=rows.find(r=>/\b(bill from|sold by|supplier details|supplier name|seller details|vendor name|from party)\b/i.test(r.text));if(header){const match=header.items.find(i=>/bill from|sold by|supplier|seller|vendor|from party/i.test(i.str));const x=match?.transform[4]??0;const next=rows.find(r=>r.y<header.y-2&&r.y>header.y-35);if(next){const s=join(next.items.filter(i=>i.transform[4]>=x-10&&i.transform[4]<x+Math.max(170,250-x/2)));dealer=s.replace(/\b(?:Date|Bill Details|Invoice Details)\s*:.*$/i,'').trim();if(dealer)break}}}
 if(!dealer)dealer=joined.match(/(?:^|\n)For\s*:\s*([^\n]+)/i)?.[1]?.trim()||'';
 if(/modern\s*water\s*purifier/i.test(dealer))dealer='';
 const total=foundTotals.length?foundTotals.at(-1):tableTotals.length?tableTotals.at(-1):null;
 const receivedRow=all.find(s=>/^(?:Received|Paid)\s+₹?\s*[\d,.]+\s*$/i.test(s));
 return {reference,date,due_date,dealer,total,received:receivedRow?moneyAtEnd(receivedRow):null,lines,skipped,warning:!headerSeen||unfinished||!lines.length};
}
