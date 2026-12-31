// Draft for a separate Apps Script project using Drive API advanced service and drive.file OAuth.
// Script properties: PURCHASE_BACKUP_SECRET, PURCHASE_BACKUP_ENDPOINT, PURCHASE_BACKUP_FOLDER_ID, PURCHASE_BACKUP_OWNER_EMAIL.
// Set properties through secure setup; never paste the secret into source.
function backupPurchaseBills() {
 const props=PropertiesService.getScriptProperties();
 const secret=props.getProperty('PURCHASE_BACKUP_SECRET'), base=props.getProperty('PURCHASE_BACKUP_ENDPOINT'), folder=props.getProperty('PURCHASE_BACKUP_FOLDER_ID');
 if(!/^[0-9a-f]{64}$/i.test(secret||'')||!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/mwp-purchase-backup$/.test(base||'')||!folder)throw Error('Configure backup properties');
 const meta=Drive.Files.get(folder,{fields:'id,mimeType,trashed,owners(emailAddress),permissions(type,role,emailAddress)'});
 const owner=props.getProperty('PURCHASE_BACKUP_OWNER_EMAIL');
 if(!owner)throw Error('Configure expected backup account');
 if(meta.trashed||meta.mimeType!=='application/vnd.google-apps.folder'||!meta.owners||meta.owners.length!==1||meta.owners[0].emailAddress!==owner||!meta.permissions||meta.permissions.length!==1||meta.permissions[0].role!=='owner'||meta.permissions[0].emailAddress!==owner)throw Error('Private backup folder not verified');
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw Error('Backup already running');
 let saved=0,skipped=0,failed=0;
 const hex=(algo,bytes)=>Utilities.computeDigest(algo,bytes).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
 function request(q){const response=UrlFetchApp.fetch(base+'?'+q,{headers:{Authorization:'Bearer '+secret},muteHttpExceptions:true,followRedirects:false});if(response.getResponseCode()!==200)throw Error('HTTP '+response.getResponseCode());return response}
 function copy(path,item){
  const m=path.match(/^([0-9a-f-]{36})\/([0-9a-f]{64})\.(pdf|jpg|png)$/);
  if(!m)throw Error('Unexpected purchase original path');
  const key=m[1]+'-'+m[2], filename=key+'.'+m[3], sha=m[2];
  const blob=request('action=download&path='+encodeURIComponent(path)).getBlob(),bytes=blob.getBytes();
  if(!bytes.length||bytes.length>15728640||Number(item.size)!==bytes.length||hex(Utilities.DigestAlgorithm.SHA_256,bytes)!==sha)throw Error('Source checksum mismatch');
  const md5=hex(Utilities.DigestAlgorithm.MD5,bytes);
  const old=Drive.Files.list({q:"'"+folder+"' in parents and trashed = false and appProperties has { key='purchaseBackupKey' and value='"+key+"' }",fields:'files(id,size,md5Checksum),nextPageToken',pageSize:100});
  if(old.nextPageToken)throw Error('Unexpected duplicates');
  if(old.files&&old.files.some(f=>Number(f.size)===bytes.length&&f.md5Checksum===md5)){skipped++;return}
  const mime=m[3]==='pdf'?'application/pdf':m[3]==='png'?'image/png':'image/jpeg';
  const newFile=Drive.Files.create({name:filename,parents:[folder],appProperties:{purchaseBackupKey:key,sha256:sha}},blob.setContentType(mime),{fields:'id,size,md5Checksum,parents,permissions(type,role,emailAddress)'});
  if(Number(newFile.size)!==bytes.length||newFile.md5Checksum!==md5||!newFile.parents||!newFile.parents.includes(folder)||!newFile.permissions||newFile.permissions.length!==1||newFile.permissions[0].role!=='owner'||newFile.permissions[0].emailAddress!==owner)throw Error('Drive verification failed');
  saved++;
 }
 function scan(prefix){let offset=0;do{const data=JSON.parse(request('action=list&prefix='+encodeURIComponent(prefix)+'&offset='+offset).getContentText());if(!Array.isArray(data.entries))throw Error('Invalid listing');for(const item of data.entries){if(!item.name||item.name.includes('/'))throw Error('Invalid listing path');const path=prefix?prefix+'/'+item.name:item.name;if(item.folder){if(prefix)throw Error('Unexpected nested folder');scan(path)}else{try{copy(path,item)}catch(e){failed++}}}offset=data.next_offset;}while(offset!=null)}
 try{scan('');console.log('Saved: '+saved+'; Already verified: '+skipped+'; Failed: '+failed);if(failed)throw Error('Purchase backup incomplete');console.log('PASS: Purchase originals backup')}finally{lock.releaseLock()}
}
