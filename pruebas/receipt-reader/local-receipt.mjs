/* Local only. All dependency URLs are same-origin, selected in code, not derived from files. */
import {groupPdfText,parseDraft,checkDraft} from './receipt-draft.mjs?v=0.45.5';
const asset=p=>new URL('assets/'+p,import.meta.url).href;
let pdfLoad=null,ocrLoad=null;
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Cancelado','AbortError');};
const MAX_FILE=10*1024*1024,MAX_PIXELS=8e6,MAX_PAGES=6;
async function pdfLib(){if(!pdfLoad)pdfLoad=import(asset('pdf/pdf.min.mjs')).then(lib=>{lib.GlobalWorkerOptions.workerSrc=asset('pdf/pdf.worker.min.mjs');return lib;}).catch(e=>{pdfLoad=null;throw e;});return pdfLoad;}
async function ocrLib(){if(!ocrLoad)ocrLoad=new Promise((res,rej)=>{const s=document.createElement('script');s.src=asset('ocr/tesseract.min.js');s.onload=()=>res(globalThis.Tesseract);s.onerror=()=>{s.remove();rej(Error('No se pudo cargar el lector local.'));};document.head.append(s);}).catch(e=>{ocrLoad=null;throw e;});return ocrLoad;}
function canvas(w,h){if(!w||!h||!Number.isFinite(w*h)||w*h>MAX_PIXELS)throw Error('Imagen demasiado grande para una lectura segura.');const c=document.createElement('canvas');c.width=Math.max(1,Math.floor(w));c.height=Math.max(1,Math.floor(h));return c;}
async function createReader({progress=()=>{},signal}={}){
 const t=await ocrLib();cancelled(signal);
 const worker=await t.createWorker('spa',1,{workerPath:asset('ocr/worker.min.js'),corePath:asset('ocr').replace(/\/$/,''),langPath:asset('ocr/lang').replace(/\/$/,''),workerBlobURL:false,legacyCore:false,legacyLang:false,cacheMethod:'none',gzip:true,logger:m=>progress({stage:m.status,progress:m.progress})});
 try{cancelled(signal);await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});return worker;}catch(e){await worker.terminate();throw e;}
}
async function imageCanvas(file,enhance=false){
 const url=URL.createObjectURL(file);
 try{const img=new Image();img.src=url;await img.decode();const w=img.naturalWidth,h=img.naturalHeight,ratio=Math.min(enhance?2:1,(enhance?4096:2600)/Math.max(w,h),Math.sqrt(MAX_PIXELS/(w*h)));const c=canvas(w*ratio,h*ratio),ctx=c.getContext('2d',{willReadFrequently:enhance});ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);if(enhance)ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,c.width,c.height);
 if(enhance){const pixels=ctx.getImageData(0,0,c.width,c.height),p=pixels.data;let lo=255,hi=0;for(let i=0;i<p.length;i+=4){const g=Math.round(0.299*p[i]+0.587*p[i+1]+0.114*p[i+2]);p[i]=p[i+1]=p[i+2]=g;lo=Math.min(lo,g);hi=Math.max(hi,g);}if(hi-lo>20)for(let i=0;i<p.length;i+=4)p[i]=p[i+1]=p[i+2]=Math.round((p[i]-lo)*255/(hi-lo));ctx.putImageData(pixels,0,0);}
 return c;}finally{URL.revokeObjectURL(url);}
}
export async function readReceipt(file,{progress=()=>{},signal,allowRaster=true}={}){
 if(!file||!file.size||file.size>MAX_FILE)throw Error('Selecciona un justificante de hasta 10 MB.');
 const isPdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name||'');
 if(!isPdf&&!/^image\/(?:jpeg|png|webp|bmp|heic|heif)$/i.test(file.type||''))throw Error('Formato de imagen no admitido.');
 cancelled(signal);
 let worker=null,doc=null,task=null;
 const pages=[];let source='pdf-text',confidence=[];
 const recognize=async c=>{cancelled(signal);if(!worker)worker=await createReader({progress,signal});cancelled(signal);try{const {data}=await worker.recognize(c);confidence.push(data.confidence);cancelled(signal);return data.text;}finally{c.width=c.height=1;}};
 try{
  if(isPdf){
   const lib=await pdfLib(),data=new Uint8Array(await file.arrayBuffer());cancelled(signal);
   task=lib.getDocument({data,isEvalSupported:false,useSystemFonts:true,stopAtErrors:true,disableFontFace:true,enableXfa:false});
   doc=await task.promise; if(doc.numPages>MAX_PAGES)throw Error('Elige un único ticket PDF de hasta seis páginas.');
   for(let p=1;p<=doc.numPages;p++){cancelled(signal);const page=await doc.getPage(p);try{
    const content=await page.getTextContent(),text=groupPdfText(content.items);
    // OCR only for pages without usable text, not for PDFs with incomplete/unclear text layers.
    if(text.replace(/\s/g,'').length>=25){pages.push(text);continue;}
    if(!allowRaster)throw Error('El PDF no contiene texto legible. Necesita OCR.');
    source='pdf-raster-or-mixed';const v0=page.getViewport({scale:1}),scale=Math.min(3,2600/Math.max(v0.width,v0.height),Math.sqrt(MAX_PIXELS/(v0.width*v0.height)));const v=page.getViewport({scale}),c=canvas(v.width,v.height);
    await page.render({canvasContext:c.getContext('2d'),viewport:v}).promise;pages.push(await recognize(c));
   }finally{page.cleanup();}}
  }else{
   if(!allowRaster)throw Error('La lectura de fotografías necesita OCR.');
   source='photo';pages.push(await recognize(await imageCanvas(file)));
  }
  cancelled(signal);
  let text=pages.join('\n'),draft=parseDraft(text);
  // One bounded, local second pass only for poorly decoded Gadis paper receipts.
  if(!isPdf&&draft.cadena==='Gadis'&&(!draft.balanced||draft.unparsed.length)){
   try{cancelled(signal);const retryText=await recognize(await imageCanvas(file,true)),retry=parseDraft(retryText);
   if(retry.cadena==='Gadis'&&retry.fechaLocal&&(!draft.fechaLocal||retry.fechaLocal===draft.fechaLocal)&&retry.items.length&&retry.balanced&&retry.unparsed.length===0&&(!draft.totalCent||retry.totalCent===draft.totalCent)){text=retryText;draft=retry;}}catch(e){cancelled(signal);/* Keep the first editable draft if retry fails. */}
  }
  return {source,confidence:confidence.length?Math.min(...confidence):null,pageCount:pages.length,draft,text,...checkDraft(draft),requiresReview:true};
 }finally{if(worker)await worker.terminate();if(task)await task.destroy();}
}
