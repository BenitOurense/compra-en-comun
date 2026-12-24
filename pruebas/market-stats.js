/* Private purchase ledger. Account-scoped on this device; no network writes. */
'use strict';
(function(root){
 const KEY='market-stats-private-v1-';
 const DEFAULT=['Alimentación','Snacks y caprichos','Bebidas','Alcohol','Limpieza','Higiene personal','Bebé','Mascotas','Hogar','Salud','Ocio y celebraciones','Otros'];
 const REASONS=['Sin clasificar','Previsto','Extra necesario','Capricho'];
 const clean=(x,max=180)=>String(x??'').trim().slice(0,max);
 const norm=x=>clean(x).toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
 const clone=x=>JSON.parse(JSON.stringify(x));
 const dict=()=>Object.create(null),own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined;
 const cents=x=>Number.isSafeInteger(x)&&Math.abs(x)<=100000000;
 const date=x=>typeof x==='string'&&/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$/.test(x)&&!isNaN(Date.parse(x))&&new Date(x.slice(0,10)+'T12:00:00Z').toISOString().slice(0,10)===x.slice(0,10);
 const ok=(b,msg)=>{if(!b)throw Error(msg);};
 function key(uid){ok(typeof uid==='string'&&uid&&uid!=='signed-out'&&uid!=='guest','Inicia sesión con tu propia cuenta.');return KEY+encodeURIComponent(uid);}
 function read(uid){const s=localStorage.getItem(key(uid));if(!s)return {tickets:[],categories:DEFAULT.slice(),defaults:{},planned:{}};let d;try{d=JSON.parse(s);}catch{throw Error('No se puede leer el historial; no se ha sobrescrito.');}ok(d&&Array.isArray(d.tickets)&&Array.isArray(d.categories)&&d.defaults&&d.planned,'Historial local no válido.');return d;}
 function write(uid,d){try{localStorage.setItem(key(uid),JSON.stringify(d));}catch{throw Error('No hay espacio o permiso para guardar; el historial anterior se conserva.');}}
 function amount(s){const x=clean(s,25).replace(',','.');ok(/^\d+(?:\.\d{1,2})?$/.test(x),'Introduce un importe en euros con hasta dos decimales.');const n=Math.round(Number(x)*100);ok(cents(n)&&n>=0,'Importe fuera de rango.');return n;}
 function localTime(iso=new Date().toISOString()){const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(iso));const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;}
 function validSource(raw,{manual=false}={}){
  ok(raw&&typeof raw==='object'&&date(raw.fechaLocal)&&cents(raw.totalCent)&&raw.totalCent>=0&&Array.isArray(raw.items)&&raw.items.length>0&&raw.items.length<=1500,'Ticket incompleto o no válido.');
  if(!manual)ok(raw.version===1&&raw.moneda==='EUR'&&raw.zona==='Europe/Madrid'&&/^[a-f0-9]{64}$/i.test(raw.id)&&['carrefour','dia','lidl'].includes(raw.cadena),'Formato de exportación del supermercado no reconocido.');
  const cadena=clean(raw.cadena,50).toLocaleLowerCase('es'),tienda=clean(raw.tienda,150);ok(cadena,'Indica un supermercado.');
  const items=raw.items.map(p=>{ok(p&&clean(p.producto)&&clean(p.producto)===String(p.producto).trim()&&cents(p.totalCent)&&p.totalCent>=0&&Number.isSafeInteger(p.cantidad)&&p.cantidad>0&&['g','ud'].includes(p.unidad),'Una línea del ticket no es válida.');
    const ref=p.precioReferenciaCent;ok(ref==null||(cents(ref)&&ref>=0),'Precio de referencia no válido.');
    return {producto:clean(p.producto),cantidad:p.cantidad,unidad:p.unidad,totalCent:p.totalCent,precioReferenciaCent:ref??null};});
  const descuentos=(raw.descuentos||[]).map(d=>{ok(d&&clean(d.concepto)&&cents(d.cent)&&d.cent<=0,'Descuento no válido.');return {concepto:clean(d.concepto),cent:d.cent};});
  const ajustes=descuentos.reduce((a,d)=>a+d.cent,0),lineas=items.reduce((a,p)=>a+p.totalCent,0);
  ok(lineas+ajustes===raw.totalCent,'El total no cuadra con los productos y descuentos.');
  if(raw.pendienteRepartirCent!=null)ok(raw.pendienteRepartirCent===-ajustes,'El descuento pendiente no coincide.');
  const applied=raw.descuentoYaAplicadoCent;ok(applied==null||(cents(applied)&&applied>=0),'Descuento aplicado no válido.');
  ok(raw.pagoLocal==null||date(raw.pagoLocal),'Hora de pago no válida.');
  return {version:1,id:clean(raw.id,100),cadena,tienda,fechaLocal:raw.fechaLocal,pagoLocal:raw.pagoLocal??null,zona:'Europe/Madrid',moneda:'EUR',totalCent:raw.totalCent,items,descuentos,pendienteRepartirCent:-ajustes,descuentoYaAplicadoCent:applied??0};
 }
 function normalizeTicket(source,d,uid,alias,meta={}){return {source,listId:clean(meta.listId,180)||null,listName:clean(meta.listName,70)||'Otros',payer:clean(meta.payer,60)||clean(alias,60)||'Yo',linkedId:null,planKnown:false,missing:[],annotation:source.items.map(p=>({category:own(d.defaults,norm(p.producto))||'Otros',included:true,reason:'Sin clasificar'})),attachment:meta.attachment||null,reviewStatus:'pending'};}
 function importJSON(uid,raw,alias){const d=read(uid),arr=Array.isArray(raw)?raw:raw?.version===1&&Array.isArray(raw.tickets)?raw.tickets:[raw];ok(arr.length>0&&arr.length<=1000,'Selecciona un archivo de hasta 1000 tickets.');
  const valid=arr.map(r=>validSource(r));let added=0,duplicates=0;
  for(const s of valid){const saved=d.tickets.find(t=>t.source.id===s.id);if(saved){ok(JSON.stringify(saved.source)===JSON.stringify(s),'El mismo identificador contiene importes distintos. Revisa el archivo; no se ha importado.');duplicates++;continue;}d.tickets.push(normalizeTicket(s,d,uid,alias));added++;}
  write(uid,d);return {added,duplicates};
 }
 function possibleDuplicate(uid,raw){return read(uid).tickets.some(t=>t.source.cadena===clean(raw.cadena,50).toLocaleLowerCase('es')&&t.source.fechaLocal===raw.fechaLocal&&t.source.totalCent===raw.totalCent);}
 const validHash=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
 function fileId(hash){ok(validHash(hash),'Huella de documento no válida.');return 'manual-file-'+hash;}
 function existingFile(uid,hash){const id=fileId(hash);return read(uid).tickets.some(t=>t.source.id===id||t.attachment?.sha256===hash);}
 function prepareManual(uid,raw,hash){if(hash)ok(!existingFile(uid,hash),'Este documento ya está registrado.');return validSource({...raw,id:hash?fileId(hash):'manual-'+(crypto.randomUUID?.()||Date.now()+Math.random()),version:1,moneda:'EUR',zona:'Europe/Madrid'},{manual:true});}
 function addManual(uid,raw,alias,meta={}){const d=read(uid),hash=meta.attachment?.sha256;const source=prepareManual(uid,raw,hash);const t=normalizeTicket(source,d,uid,alias,meta);d.tickets.push(t);write(uid,d);return source.id;}
 function reviewState(t){return t.reviewStatus==='validated'?'validated':t.reviewStatus==='pending'?'pending':'unknown';}
 function validateTicket(uid,id){const d=read(uid),t=d.tickets.find(x=>x.source.id===id);ok(t,'Ticket no disponible.');validSource(t.source,{manual:true});t.reviewStatus='validated';write(uid,d);}

 function patch(uid,id,patch){const d=read(uid),t=d.tickets.find(x=>x.source.id===id);ok(t,'Ticket no disponible.');
  if('payer'in patch){ok(clean(patch.payer,60),'Indica quién pagó.');t.payer=clean(patch.payer,60);}
  if('listId'in patch){t.listId=clean(patch.listId,180)||null;t.listName=clean(patch.listName,70)||'Otros';if(t.linkedId&&t.listId!==patch.previousListId){t.linkedId=null;t.autoLinkDisabled=true;t.planKnown=false;t.missing=[];t.annotation.forEach(a=>{if(a.autoReason){a.reason='Sin clasificar';delete a.autoReason;}});}}
  write(uid,d);
 }
 function editLine(uid,id,index,edit,scope='once'){const d=read(uid),t=d.tickets.find(x=>x.source.id===id),a=t?.annotation[index];ok(a,'Producto no disponible.');if('category'in edit){ok(d.categories.includes(edit.category),'Categoría no válida.');a.category=edit.category;const n=norm(t.source.items[index].producto);if(scope==='future'||scope==='all')Object.defineProperty(d.defaults,n,{value:edit.category,writable:true,enumerable:true,configurable:true});if(scope==='all')for(const other of d.tickets)other.source.items.forEach((p,i)=>{if(norm(p.producto)===n)other.annotation[i].category=edit.category;});}
  if('included'in edit)a.included=edit.included===true;
  if('reason'in edit){ok(REASONS.includes(edit.reason),'Motivo no válido.');a.reason=edit.reason;delete a.autoReason;}write(uid,d);
 }
 function addCategory(uid,name){const d=read(uid),n=clean(name,50);ok(n&&!d.categories.some(x=>norm(x)===norm(n)),'La categoría ya existe o está vacía.');d.categories.push(n);write(uid,d);}
 function capturePlan(uid,list){if(!uid||uid==='guest'||uid==='signed-out'||!list?.id)return;const d=read(uid),prior=d.planned[list.id];if(prior&&Date.now()-Date.parse(prior.createdAt)<12*3600000)return;d.planned[list.id]={createdAt:new Date().toISOString(),items:clone(list.items)};write(uid,d);}
 function getPlan(uid,id){if(!uid||uid==='guest'||uid==='signed-out')return null;const p=read(uid).planned[id];return p&&Date.now()-Date.parse(p.createdAt)<12*3600000?clone(p):null;}
 function clearPlan(uid,id){if(!uid||uid==='guest'||uid==='signed-out')return;const d=read(uid);delete d.planned[id];write(uid,d);}
 function candidates(t,history,all){const result=[],used=new Set(all.filter(x=>x!==t&&x.source.id!==t.source.id).map(x=>x.linkedId).filter(Boolean));
  const names=new Set(t.source.items.map(x=>norm(x.producto)));
  for(const r of history){if(r.status!=='confirmed'||used.has(r.id)||!r.createdAt||!/(?:Z|[+-]\d{2}:\d{2})$/.test(r.createdAt)||!Array.isArray(r.items)||(r.cadena&&norm(r.cadena)!==norm(t.source.cadena)))continue;let local;try{local=localTime(r.createdAt);}catch{continue;}const delta=Math.min(...[t.source.fechaLocal,t.source.pagoLocal].filter(Boolean).map(x=>Math.abs(Date.parse(x+'Z')-Date.parse(local+'Z'))/60000));if(delta>25)continue;
   const sourceNames=new Set(r.items.map(x=>norm(x.name)).filter(Boolean));const overlap=[...sourceNames].filter(x=>names.has(x)).length;const ratio=overlap/Math.max(sourceNames.size,names.size,1);
   if(overlap>0)result.push({record:r,delta,overlap,ratio,strong:delta<=10&&overlap>=2&&ratio>=0.5});}
  return result.sort((a,b)=>b.overlap-a.overlap||a.delta-b.delta);}
 function link(uid,id,record){const d=read(uid),t=d.tickets.find(x=>x.source.id===id);ok(t&&record?.status==='confirmed'&&record.id&&!d.tickets.some(x=>x.source.id!==id&&x.linkedId===record.id),'La compra ya está vinculada o no está confirmada.');
  t.linkedId=record.id;t.listId=record.listId;t.listName=record.listName||'Otros';const original=record.planned?.items;
  t.planKnown=Array.isArray(original);const planned=new Set(t.planKnown?original.map(x=>norm(x.name)):[]);const purchased=new Set(record.items.map(x=>norm(x.name)));
  t.missing=t.planKnown?original.filter(i=>!purchased.has(norm(i.name))).map(i=>clean(i.name)):[];t.annotation.forEach((a,i)=>{if(t.planKnown&&planned.has(norm(t.source.items[i].producto))&&a.reason==='Sin clasificar'){a.reason='Previsto';a.autoReason=true;}});write(uid,d);
 }
 function autoLink(uid,history){const d=read(uid),proposals=d.tickets.filter(t=>!t.linkedId&&!t.listId&&!t.autoLinkDisabled).map(t=>({t,choices:candidates(t,history,d.tickets)}));let added=0;
  for(const p of proposals){if(p.choices.length!==1||!p.choices[0].strong)continue;const r=p.choices[0].record;if(proposals.some(q=>q!==p&&q.choices.some(c=>c.record.id===r.id)))continue;link(uid,p.t.source.id,r);added++;}return added;}
 function unlink(uid,id){const d=read(uid),t=d.tickets.find(x=>x.source.id===id);ok(t,'Ticket no disponible.');t.linkedId=null;t.autoLinkDisabled=true;t.planKnown=false;t.missing=[];t.annotation.forEach(a=>{if(a.autoReason){a.reason='Sin clasificar';delete a.autoReason;}});write(uid,d);}
 function summary(tickets){const m={total:0,included:0,excluded:0,adjustments:0,count:tickets.length,categories:dict(),reasons:dict(),payers:dict(),markets:dict(),missing:0};
  for(const t of tickets){m.total+=t.source.totalCent;m.adjustments+=t.source.descuentos.reduce((a,d)=>a+d.cent,0);m.payers[t.payer]=(m.payers[t.payer]||0)+t.source.totalCent;m.markets[t.source.cadena]=(m.markets[t.source.cadena]||0)+t.source.totalCent;m.missing+=t.missing?.length||0;
   t.source.items.forEach((p,i)=>{const a=t.annotation[i];if(!a.included){m.excluded+=p.totalCent;return;}m.included+=p.totalCent;m.categories[a.category]=(m.categories[a.category]||0)+p.totalCent;m.reasons[a.reason]=(m.reasons[a.reason]||0)+p.totalCent;});}return m;}
 function setAttachment(uid,id,attachment){const d=read(uid),t=d.tickets.find(x=>x.source.id===id);ok(t,'Ticket no disponible');t.attachment={name:clean(attachment.name,180),type:clean(attachment.type,100)};write(uid,d);}
 function history(tickets){return tickets.flatMap(t=>t.source.items.map((p,i)=>({...p,date:t.source.fechaLocal.slice(0,10),market:t.source.cadena,unitCent:p.unidad==='g'?Math.round(p.totalCent*1000/p.cantidad):Math.round(p.totalCent/p.cantidad),excluded:!t.annotation[i].included}))).sort((a,b)=>b.date.localeCompare(a.date));}
 root.MarketStats={DEFAULT,REASONS,read,amount,localTime,validSource,importJSON,addManual,possibleDuplicate,setAttachment,fileId,existingFile,prepareManual,reviewState,validateTicket,patch,editLine,addCategory,capturePlan,getPlan,clearPlan,candidates,link,autoLink,unlink,summary,history,norm};
 if(typeof module!=='undefined')module.exports=root.MarketStats;
})(globalThis);
