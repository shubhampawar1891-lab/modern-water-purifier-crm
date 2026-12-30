const num=s=>Number(String(s).replace(/[₹,\s]/g,''));
const iso=s=>{const m=s?.match(/(\d{2})[-/](\d{2})[-/](\d{4})/);return m?m[3]+'-'+m[2]+'-'+m[1]:''};
export const normalize=s=>String(s||'').toLowerCase().replace(/["″]/g,' inch ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const compact=s=>normalize(s).replace(/ /g,'');
function distance(a,b){let prev=Array.from({length:b.length+1},(_,i)=>i);for(let i=0;i<a.length;i++){const row=[i+1];for(let j=0;j<b.length;j++)row.push(Math.min(row[j]+1,prev[j+1]+1,prev[j]+(a[i]!==b[j])));prev=row;}return prev[b.length]}
const numbers=s=>normalize(s).match(/\d+/g)?.join(',')||'';
export function suggestions(name,products,history=[]){
 const n=compact(name);if(!n)return [];
 return products.map(p=>{const candidate=compact(p.name),alias=history.includes(p.id),differentSize=numbers(name)!==numbers(p.name)&&(numbers(name)||numbers(p.name));const score=alias?1.2:n===candidate||n===compact(p.sku)?1:1-distance(n,candidate)/Math.max(n.length,candidate.length,1);return {...p,score,differentSize,alias}}).filter(p=>p.score>=.34).sort((a,b)=>b.score-a.score).slice(0,5)
}
function join(items){let out='',end=null;for(const i of items){const x=i.transform[4];if(end!==null&&x-end>2.0)out+=' ';out+=i.str;end=x+i.width;}return out.trim()}
export function parsePages(pages){
 let all=[],lines=[],headerSeen=false,unfinished=false;
 for(const page of pages){
  const rows=[];for(const i of page.filter(i=>i.str?.trim())){const y=i.transform[5];let r=rows.find(r=>Math.abs(r.y-y)<2);if(!r){r={y,items:[]};rows.push(r)}r.items.push(i)}
  rows.sort((a,b)=>b.y-a.y);for(const r of rows){r.items.sort((a,b)=>a.transform[4]-b.transform[4]);r.text=join(r.items)}
  all.push(...rows.map(r=>r.text));let cols=null;
  for(const r of rows){
   const item=r.items.find(i=>/item name|description|product name/i.test(i.str)),quantity=r.items.find(i=>/^qty\.?$|quantity/i.test(i.str)),rate=r.items.find(i=>/price\s*\/\s*unit|^rate$|unit price/i.test(i.str)),amount=r.items.find(i=>/^amount$|^total$/i.test(i.str));
   if(item&&quantity&&rate&&amount){cols=[item,quantity,rate,amount].map((i,j)=>i.transform[4]-(j===0?3:24));headerSeen=true;continue}
   if(!cols)continue;if(/^total\b|^sub\s*total\b|invoice amount|terms and conditions/i.test(r.text)){cols=null;continue}
   const buckets=cols.map((c,i)=>join(r.items.filter(t=>t.transform[4]>=c&&(i===3||t.transform[4]<cols[i+1]))));
   const [name,q,pr,am]=buckets;
   if(name&&q&&pr&&am&&num(q)>0&&Number.isFinite(num(pr))&&Number.isFinite(num(am))){lines.push({original_name:name,quantity:String(num(q)),rate:String(num(pr)),amount:num(am)});if(Math.abs(num(q)*num(pr)-num(am))>.011)unfinished=true}
   else if(name||q||pr||am)unfinished=true;
  }
 }
 const joined=all.join('\n');
 const reference=joined.match(/Invoice\s*(?:No\.?|Number)\s*:\s*(?:\n\s*)?([A-Z0-9][\w/-]*)/i)?.[1]||'';
 const date=iso(joined.match(/(?:^|\n|\s)Date\s*:\s*\d{2}[-/]\d{2}[-/]\d{4}/i)?.[0]);
 const due_date=iso(joined.match(/Due Date\s*:\s*\d{2}[-/]\d{2}[-/]\d{4}/i)?.[0]);
 const dealer=joined.match(/(?:^|\n)For\s*:\s*([^\n]+)/i)?.[1]?.trim()||'';
 const totalMatch=all.find(s=>/^Total\s+₹?\s*[\d,.]+\s*$/i.test(s));
 const total=totalMatch?num(totalMatch.replace(/^Total\s*/i,'')):null;
 const received=all.find(s=>/^Received\s+₹?\s*[\d,.]+\s*$/i.test(s));
 return {reference,date,due_date,dealer,total,received:received?num(received.replace(/^Received\s*/i,'')):null,lines,warning:!headerSeen||unfinished||!lines.length};
}
