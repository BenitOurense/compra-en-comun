/* Run with jsdom available; no Firebase/network or real account data. */
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const at=f=>path.join(__dirname,'..',f);
let html=fs.readFileSync(at('index.html'),'utf8');
const start=html.indexOf("(async()=>{try{const fb="),end=html.indexOf('\nconst currentAccount=',start);
assert(start>=0&&end>start,'Firebase boot boundary changed');
html=html.slice(0,start)+html.slice(end);
html=html.replace(/<script src="\.\/([^"?]+)\?v=0\.45\.7"><\/script>/g,(_,name)=>'<script>'+fs.readFileSync(at(name),'utf8').replace(/<\/script>/g,'<\\/script>')+'</script>');
html=html.replace('</body>','<script>LocalCatalog.start=()=>{};user={uid:"local-test-A",displayName:"Prueba A"};guest=false;pendingInvite=null;lists=[{id:"L",name:"Casa",items:[{id:"x",name:"Pan",done:false}]}];privateListsReady=true;sharedListsReady=true;enter("Prueba aislada");</script></body>');
const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
const dom=new JSDOM(html,{url:'https://test.invalid/pruebas/',runScripts:'dangerously',virtualConsole:vc,beforeParse(w){w.scrollTo=()=>{};w.fetch=async()=>({ok:false,json:async()=>({})});w.alert=()=>{};w.confirm=()=>true;w.HTMLElement.prototype.scrollIntoView=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};}});
const w=dom.window,d=w.document,qs=s=>d.querySelector(s),click=s=>{assert(qs(s),'Missing '+s);qs(s).click();},nav=t=>click('[data-stats-tab="'+t+'"]'),field=name=>{const el=[...d.querySelectorAll('#market-stats-screen label')].find(l=>l.firstChild?.textContent===name);assert(el,'Missing label '+name);return el.querySelector('input,select,textarea');},fill=(name,v)=>field(name).value=v,text=()=>qs('#market-stats-screen').textContent;
(async()=>{
 click('#market-stats-switch');assert.equal(d.body.dataset.screen,'stats');assert.match(qs('#app-title').textContent,/Market Stats/);
 nav('add');assert.match(text(),/Descargar de las aplicaciones/);assert.doesNotMatch(text(),/Importar tickets de supermercado \(JSON\)/);const choose=title=>[...qs('#market-stats-screen').querySelectorAll('button')].find(b=>b.querySelector('strong')?.textContent===title).click();choose('Descargar de las aplicaciones');assert.match(text(),/Gadis Plus/);assert([...qs('#market-stats-screen').querySelectorAll('button')].find(b=>b.querySelector('strong')?.textContent==='Gadis Plus').disabled);choose('Carrefour');assert(qs('#market-stats-screen button:disabled'));[...qs('#market-stats-screen').querySelectorAll('button')].find(b=>b.textContent==='← Supermercados').click();[...qs('#market-stats-screen').querySelectorAll('button')].find(b=>b.textContent==='← Añadir ticket').click();choose('Más opciones');choose('Introducir a mano');fill('Producto','Pan');fill('Importe de la línea (€)','2,50');fill('Total que figura en el ticket (€)','2,50');fill('Lista','L');[...qs('#market-stats-screen').querySelectorAll('button')].find(b=>b.textContent==='Guardar ticket').click();await Promise.resolve();
 assert.match(text(),/Productos del ticket/);assert.match(text(),/Pan/);
 qs('.stats-full-detail > summary').click();qs('.stats-compact-line summary').click();fill('Categoría','Alimentación');[...qs('#market-stats-screen').querySelectorAll('button')].find(b=>b.textContent==='Guardar categoría').click();
 field('Incluir en estadísticas').checked=false;field('Incluir en estadísticas').dispatchEvent(new w.Event('change'));nav('summary');assert.match(text(),/excluidos: 2,50/);
 nav('add');choose('Más opciones');const raw={version:1,tickets:[{version:1,id:'a'.repeat(64),cadena:'lidl',tienda:'Prueba',fechaLocal:'2026-12-20T12:00',pagoLocal:null,zona:'Europe/Madrid',moneda:'EUR',totalCent:200,items:[{producto:'Leche',cantidad:2,unidad:'ud',totalCent:200,precioReferenciaCent:null}],descuentos:[],pendienteRepartirCent:0}]};
 const json=field('Importar tickets de supermercado (JSON)');Object.defineProperty(json,'files',{value:[{size:1024,text:async()=>JSON.stringify(raw)}]});await json.onchange();
 assert.match(text(),/1 tickets importados/);assert.equal(qs('[data-stats-tab=tickets]').getAttribute('aria-current'),'page');nav('summary');assert.match(text(),/4,50/);
 click('#market-stats-switch');assert.equal(d.body.dataset.screen,'lists');assert.match(qs('#home').textContent,/Casa/);
 w.eval('leave();user={uid:"local-test-B",displayName:"Prueba B"};guest=false;enter("Prueba B");');click('#market-stats-switch');assert.match(text(),/0 tickets/);assert.doesNotMatch(text(),/Pan/);assert.deepEqual(errors,[]);
 console.log('DOM UI integration passed: switch, manual purchase, category, excluded total, JSON import, navigation, original list, second-account isolation.');
 dom.window.close();
})().catch(err=>{console.error(err,errors);dom.window.close();process.exitCode=1;});
