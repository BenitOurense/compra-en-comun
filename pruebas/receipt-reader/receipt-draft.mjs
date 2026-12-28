/* Private, conservative, generic Spanish receipt transcription; no persistence. */
const flatten=s=>String(s??'').replace(/[\u00a0\u202f]/g,' ').replace(/\r/g,'').trim();
const money='-?\\d+(?:\\.\\d{3})*,\\d{2}';
const totalPattern=new RegExp('^(?:TOTAL(?:\\s+(?:A PAGAR|VENTA|TICKET|EUR))?|IMPORTE TOTAL)\\s*[:=]?\\s*('+money+')\\s*(?:€|EUR)?$','i');
const cents=s=>{const m=String(s).trim().match(/^(-?)(\d+(?:\.\d{3})*),(\d{2})$/);if(!m)return null;const n=Number(m[2].replace(/\./g,''))*100+Number(m[3]);return Number.isSafeInteger(n)&&n<1e8?(m[1]?-n:n):null;};
const validDate=s=>{const m=String(s??'').match(/(?:^|\b)(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})(?:\s+(?:HORA:?\s*)?)(\d{1,2}):(\d{2})(?::\d{2})?\b/i);if(!m)return '';let [d,mo,y,h,mi]=m.slice(1).map(Number);const dt=new Date(Date.UTC(y,mo-1,d));if(y<2000||y>=2100||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d||h>23||mi>59)return '';return dt.toISOString().slice(0,10)+'T'+String(h).padStart(2,'0')+':'+String(mi).padStart(2,'0');};
const cleanLineName=n=>n.length>0&&n.length<=180&&!/^(?:TOTAL|SUBTOTAL|TARJETA|VISA|MASTERCARD|EFECTIVO|CAMBIO|PAGADO|IVA|BASE|CUOTA|NIF|CIF|TEL[ÉE]FONO|CLIENTE|SOCIO|AUTORIZACI[ÓO]N)\b/i.test(n);

/* Gadis paper receipts use a dated header, no ARTICULOS label, and decimal dots.
   A store-specific boundary avoids interpreting VAT/payment/loyalty lines as goods. */
const gadisMoney='-?(?:\\d{1,6}[.,]\\d{2}|\\d{1,3}(?:\\.\\d{3})+,\\d{2})';
const gadisTotal=new RegExp('^TOTAL[\\s.:=\\-]*('+gadisMoney+')\\s*(?:€|EUR)?$','i');
const gadisRow=new RegExp('^(.+?)\\s+('+gadisMoney+')\\s*(?:€|EUR)?$','i');
const gadisCents=s=>cents(/^-?\d{1,6}\.\d{2}$/.test(s)?s.replace('.',','):s);
const gadisName=s=>s.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
function parseGadis(ll,fechaLocal){
 const issues=[],items=[],descuentos=[],unparsed=[];
 const headerEnd=ll.findIndex(s=>validDate(s)===fechaLocal&&fechaLocal);
 const storeHeader=ll.slice(0,Math.max(0,headerEnd)).some(s=>/^TIENDA\s*:/i.test(s));
 const totals=ll.map((s,i)=>[i,s.match(gadisTotal)]).filter(x=>x[1]&&x[0]>headerEnd);
 const bound=totals.length===1?totals[0]:null;
 const totalCent=bound?gadisCents(bound[1][1]):null;
 if(!fechaLocal)issues.push('Fecha y hora no inequívocas.');
 if(totalCent===null||totalCent<=0)issues.push('Total impreso no inequívoco.');
 if(!storeHeader||headerEnd<0||!bound)issues.push('No se reconoce la sección de productos de Gadis.');
 else {
  let end=bound[0];
  const loyalty=ll.findIndex((s,i)=>i>headerEnd&&i<end&&/^[-\s]*CLIENTE\s+GADIS\s*\+/i.test(s));
  if(loyalty>=0)end=loyalty;
  let previous=null;
  for(const row of ll.slice(headerEnd+1,end)){
   const prior=previous;previous=null;
   if(/^[-=.\s]{3,}$/.test(row))continue;
   const m=row.match(gadisRow);
   if(!m){unparsed.push(row);continue;}
   const amount=gadisCents(m[2]);
   if(amount===null){unparsed.push(row);continue;}
   if(amount<0){if(/^(?:DTO\.?|DESCUENTO|PROMO|CUP[ÓO]N|OFERTA)\b/i.test(m[1]))descuentos.push({concepto:m[1],cent:amount});else unparsed.push(row);continue;}
   const marked=/\[[O0]\]\s*$/i.test(m[1]);
   const name=m[1].replace(/\s*[-—]?\s*\[[O0]\]\s*$/i,'').trim();
   if(!cleanLineName(name)||!/[a-záéíóúñ]/i.test(name)){unparsed.push(row);continue;}
   // The receipt does not state actual unit counts or weights. Never invent them.
   const item={producto:name,cantidad:null,cantidadNoImpresa:true,unidad:'ud',totalCent:amount,precioReferenciaCent:null};
   if(marked&&prior&&!prior.ofertaSegundaUnidad&&prior.cantidad===null&&gadisName(prior.producto)===gadisName(name)&&prior.totalCent>amount&&amount>=0){prior.cantidad=1;item.cantidad=1;item.ofertaSegundaUnidad=true;}
   items.push(item);previous=item;
  }
 }
 if(unparsed.length)issues.push('Hay '+unparsed.length+' líneas sin reconocer, revísalas en el original.');
 if(items.some(x=>x.cantidad===null))issues.push('Gadis no imprime la cantidad o el peso de cada línea. Si no los conoces, se guardarán como no indicados y no se calculará un precio por unidad o kg.');
 if(items.some(x=>x.ofertaSegundaUnidad))issues.push('Se han propuesto parejas de oferta marcadas [O] con dos unidades. Confirma los nombres y cantidades; los importes originales se mantienen.');
 else issues.push('No se han reconocido productos.');
 const draft={cadena:'Gadis',tienda:'',fechaLocal,pagoLocal:null,totalCent,items,descuentos,issues,unparsed};
 return {...draft,...checkDraft(draft)};
}

