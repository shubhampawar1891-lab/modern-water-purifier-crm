export const PURCHASE_BUCKET='crm-purchase-bills';
const MAX=15*1024*1024;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ORIGINAL_NAME=/^[0-9a-f]{64}\.(pdf|jpg|png)$/;
const signatures=[['pdf','application/pdf',[37,80,68,70,45]],['jpg','image/jpeg',[255,216,255]],['png','image/png',[137,80,78,71,13,10,26,10]]];
export async function inspectPurchaseFile(file){
 if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX)throw Error('PDF/JPG/PNG file must be 1 byte–15 MB');
 const buffer=await file.arrayBuffer();if(buffer.byteLength!==file.size)throw Error('File size mismatch');
 const bytes=new Uint8Array(buffer),kind=signatures.find(([, ,sig])=>sig.every((x,i)=>bytes[i]===x));
 if(!kind)throw Error('Only valid PDF, JPEG or PNG files are accepted');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),x=>x.toString(16).padStart(2,'0')).join('');
 return {buffer,hash,ext:kind[0],mime:kind[1],size:bytes.byteLength,name:hash+'.'+kind[0]};
}
export async function savePurchaseOriginal(supabase,documentId,file,expectedHash){
 if(!UUID.test(documentId))throw Error('Invalid purchase document');
 const info=await inspectPurchaseFile(file);if(expectedHash&&expectedHash!==info.hash)throw Error('Original bill changed');
 const bucket=supabase.storage.from(PURCHASE_BUCKET),path=documentId.toLowerCase()+'/'+info.name;
 const upload=await bucket.upload(path, new Blob([info.buffer],{type:info.mime}),{contentType:info.mime,upsert:false});
 // Resolve uncertain/duplicate upload by reading and hashing the exact stored bytes.
 const result=await bucket.download(path);
 if(result.error||!result.data)throw Error(upload.error?.message||result.error?.message||'Original bill not saved');
 const saved=await inspectPurchaseFile(result.data);
 if(saved.hash!==info.hash||saved.size!==info.size)throw Error('Stored original bill did not match');
 return {path,size:info.size,hash:info.hash};
}
export async function listPurchaseOriginals(supabase,documentId){
 if(!UUID.test(documentId))throw Error('Invalid purchase document');
 const bucket=supabase.storage.from(PURCHASE_BUCKET),files=[];
 for(let offset=0;;offset+=100){
 const {data,error}=await bucket.list(documentId.toLowerCase(),{limit:100,offset,sortBy:{column:'name',order:'asc'}});
 if(error||!data)throw Error(error?.message||'Cannot list original bills');
 files.push(...data.filter(x=>ORIGINAL_NAME.test(x.name)));
 if(data.length<100)return files;
 }
}
export async function downloadPurchaseOriginal(supabase,documentId,name){
 if(!UUID.test(documentId)||!ORIGINAL_NAME.test(name))throw Error('Invalid original bill');
 const {data,error}=await supabase.storage.from(PURCHASE_BUCKET).download(documentId.toLowerCase()+'/'+name);
 if(error||!data)throw Error(error?.message||'Download failed');
 const info=await inspectPurchaseFile(data);if(info.name!==name)throw Error('File checksum mismatch');
 return new Blob([info.buffer],{type:info.mime});
}
