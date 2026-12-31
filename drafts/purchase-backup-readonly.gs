// DRAFT, NOT DEPLOYED: production purchase backup, read-only dedicated Auth account.
// Apps Script needs Advanced Drive service, drive.file, external_request scopes.
// Script properties: MWP_PURCHASE_BACKUP_KEY (publishable only), MWP_PURCHASE_BACKUP_EMAIL,
// MWP_PURCHASE_BACKUP_PASSWORD (dedicated reader; never a CRM owner/manager/staff password).
function backupPurchaseReadOnly(){
 const props=PropertiesService.getScriptProperties();
 const cfg={url:'https://tvmhdggqlktxjjbtwbea.supabase.co',key:props.getProperty('MWP_PURCHASE_BACKUP_KEY'),email:props.getProperty('MWP_PURCHASE_BACKUP_EMAIL'),bucket:'crm-purchase-bills',folderName:'MWP Purchase Bills Automatic Backup',owner:'modernwaterpurifierbackup@gmail.com'};
 const password=props.getProperty('MWP_PURCHASE_BACKUP_PASSWORD');
 if(!/^sb_publishable_/.test(cfg.key||'')||!cfg.email)throw Error('Configure the dedicated read-only account and publishable key');
 if(!password)throw Error('Set MWP_PURCHASE_BACKUP_PASSWORD in Script properties');
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw Error('Backup already running');
 let saved=0,skipped=0,failed=0,token='';
 const digest=(kind,bytes)=>Utilities.computeDigest(kind,bytes).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
 function request(path,{method='get',body=null,auth=true}={}){
  const headers={apikey:cfg.key};if(auth){if(!token)throw Error('Backup login required');headers.Authorization='Bearer '+token;}
  const opts={method,headers,muteHttpExceptions:true,followRedirects:false};if(body!==null){opts.contentType='application/json';opts.payload=JSON.stringify(body);}
  const res=UrlFetchApp.fetch(cfg.url+path,opts);if(res.getResponseCode()!==200)throw Error('Supabase HTTP '+res.getResponseCode());return res;
 }
 function privateFolder(folder){
  const m=Drive.Files.get(folder,{fields:'id,name,mimeType,trashed,owners(emailAddress),permissions(type,role,emailAddress)'});
  if(m.trashed||m.mimeType!=='application/vnd.google-apps.folder'||m.name!==cfg.folderName||!m.owners||m.owners.length!==1||m.owners[0].emailAddress!==cfg.owner||!m.permissions||m.permissions.length!==1||m.permissions[0].role!=='owner'||m.permissions[0].emailAddress!==cfg.owner)throw Error('Private purchase folder not verified');
  return m.id;
 }
 function ensureFolder(){
  const current=props.getProperty('MWP_PURCHASE_BACKUP_FOLDER_ID');if(current)return privateFolder(current);
  const f=Drive.Files.create({name:cfg.folderName,mimeType:'application/vnd.google-apps.folder'});
  const id=privateFolder(f.id);props.setProperty('MWP_PURCHASE_BACKUP_FOLDER_ID',id);return id;
 }
 function copy(path,item,folder){
  const m=path.match(/^([0-9a-f-]{36})\/([0-9a-f]{64})\.(pdf|jpg|png)$/);if(!m)throw Error('Unexpected source path');
  const name=m[1]+'-'+m[2]+'.'+m[3],key=m[1]+'-'+m[2];
  const blob=request('/storage/v1/object/authenticated/'+cfg.bucket+'/'+path.split('/').map(encodeURIComponent).join('/')).getBlob(),bytes=blob.getBytes();
  if(!bytes.length||bytes.length>15728640||Number(item.metadata?.size)!==bytes.length||digest(Utilities.DigestAlgorithm.SHA_256,bytes)!==m[2])throw Error('Source checksum mismatch');
  const md5=digest(Utilities.DigestAlgorithm.MD5,bytes),old=Drive.Files.list({q:"'"+folder+"' in parents and trashed = false and appProperties has { key='mwpPurchaseBackupKey' and value='"+key+"' }",fields:'files(id,size,md5Checksum),nextPageToken',pageSize:100});
  if(old.nextPageToken)throw Error('Unexpected duplicates');
  if(old.files?.some(f=>Number(f.size)===bytes.length&&f.md5Checksum===md5)){skipped++;return}
  const mime=m[3]==='pdf'?'application/pdf':m[3]==='png'?'image/png':'image/jpeg';
  const f=Drive.Files.create({name,parents:[folder],appProperties:{mwpPurchaseBackupKey:key,sha256:m[2]}},blob.setContentType(mime),{fields:'id,size,md5Checksum,parents,permissions(type,role,emailAddress)'});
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
  if(failed)throw Error('Purchase backup incomplete');
  props.setProperty('MWP_PURCHASE_BACKUP_LAST_PASS',new Date().toISOString());
  console.log('PASS: private purchase originals verified');
 }finally{token='';lock.releaseLock()}
}
