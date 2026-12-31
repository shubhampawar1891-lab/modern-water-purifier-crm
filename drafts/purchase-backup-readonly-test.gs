// MWP Purchase Originals - isolated TEST project only. Public client key, no service-role key.
// Add to existing Apps Script project that uses Advanced Drive API and drive.file.
// In Settings > Script properties, set MWP_PURCHASE_TEST_PASSWORD to test account password only.
const MWP_PURCHASE_TEST_CONFIG={url:'https://yyojvwbqgczqflhbvnrt.supabase.co',key:"sb_publishable_Sw3rhwosy10o8yDcSWImrA_WPQNpY0a",email:'mwp-test-owner@example.com',bucket:'crm-purchase-bills',folderName:'MWP Purchase Backup TEST',owner:'modernwaterpurifierbackup@gmail.com'};
function backupPurchaseTestReadOnly(){
 const cfg=MWP_PURCHASE_TEST_CONFIG,props=PropertiesService.getScriptProperties(),password=props.getProperty('MWP_PURCHASE_TEST_PASSWORD');
 if(!password)throw Error('Set MWP_PURCHASE_TEST_PASSWORD in Script properties');
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw Error('Backup already running');
 let saved=0,skipped=0,failed=0,token='';
 const digest=(kind,bytes)=>Utilities.computeDigest(kind,bytes).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
 function request(path,{method='get',body=null,auth=true}={}){
  const headers={apikey:cfg.key};if(auth){if(!token)throw Error('Test login required');headers.Authorization='Bearer '+token;}
  const opts={method,headers,muteHttpExceptions:true,followRedirects:false};if(body!==null){opts.contentType='application/json';opts.payload=JSON.stringify(body);}
  const res=UrlFetchApp.fetch(cfg.url+path,opts);if(res.getResponseCode()!==200)throw Error('Supabase HTTP '+res.getResponseCode());return res;
 }
 function privateFolder(folder){
  const m=Drive.Files.get(folder,{fields:'id,name,mimeType,trashed,owners(emailAddress),permissions(type,role,emailAddress)'});
  if(m.trashed||m.mimeType!=='application/vnd.google-apps.folder'||m.name!==cfg.folderName||!m.owners||m.owners.length!==1||m.owners[0].emailAddress!==cfg.owner||!m.permissions||m.permissions.length!==1||m.permissions[0].role!=='owner'||m.permissions[0].emailAddress!==cfg.owner)throw Error('Private TEST folder not verified');
  return m.id;
 }
 function ensureFolder(){
  const current=props.getProperty('MWP_PURCHASE_TEST_FOLDER_ID');if(current)return privateFolder(current);
  const f=Drive.Files.create({name:cfg.folderName,mimeType:'application/vnd.google-apps.folder'});
  const id=privateFolder(f.id);props.setProperty('MWP_PURCHASE_TEST_FOLDER_ID',id);return id;
 }
 function copy(path,item,folder){
  const m=path.match(/^([0-9a-f-]{36})\/([0-9a-f]{64})\.(pdf|jpg|png)$/);if(!m)throw Error('Unexpected source path');
  const name=m[1]+'-'+m[2]+'.'+m[3],key=m[1]+'-'+m[2];
  const blob=request('/storage/v1/object/authenticated/'+cfg.bucket+'/'+path.split('/').map(encodeURIComponent).join('/')).getBlob(),bytes=blob.getBytes();
  if(!bytes.length||bytes.length>15728640||Number(item.metadata?.size)!==bytes.length||digest(Utilities.DigestAlgorithm.SHA_256,bytes)!==m[2])throw Error('Source checksum mismatch');
  const md5=digest(Utilities.DigestAlgorithm.MD5,bytes),old=Drive.Files.list({q:"'"+folder+"' in parents and trashed = false and appProperties has { key='mwpPurchaseTestKey' and value='"+key+"' }",fields:'files(id,size,md5Checksum),nextPageToken',pageSize:100});
  if(old.nextPageToken)throw Error('Unexpected duplicates');
  if(old.files?.some(f=>Number(f.size)===bytes.length&&f.md5Checksum===md5)){skipped++;return}
  const mime=m[3]==='pdf'?'application/pdf':m[3]==='png'?'image/png':'image/jpeg';
  const f=Drive.Files.create({name,parents:[folder],appProperties:{mwpPurchaseTestKey:key,sha256:m[2]}},blob.setContentType(mime),{fields:'id,size,md5Checksum,parents,permissions(type,role,emailAddress)'});
  if(Number(f.size)!==bytes.length||f.md5Checksum!==md5||!f.parents?.includes(folder)||f.permissions?.length!==1||f.permissions[0].role!=='owner'||f.permissions[0].emailAddress!==cfg.owner)throw Error('Drive verification failed');
  saved++;
 }
 function scan(prefix,folder){
  for(let offset=0;;offset+=100){
   const rows=JSON.parse(request('/storage/v1/object/list/'+cfg.bucket,{method:'post',body:{prefix,limit:100,offset,sortBy:{column:'name',order:'asc'}}}).getContentText());
   if(!Array.isArray(rows))throw Error('Invalid listing');
   for(const item of rows){if(typeof item.name!=='string'||item.name.includes('/'))throw Error('Invalid path');const path=prefix?prefix+'/'+item.name:item.name;if(item.id==null&&item.metadata==null){if(prefix||!/^[0-9a-f-]{36}$/.test(item.name))throw Error('Unexpected folder');scan(path,folder);}else{try{copy(path,item,folder)}catch(e){failed++;}}}
   if(rows.length<100)break;
  }
 }
 try{
  const result=JSON.parse(request('/auth/v1/token?grant_type=password',{method:'post',body:{email:cfg.email,password},auth:false}).getContentText());token=result.access_token;if(!token)throw Error('No access token');
  const folder=ensureFolder();scan('',folder);
  console.log('Saved: '+saved+'; Already verified: '+skipped+'; Failed: '+failed);
  if(failed||saved+skipped!==3)throw Error('TEST backup incomplete');
  props.setProperty('MWP_PURCHASE_TEST_LAST_PASS',new Date().toISOString());
  console.log('PASS: three private purchase originals verified');
 }finally{token='';lock.releaseLock()}
}
// Install only after a successful manual run. One-time trigger verifies scheduler, no recurring test costs.
function schedulePurchaseTestOnce(){
 if(!PropertiesService.getScriptProperties().getProperty('MWP_PURCHASE_TEST_LAST_PASS'))throw Error('Run backupPurchaseTestReadOnly successfully first');
 if(ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='backupPurchaseTestReadOnly'))throw Error('Test trigger already exists');
 ScriptApp.newTrigger('backupPurchaseTestReadOnly').timeBased().after(60000).create();
 console.log('TEST one-time backup scheduled');
}