export function parseDraft(text){
 const ll=flatten(text).split('\n').map(s=>s.trim().replace(/ +/g,' ')).filter(Boolean);
 const issues=[]; const tops=ll.slice(0,8).join(' ');
 const cadena=['Carrefour','DIA','Lidl','Gadis','Eroski','Mercadona','Alcampo'].find(x=>new RegExp('(?:^|\\W)'+x+'(?:$|\\W)','i').test(tops))||'Otros';
 const dates=[...new Set(ll.slice(0,15).map(validDate).filter(Boolean))];
 const fechaLocal=dates.length===1?dates[0]:'';
 if(cadena==='Gadis'&&!ll.some(s=>/^(?:ART[ÍI]CULOS|PRODUCTOS)(?:\s+(?:CANTIDAD|IMPORTE|PRECIO|TOTAL|UDS)){0,4}$/i.test(s)))return parseGadis(ll,fechaLocal);
 if(!fechaLocal)issues.push('Fecha y hora no inequívocas.');
 const boundaries=ll.map((s,i)=>[i,s.match(totalPattern)]).filter(x=>x[1]);
 const totalCent=boundaries.length===1?cents(boundaries[0][1][1]):null;
 if(totalCent===null||totalCent<=0)issues.push('Total impreso no inequívoco.');
 // A header clearly separating merchandise from payment is necessary for generic parsing.
 const start=ll.findIndex(s=>/^(?:ART[ÍI]CULOS|PRODUCTOS)(?:\s+(?:CANTIDAD|IMPORTE|PRECIO|TOTAL|UDS)){0,4}$/i.test(s));
 const end=boundaries.length===1?boundaries[0][0]:ll.length;
 if(start<0||start>=end)issues.push('No se reconoce la sección de productos.');
 const items=[], descuentos=[], unparsed=[];
 if(start>=0&&start<end)for(const row of ll.slice(start+1,end)){
   if(/^[-=.]{3,}$/.test(row)||/^(?:SUBTOTAL|TOTAL SIN DESCUENTOS)\s*[:=]?\s*[\d.,]+\s*€?$/i.test(row))continue;
   const m=row.match(new RegExp('^(.+?)\\s+('+money+')\\s*(?:€|EUR)?$','i'));
   if(!m){unparsed.push(row);continue;}
   const amount=cents(m[2]);if(amount===null){unparsed.push(row);continue;}
   if(amount<0){if(/^(?:DTO\.?|DESCUENTO|PROMO|CUP[ÓO]N|OFERTA)\b/i.test(m[1]))descuentos.push({concepto:m[1],cent:amount});else unparsed.push(row);continue;}
   // Only explicit units are filled; an unlabeled line remains editable with quantity missing.
   let name=m[1],q=null,unit='ud',pr=null;
   const qMatch=name.match(new RegExp('^(.+?)\\s+(\\d+(?:[,.]\\d{1,3})?)\\s*(ud(?:s|\\.)?|kg|g)?\\s*[x×]\\s*('+money+')$','i'));
   if(qMatch){name=qMatch[1];const n=Number(qMatch[2].replace(',','.'));const u=(qMatch[3]||'ud').toLowerCase();unit=/^(kg|g)$/.test(u)?'g':'ud';
    q=u==='kg'?Math.round(n*1000):n;pr=cents(qMatch[4]);
    if(!Number.isSafeInteger(q)||q<=0||pr===null||pr<0||Math.abs((unit==='g'&&u==='kg'?Math.round(q*pr/1000):q*pr)-amount)>1){unparsed.push(row);continue;} }
   else {
    const simple=name.match(/^(.+?)\s+(\d+(?:[,.]\d{1,3})?)\s*(ud(?:s|\.)?|kg|g)$/i);
    if(simple){name=simple[1];const n=Number(simple[2].replace(',','.'));const u=simple[3].toLowerCase();unit=/^(kg|g)$/.test(u)?'g':'ud';q=u==='kg'?Math.round(n*1000):n;if(!Number.isSafeInteger(q)||q<=0)q=null;}
   }
   if(!cleanLineName(name)){unparsed.push(row);continue;}
   items.push({producto:name,cantidad:q,unidad:unit,totalCent:amount,precioReferenciaCent:null});
 }
 if(unparsed.length)issues.push('Hay '+unparsed.length+' líneas sin reconocer, revísalas en el original.');
 if(items.some(p=>p.cantidad===null))issues.push('Confirma las cantidades no impresas de forma explícita.');
 if(!items.length)issues.push('No se han reconocido productos.');
 const draft={cadena,tienda:'',fechaLocal,pagoLocal:null,totalCent,items,descuentos,issues,unparsed};
 return {...draft,...checkDraft(draft)};
}
export function checkDraft(d){
 const centsOk=n=>Number.isSafeInteger(n)&&n>=0&&n<1e8;
 const errors=[];
 if(!Array.isArray(d.items)||!d.items.length||d.items.length>1500||d.items.some(p=>!cleanLineName(String(p.producto??'').trim())||!(Number.isSafeInteger(p.cantidad)&&p.cantidad>0||(p.cantidad===null&&p.cantidadNoImpresa===true&&p.unidad==='ud'&&p.precioReferenciaCent==null))||!['g','ud'].includes(p.unidad)||!centsOk(p.totalCent)))errors.push('Revisa nombres, cantidades, unidades e importes.');
 if(!Array.isArray(d.descuentos)||d.descuentos.some(x=>!String(x.concepto??'').trim()||!Number.isSafeInteger(x.cent)||x.cent>=0||x.cent<=-1e8))errors.push('Revisa descuentos.');
 const local=String(d.fechaLocal??''); const lm=local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/); if(!lm||validDate(lm[3]+'/'+lm[2]+'/'+lm[1]+' '+lm[4]+':'+lm[5])!==local)errors.push('Introduce la fecha y hora válidas.');
 if(!centsOk(d.totalCent)||d.totalCent<=0)errors.push('Introduce el total impreso.');
 const sum=Array.isArray(d.items)&&Array.isArray(d.descuentos)?d.items.reduce((s,p)=>s+(centsOk(p.totalCent)?p.totalCent:NaN),0)+d.descuentos.reduce((s,p)=>s+p.cent,0):NaN;
 const difference=Number.isSafeInteger(sum)&&centsOk(d.totalCent)?d.totalCent-sum:null;
 if(difference!==0)errors.push('La suma de artículos y descuentos debe coincidir exactamente con el total impreso.');
 return {calculatedCent:Number.isSafeInteger(sum)?sum:null,differenceCent:difference,balanced:difference===0,errors,requiresReview:true};
}
export function groupPdfText(items){
 const entries=items.filter(x=>typeof x.str==='string'&&x.str.trim()&&Array.isArray(x.transform)).map(x=>({str:x.str.trim(),x:x.transform[4],y:x.transform[5],h:Math.abs(x.height||x.transform[3]||10),w:x.width||0})).filter(x=>Number.isFinite(x.x)&&Number.isFinite(x.y)).sort((a,b)=>b.y-a.y||a.x-b.x);
 const rows=[];
 for(const a of entries){const last=rows.at(-1),tolerance=Math.min(3,Math.max(1,a.h*0.25));if(last&&Math.abs(last.y-a.y)<=tolerance)last.items.push(a);else rows.push({y:a.y,items:[a]});}
 return rows.map(r=>r.items.sort((a,b)=>a.x-b.x).map(x=>x.str).join(' ')).join('\n');
}
