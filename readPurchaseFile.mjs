import {parsePages} from './purchaseParser.mjs';
import {tokensFromTsv} from './ocrTokens.mjs';
async function createOCR(progress){
 const {createWorker}=await import('tesseract.js');
 const base=new URL('/ocr/',window.location.origin).href.replace(/\/$/,'');
 const worker=await createWorker('eng',1,{workerPath:base+'/worker.min.js',corePath:base,langPath:base,workerBlobURL:false,logger:m=>progress('OCR: '+m.status+' '+Math.round((m.progress||0)*100)+'%')});
 await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});return worker;
}
async function imageCanvas(file){
 const url=URL.createObjectURL(file);
 try{const img=await new Promise((res,rej)=>{let im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(Error('Image open failed. JPG or PNG निवडा.'));im.src=url});const scale=Math.min(1,2200/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);return c;}finally{URL.revokeObjectURL(url)}
}
async function ocrPage(worker,canvas){const {data}=await worker.recognize(canvas,{}, {tsv:true});return tokensFromTsv(data.tsv,canvas.width,canvas.height)}
export async function readPurchaseFile(file,progress){
 if(file.size>15*1024*1024)throw Error('File 15 MB पेक्षा लहान असावी.');
 const buffer=await file.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
 let pages=[],ocr=null,usedOCR=false;let doc;
 try{
  if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){
   const pdfjs=await import('pdfjs-dist/build/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
   doc=await pdfjs.getDocument({data:new Uint8Array(buffer),isEvalSupported:false}).promise;
   if(doc.numPages>20)throw Error('Maximum 20 pages per bill');
   for(let i=1;i<=doc.numPages;i++){progress('Reading PDF page '+i+'/'+doc.numPages);const p=await doc.getPage(i);const items=(await p.getTextContent()).items;
    if(items.filter(t=>t.str?.trim()).length>=12){pages.push(items);continue}
    if(doc.numPages>8)throw Error('Scanned PDF: maximum 8 pages. Split into smaller files.');
    if(!ocr)ocr=await createOCR(progress);usedOCR=true;
    const view=p.getViewport({scale:1});const viewport=p.getViewport({scale:Math.min(3,2000/Math.max(view.width,view.height))});const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;pages.push(await ocrPage(ocr,canvas));canvas.width=canvas.height=0;
   }
  }else if(file.type.startsWith('image/')||/\.(png|jpe?g)$/i.test(file.name)){
   usedOCR=true;const canvas=await imageCanvas(file);ocr=await createOCR(progress);pages=[await ocrPage(ocr,canvas)];canvas.width=canvas.height=0;
  }else throw Error('PDF, JPG or PNG file निवडा.');
  const result=parsePages(pages);return {...result,usedOCR,hash,warning:result.warning||usedOCR};
 }finally{if(doc)await doc.destroy();if(ocr)await ocr.terminate()}
}
