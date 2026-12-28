/* Private purchase ledger. Account-scoped on this device; no network writes. */
'use strict';
(function(root){
 const KEY='market-stats-private-v1-';
 const DEFAULT=['Alimentación','Snacks y caprichos','Bebidas','Alcohol','Limpieza','Higiene personal','Bebé','Mascotas','Hogar','Salud','Ocio y celebraciones','Otros'];
 const REASONS=['Sin clasificar','Previsto','Extra necesario','Capricho'];
 const clean=(x,max=180)=>String(x??'').trim().slice(0,max);
 const norm=x=>clean(x).toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();

 // Match only named food/household identities and known receipt abbreviations. No arbitrary fuzzy substring matches.
 const productRules=[
  [/^(?:lechuga\s+)?iceberg(?:\s+\d+)?$/,'lettuce:iceberg','Alimentación'],
  [/^lechugas?(?:\s+\d+)?$/,'lettuce:','Alimentación'],
  [/^tomates?(?:\s+(rama|raf|cherry|pera|ensalada|rosa))?(?:\s+\d+)?$/,'tomato:$1','Alimentación'],
  [/^(?:boniatos?|batatas?)(?:\s+\d+)?$/,'sweet-potato:','Alimentación'],
  [/^platanos?(?:\s+\d+\s*envasado|\s+envasado|\s+canarias|\s+\d+)?$/,'banana:','Alimentación'],
  [/^(?:mandarinas?|mandar|mandarina clem|mandar clem)(?:\s+bruno|\s+clem(?:entina)?|\s+\d+)*$/,'mandarin:','Alimentación'],
  [/^aguacates?(?:\s+(hass|fuerte))?(?:\s+\d+)?$/,'avocado:$1','Alimentación'],
  [/^cilantro(?:\s+manojo)?(?:\s+p)?$/,'cilantro:','Alimentación'],
  [/^(?:jabon\s+(?:de\s+|para\s+)?biberon(?:es)?|limpia\s*biberon(?:es)?)(?:\s+teti(?:na[s]?)?)?$/,'bottle-cleaner:','Bebé'],
  [/^(?:bolsas?\s+(?:caca\s+|excrementos?\s+(?:de\s+)?)?(?:perros?|mascotas?))(?:\s+\d+)?$/,'pet-bags:','Mascotas'],
  [/^cafe(?:\s+(?:bonka|arab|arabica|grano|molido|natural|descafeinado|mezcla|tueste|\d+|g|kg))*$/,'coffee:$1','Alimentación'],
  [/^(?:solom(?:illo)?\s+pollo|solomillo\s+de\s+pollo)(?:\s+corral)?$/,'chicken-tenderloin:','Alimentación'],
  [/^pechuga(?:s)?\s+(?:de\s+)?pollo(?:\s+(al ajillo))?$/,'chicken-breast:$1','Alimentación'],
  [/^bolsas?\s+(?:de\s+)?plastic[oa]s?$/,'shopping-bag:','Hogar'],
  [/^pan(?:\s+(?:integral|molde|barra|de molde))?$/,'bread:$1','Alimentación'],
  [/^leche(?:\s+(?:entera|semi|semidesnatada|desnatada|sin lactosa))?$/,'milk:$1','Alimentación'],
  [/^huevos?(?:\s+\d+)?$/,'eggs:','Alimentación'],
  [/^manzanas?(?:\s+(golden|reineta|fuji|gala))?(?:\s+\d+)?$/,'apple:$1','Alimentación'],
  [/^patatas?(?:\s+\d+)?$/,'potato:','Alimentación'],
  [/^zanahorias?(?:\s+\d+)?$/,'carrot:','Alimentación'],
  [/^cebollas?(?:\s+\d+)?$/,'onion:','Alimentación'],
  [/^naranjas?(?:\s+\d+)?$/,'orange:','Alimentación'],
  [/^yogur(?:es)?(?:\s+natural)?$/,'yogurt:','Alimentación']
 ];
 function identity(name){const n=norm(name);for(const [re,key,category] of productRules){const m=n.match(re);if(m){let k=key.replace('$1',m[1]||'');if(k.startsWith('coffee:')&&n!=='cafe')k='coffee:'+n.slice(5);if(k.startsWith('bread:')&&n!=='pan')k='bread:'+n.slice(4);if(k.startsWith('milk:')&&n!=='leche')k='milk:'+n.slice(6);return {key:k,category};}}return null;}
 function equivalent(a,b){if(norm(a)===norm(b))return true;const x=identity(a),y=identity(b);if(!x||!y)return false;const [k,v]=x.key.split(':'),[l,w]=y.key.split(':');return k===l&&(!v||!w||v===w);}
 function suggestCategory(name){const id=identity(name);if(id)return id.category;
  const n=norm(name);
  if(/^(?:tomate|lechuga|patata|cebolla|zanahoria|aguacate|mandarina|platano|boniato|batata|pollo|pechuga|solomillo|arroz|pasta|queso|yogur|huevo|pan|leche|cafe)\b/.test(n))return 'Alimentación';
  if(/^(?:panales|toallitas bebe|limpiabiberon|limpiabiberones|jabon biberones)\b/.test(n))return 'Bebé';
  if(/^(?:pienso|arena gato|bolsas mascota|bolsas perro)\b/.test(n))return 'Mascotas';
  if(/^(?:detergente|lejia|lavavajillas|limpiador|suavizante)\b/.test(n))return 'Limpieza';
  if(/^(?:champu|gel ducha|dentifrico|desodorante)\b/.test(n))return 'Higiene personal';
  if(/^(?:agua mineral|refresco|zumo)\b/.test(n))return 'Bebidas';
  return null;
 }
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
  const items=raw.items.map(p=>{ok(p&&clean(p.producto)&&clean(p.producto)===String(p.producto).trim()&&cents(p.totalCent)&&p.totalCent>=0&&(Number.isSafeInteger(p.cantidad)&&p.cantidad>0||(p.cantidad===null&&p.cantidadNoImpresa===true&&p.unidad==='ud'&&p.precioReferenciaCent==null))&&['g','ud'].includes(p.unidad),'Una línea del ticket no es válida.');
    const ref=p.precioReferenciaCent;ok(ref==null||(cents(ref)&&ref>=0),'Precio de referencia no válido.');
    return {producto:clean(p.producto),cantidad:p.cantidad,...(p.cantidad===null?{cantidadNoImpresa:true}:{}),...(p.ofertaSegundaUnidad===true?{ofertaSegundaUnidad:true}:{}),unidad:p.unidad,totalCent:p.totalCent,precioReferenciaCent:ref??null};});
  const descuentos=(raw.descuentos||[]).map(d=>{ok(d&&clean(d.concepto)&&cents(d.cent)&&d.cent<=0,'Descuento no válido.');return {concepto:clean(d.concepto),cent:d.cent};});
  const ajustes=descuentos.reduce((a,d)=>a+d.cent,0),lineas=items.reduce((a,p)=>a+p.totalCent,0);
  ok(lineas+ajustes===raw.totalCent,'El total no cuadra con los productos y descuentos.');
  if(raw.pendienteRepartirCent!=null)ok(raw.pendienteRepartirCent===-ajustes,'El descuento pendiente no coincide.');
  const applied=raw.descuentoYaAplicadoCent;ok(applied==null||(cents(applied)&&applied>=0),'Descuento aplicado no válido.');
  ok(raw.pagoLocal==null||date(raw.pagoLocal),'Hora de pago no válida.');
  return {version:1,id:clean(raw.id,100),cadena,tienda,fechaLocal:raw.fechaLocal,pagoLocal:raw.pagoLocal??null,zona:'Europe/Madrid',moneda:'EUR',totalCent:raw.totalCent,items,descuentos,pendienteRepartirCent:-ajustes,descuentoYaAplicadoCent:applied??0};
 }
 function normalizeTicket(source,d,uid,alias,meta={}){return {source,listId:clean(meta.listId,180)||null,listName:clean(meta.listName,70)||'Otros',payer:clean(meta.payer,60)||clean(alias,60)||'Yo',linkedId:null,planKnown:false,missing:[],annotation:source.items.map(p=>({category:own(d.defaults,norm(p.producto))||suggestCategory(p.producto)||'Otros',categorySource:own(d.defaults,norm(p.producto))?'manual':'auto',included:true,reason:'Sin clasificar'})),attachment:meta.attachment||null,reviewStatus:'pending'};}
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
 function validateTicket(uid,id){const d=read(uid),t=d.tickets.find(x=>x.source.id===id);ok(t,'Ticket no disponible.');validSource(t.source,{manual:true});for(let i=0;i<t.annotation.length;i++){const a=t.annotation[i],cat=categorySuggestion(t,d,i);if(cat){a.category=cat;a.categorySource='auto';}}t.reviewStatus='validated';write(uid,d);}

 function patch(uid,id,patch){const d=read(uid),t=d.tickets.find(x=>x.source.id===id);ok(t,'Ticket no disponible.');
  if('payer'in patch){ok(clean(patch.payer,60),'Indica quién pagó.');t.payer=clean(patch.payer,60);}
  if('listId'in patch){const listId=clean(patch.listId,180)||null;ok(!t.linkedId||listId===(t.listId||null),'La lista de una compra vinculada es histórica. Distribuye los productos por línea o desvincula expresamente.');if(!t.linkedId){t.listId=listId;t.listName=listId?(clean(patch.listName,70)||'Lista'):'Otros';}}
  write(uid,d);
 }
 function editLine(uid,id,index,edit,scope='once'){const d=read(uid),t=d.tickets.find(x=>x.source.id===id),a=t?.annotation[index];ok(a,'Producto no disponible.');if('category'in edit){ok(d.categories.includes(edit.category),'Categoría no válida.');a.category=edit.category;a.categorySource='manual';const n=norm(t.source.items[index].producto);if(scope==='future'||scope==='all')Object.defineProperty(d.defaults,n,{value:edit.category,writable:true,enumerable:true,configurable:true});if(scope==='all')for(const other of d.tickets)other.source.items.forEach((p,i)=>{if(norm(p.producto)===n){other.annotation[i].category=edit.category;other.annotation[i].categorySource='manual';}});}
  if('included'in edit)a.included=edit.included===true;
  if('reason'in edit){ok(REASONS.includes(edit.reason),'Motivo no válido.');a.reason=edit.reason;delete a.autoReason;}write(uid,d);
 }
 // Each line inherits the receipt list unless explicitly assigned to another analytical bucket.
 const allocationKey=listId=>listId?'list:'+listId:':otros';
 function effectiveAllocation(t,index){const a=t.annotation[index]?.allocation,overridden=!!a&&typeof a==='object'&&Object.hasOwn(a,'listId'),listId=clean(overridden?a.listId:t.listId,180)||null;return {listId,listName:listId?(clean(overridden?a.listName:t.listName,70)||'Lista histórica'):'Otros',key:allocationKey(listId),inherited:!overridden};}
 function lineMatches(t,index,key=''){return !key||effectiveAllocation(t,index).key===key;}
 function hasAllocation(t,key=''){return !key||t.source.items.some((p,i)=>lineMatches(t,i,key));}
 function allocatedTotal(t,key=''){return t.source.items.reduce((sum,p,i)=>sum+(lineMatches(t,i,key)?p.totalCent:0),0);}
 function allocateLine(uid,id,index,allocation){const d=read(uid),t=d.tickets.find(x=>x.source.id===id),a=t?.annotation[index];ok(a&&Number.isSafeInteger(index)&&index>=0&&index<t.source.items.length,'Producto no disponible.');
  if(allocation===null)delete a.allocation;else{ok(allocation&&typeof allocation==='object'&&Object.hasOwn(allocation,'listId')&&(allocation.listId===null||typeof allocation.listId==='string'&&clean(allocation.listId,180)===allocation.listId&&allocation.listId.length>0),'Lista de reparto no válida.');const listId=allocation.listId,listName=listId?clean(allocation.listName,70):'Otros';ok(listName,'Indica el nombre de la lista.');a.allocation={listId,listName};}write(uid,d);}
 const namesFrom=items=>Array.isArray(items)&&items.every(x=>typeof x?.name==='string'&&norm(x.name))?items.map(x=>clean(x.name)):null;
 const namesUnique=names=>[...new Map(names.map(n=>[norm(n),n])).values()];
 // Exact names take priority. A generic name may map to multiple receipt varieties, but ambiguous candidates stay unresolved.
 function namePairs(left,right,overrides={}){const pairs=[];for(const received of namesUnique(right)){const key=norm(received);if(Object.hasOwn(overrides,key)){const chosen=overrides[key];const found=left.find(n=>norm(n)===chosen);if(found)pairs.push({name:found,receipt:received,kind:'manual'});continue;}const exact=left.find(n=>norm(n)===key);if(exact){pairs.push({name:exact,receipt:received,kind:'exact'});continue;}const possible=left.filter(n=>equivalent(n,received));if(possible.length===1)pairs.push({name:possible[0],receipt:received,kind:'equivalent'});}return pairs;}
 const unmatched=(names,pairs,field)=>namesUnique(names).filter(n=>!pairs.some(p=>norm(p[field])===norm(n)));
 const difference=(left,right)=>unmatched(left,namePairs(namesUnique(left),namesUnique(right)),'name');
 function comparisonSnapshot(record){const checklist=namesFrom(record.items);if(checklist===null)return null;return {version:1,recordId:record.id,planned:namesFrom(record.planned?.items),checklist};}
 function compare(t){const s=t.comparisonSnapshot;if(!t.linkedId||!s||s.version!==1||s.recordId!==t.linkedId||!Array.isArray(s.checklist)||!s.checklist.every(n=>typeof n==='string')||!(s.planned===null||Array.isArray(s.planned)&&s.planned.every(n=>typeof n==='string')))return {available:false,planKnown:false};
  const checklist=namesUnique(s.checklist.filter(n=>norm(n))),receipt=namesUnique(t.source.items.map(p=>clean(p.producto)).filter(n=>norm(n))),plan=s.planned===null?null:namesUnique(s.planned.filter(n=>norm(n)));
  const pairs=namePairs(checklist,receipt,t.lineMatchesOverride||{}),plannedPairs=plan===null?null:namePairs(plan,receipt);
  return {available:true,planKnown:plan!==null,plan,checklist,receipt,pairs,notChecked:plan===null?null:difference(plan,checklist),plannedNotEvidenced:plan===null?null:unmatched(plan,plannedPairs,'name'),checkedNotEvidenced:unmatched(checklist,pairs,'name'),receiptNotPlanned:plan===null?null:unmatched(receipt,plannedPairs,'receipt'),receiptNotChecked:unmatched(receipt,pairs,'receipt')};}
 function categorySuggestion(t,d,i){const a=t.annotation[i],p=t.source.items[i];if(reviewState(t)!=='pending'||a.category!=='Otros'||a.categorySource==='manual')return null;const cat=own(d.defaults,norm(p.producto))||suggestCategory(p.producto);return cat&&cat!=='Otros'&&d.categories.includes(cat)?cat:null;}
 function setLineMatch(uid,id,index,value){const d=read(uid),t=d.tickets.find(x=>x.source.id===id),p=t?.source.items[index],comp=t&&compare(t);ok(p&&comp?.available,'Compra vinculada no disponible.');const key=norm(p.producto);t.lineMatchesOverride ||= {};if(value===':auto')delete t.lineMatchesOverride[key];else{ok(value===null||comp.checklist.some(n=>norm(n)===value),'Producto de la compra no disponible.');Object.defineProperty(t.lineMatchesOverride,key,{value,writable:true,enumerable:true,configurable:true});}write(uid,d);}
 function hydrateComparisons(uid,history){const d=read(uid);if(!Array.isArray(history))return 0;let added=0;for(const t of d.tickets){if(!t.linkedId||compare(t).available)continue;const records=history.filter(r=>r?.id===t.linkedId&&r.status==='confirmed'&&(r.listId||null)===(t.listId||null));if(records.length!==1)continue;const s=comparisonSnapshot(records[0]);if(!s)continue;t.comparisonSnapshot=s;added++;}if(added)write(uid,d);return added;}
 function addCategory(uid,name){const d=read(uid),n=clean(name,50);ok(n&&!d.categories.some(x=>norm(x)===norm(n)),'La categoría ya existe o está vacía.');d.categories.push(n);write(uid,d);}
 function capturePlan(uid,list){if(!uid||uid==='guest'||uid==='signed-out'||!list?.id)return;const d=read(uid),prior=d.planned[list.id];if(prior&&Date.now()-Date.parse(prior.createdAt)<12*3600000)return;d.planned[list.id]={createdAt:new Date().toISOString(),items:clone(list.items)};write(uid,d);}
 function getPlan(uid,id){if(!uid||uid==='guest'||uid==='signed-out')return null;const p=read(uid).planned[id];return p&&Date.now()-Date.parse(p.createdAt)<12*3600000?clone(p):null;}
 function clearPlan(uid,id){if(!uid||uid==='guest'||uid==='signed-out')return;const d=read(uid);delete d.planned[id];write(uid,d);}
 function candidates(t,history,all){const result=[],used=new Set(all.filter(x=>x!==t&&x.source.id!==t.source.id).map(x=>x.linkedId).filter(Boolean));
  const names=new Set(t.source.items.map(x=>norm(x.producto)));
  for(const r of history){if(r.status!=='confirmed'||used.has(r.id)||!r.createdAt||!/(?:Z|[+-]\d{2}:\d{2})$/.test(r.createdAt)||!Array.isArray(r.items)||(r.cadena&&norm(r.cadena)!==norm(t.source.cadena)))continue;let local;try{local=localTime(r.createdAt);}catch{continue;}const delta=Math.min(...[t.source.fechaLocal,t.source.pagoLocal].filter(Boolean).map(x=>Math.abs(Date.parse(x+'Z')-Date.parse(local+'Z'))/60000));if(delta>25)continue;
   const sourceNames=namesUnique(r.items.map(x=>clean(x.name)).filter(Boolean));const pairs=namePairs(sourceNames,[...names]);const overlap=new Set(pairs.map(p=>norm(p.name))).size;const ratio=overlap/Math.max(sourceNames.length,names.size,1);
   if(overlap>0)result.push({record:r,delta,overlap,ratio,strong:delta<=10&&overlap>=2&&ratio>=0.5});}
  return result.sort((a,b)=>b.overlap-a.overlap||a.delta-b.delta);}
 function link(uid,id,record){const d=read(uid),t=d.tickets.find(x=>x.source.id===id);ok(t&&record?.status==='confirmed'&&record.id&&!d.tickets.some(x=>x.source.id!==id&&x.linkedId===record.id),'La compra ya está vinculada o no está confirmada.');const snap=comparisonSnapshot(record);ok(snap,'La compra confirmada no tiene un checklist disponible.');
  if(t.linkedId===record.id&&compare(t).available)return; // Never replace a preserved snapshot with subsequent history changes.
  ok(!t.linkedId,'Desvincula primero la compra anterior.');t.linkedId=record.id;t.listId=record.listId||null;t.listName=record.listName||'Otros';t.comparisonSnapshot=snap;
  t.planKnown=snap.planned!==null;const planned=namePairs(t.planKnown?snap.planned:[],t.source.items.map(p=>p.producto));
  t.missing=t.planKnown?difference(snap.planned,snap.checklist):[]; // Legacy field: checklist difference only, not receipt evidence.
  t.annotation.forEach((a,i)=>{if(t.planKnown&&planned.some(p=>norm(p.receipt)===norm(t.source.items[i].producto))&&a.reason==='Sin clasificar'){a.reason='Previsto';a.autoReason=true;}});write(uid,d);
 }
 function autoLink(uid,history){const d=read(uid),proposals=d.tickets.filter(t=>!t.linkedId&&!t.listId&&!t.autoLinkDisabled).map(t=>({t,choices:candidates(t,history,d.tickets)}));let added=0;
  for(const p of proposals){if(p.choices.length!==1||!p.choices[0].strong)continue;const r=p.choices[0].record;if(proposals.some(q=>q!==p&&q.choices.some(c=>c.record.id===r.id)))continue;link(uid,p.t.source.id,r);added++;}return added;}
 function unlink(uid,id){const d=read(uid),t=d.tickets.find(x=>x.source.id===id);ok(t,'Ticket no disponible.');t.linkedId=null;t.autoLinkDisabled=true;t.planKnown=false;t.missing=[];delete t.comparisonSnapshot;delete t.lineMatchesOverride;t.annotation.forEach(a=>{if(a.autoReason){a.reason='Sin clasificar';delete a.autoReason;}});write(uid,d);}
 // Receipt totals and global discounts are never allocated to separate list views.
 function summary(tickets,listKey=''){const m={total:0,included:0,excluded:0,adjustments:0,count:tickets.length,categories:dict(),reasons:dict(),payers:dict(),markets:dict(),countSelected:0,lineSubtotal:0,allocations:dict(),comparisonCount:0,planCount:0,notChecked:0,plannedNotEvidenced:0,checkedNotEvidenced:0};
  for(const t of tickets){m.total+=t.source.totalCent;m.adjustments+=t.source.descuentos.reduce((a,d)=>a+d.cent,0);m.payers[t.payer]=(m.payers[t.payer]||0)+t.source.totalCent;m.markets[t.source.cadena]=(m.markets[t.source.cadena]||0)+t.source.totalCent;const comp=compare(t);if(comp.available){m.comparisonCount++;m.checkedNotEvidenced+=comp.checkedNotEvidenced.length;if(comp.planKnown){m.planCount++;m.notChecked+=comp.notChecked.length;m.plannedNotEvidenced+=comp.plannedNotEvidenced.length;}}if(hasAllocation(t,listKey))m.countSelected++;
   t.source.items.forEach((p,i)=>{const a=t.annotation[i],allocation=effectiveAllocation(t,i),bucket=m.allocations[allocation.key]||(m.allocations[allocation.key]={...allocation,subtotal:0,included:0,excluded:0});bucket.subtotal+=p.totalCent;if(a.included)bucket.included+=p.totalCent;else bucket.excluded+=p.totalCent;
    if(listKey&&allocation.key!==listKey)return;m.lineSubtotal+=p.totalCent;if(!a.included){m.excluded+=p.totalCent;return;}m.included+=p.totalCent;m.categories[a.category]=(m.categories[a.category]||0)+p.totalCent;m.reasons[a.reason]=(m.reasons[a.reason]||0)+p.totalCent;});}return m;}
 function setAttachment(uid,id,attachment){const d=read(uid),t=d.tickets.find(x=>x.source.id===id);ok(t,'Ticket no disponible');t.attachment={name:clean(attachment.name,180),type:clean(attachment.type,100)};write(uid,d);}
 function history(tickets,listKey=''){return tickets.flatMap(t=>{
  const result=[],items=t.source.items;
  const visible=i=>lineMatches(t,i,listKey)&&items[i].cantidad!==null;
  const common={date:t.source.fechaLocal.slice(0,10),market:t.source.cadena};
  for(let i=0;i<items.length;i++){
   const p=items[i],q=items[i+1];if(!visible(i))continue;
   if(q&&visible(i+1)&&!p.ofertaSegundaUnidad&&q.ofertaSegundaUnidad===true&&p.unidad==='ud'&&q.unidad==='ud'&&p.cantidad===1&&q.cantidad===1&&norm(p.producto)===norm(q.producto)&&q.totalCent<p.totalCent&&t.annotation[i].included&&t.annotation[i+1].included){
    const total=p.totalCent+q.totalCent;result.push({...p,...common,cantidad:2,totalCent:total,unitCent:Math.round(total/2),excluded:false,promocion:true,preciosPromocionCent:[p.totalCent,q.totalCent]});i++;continue;
   }
   result.push({...p,...common,unitCent:p.unidad==='g'?Math.round(p.totalCent*1000/p.cantidad):Math.round(p.totalCent/p.cantidad),excluded:!t.annotation[i].included});
  }return result;
 }).sort((a,b)=>b.date.localeCompare(a.date));}
 root.MarketStats={DEFAULT,REASONS,read,amount,localTime,validSource,importJSON,addManual,possibleDuplicate,setAttachment,fileId,existingFile,prepareManual,reviewState,validateTicket,patch,editLine,allocationKey,effectiveAllocation,lineMatches,hasAllocation,allocatedTotal,allocateLine,compare,categorySuggestion,setLineMatch,hydrateComparisons,addCategory,capturePlan,getPlan,clearPlan,candidates,link,autoLink,unlink,summary,history,norm};
 if(typeof module!=='undefined')module.exports=root.MarketStats;
})(globalThis);
