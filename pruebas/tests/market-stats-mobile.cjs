/* Start a static server in pruebas at 127.0.0.1:8779, then run with Playwright available. Test uses disposable accounts and intercepts Firebase boot. */
const fs=require('node:fs'),assert=require('node:assert/strict');
const sparticuz=process.env.MARKET_STATS_NPM_CHROMIUM==='1'?require('@sparticuz/chromium'):null; const path=require('node:path');process.chdir(path.join(__dirname,'..'));
const {chromium,devices}=require('playwright');
(async()=>{
 const b=await chromium.launch(sparticuz?{executablePath:await sparticuz.executablePath(),headless:true,args:sparticuz.args}:{headless:true,...(process.env.MARKET_STATS_CHROMIUM?{executablePath:process.env.MARKET_STATS_CHROMIUM}:{})});
 const ctx=await b.newContext({...devices['iPhone 13'],serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];
 p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message));
 let html=fs.readFileSync('index.html','utf8');const st=html.indexOf("(async()=>{try{const fb="),en=html.indexOf('\nconst currentAccount=',st);assert(st>=0&&en>st);html=html.slice(0,st)+html.slice(en);html=html.replace('</body>','<script>user={uid:"local-test-A",displayName:"Prueba A"};guest=false;pendingInvite=null;lists=[{id:"L",name:"Casa",items:[{id:"x",name:"Pan",done:false}]}];privateListsReady=true;sharedListsReady=true;enter("Prueba aislada");</script></body>');
 await p.route('http://127.0.0.1:8779/index.html',r=>r.fulfill({contentType:'text/html',body:html}));await p.goto('http://127.0.0.1:8779/index.html');await p.getByRole('button',{name:'Abrir Market Stats'}).click();await p.locator('#market-stats-screen').waitFor();
 assert.match(await p.locator('#app-title').innerText(),/Market Stats/);
 await p.locator('[data-stats-tab=add]').click();
 await p.locator('#market-stats-screen').getByLabel('Producto',{exact:true}).fill('Pan');await p.locator('#market-stats-screen').getByLabel('Importe de la línea (€)').fill('2,50');await p.locator('#market-stats-screen').getByLabel('Total que figura en el ticket (€)').fill('2,50');await p.locator('#market-stats-screen').getByLabel('Lista',{exact:true}).selectOption('L');await p.getByRole('button',{name:'Guardar ticket'}).click();await p.getByRole('heading',{name:'Productos del ticket'}).waitFor();
 assert(await p.locator('#market-stats-screen').getByText('Pan',{exact:true}).isVisible());
 await p.locator('#market-stats-screen').getByLabel('Categoría',{exact:true}).selectOption('Alimentación');await p.getByRole('button',{name:'Guardar categoría'}).click();
 await p.locator('#market-stats-screen').getByLabel('Incluir en estadísticas').uncheck();
 await p.locator('[data-stats-tab=summary]').click();assert.match(await p.locator('#market-stats-screen').innerText(),/excluidos: 2,50/);
 await p.locator('[data-stats-tab=add]').click();const raw={version:1,tickets:[{version:1,id:'a'.repeat(64),cadena:'lidl',tienda:'Prueba',fechaLocal:'2026-12-20T12:00',pagoLocal:null,zona:'Europe/Madrid',moneda:'EUR',totalCent:200,items:[{producto:'Leche',cantidad:2,unidad:'ud',totalCent:200,precioReferenciaCent:null}],descuentos:[],pendienteRepartirCent:0}]};
 await p.locator('#market-stats-screen').getByLabel('Importar tickets de supermercado (JSON)').setInputFiles({name:'ticket.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});await p.getByText('1 tickets importados · 0 repetidos omitidos.').waitFor();
 await p.locator('[data-stats-tab=summary]').click();assert.match(await p.locator('#market-stats-screen').innerText(),/4,50/);
 const geom=await p.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert(geom.scroll<=geom.w+1,JSON.stringify(geom));
 if(process.env.MARKET_STATS_SCREENSHOT)await p.screenshot({path:process.env.MARKET_STATS_SCREENSHOT,fullPage:false});
 await p.getByRole('button',{name:'Volver a Market Sinc'}).click();assert(await p.locator('#home').getByText('Casa',{exact:true}).isVisible());
 await p.evaluate(()=>{leave();user={uid:'local-test-B',displayName:'Prueba B'};guest=false;enter('Prueba B');});await p.getByRole('button',{name:'Abrir Market Stats'}).click();assert.match(await p.locator('#market-stats-screen').innerText(),/0 tickets/);assert(!await p.locator('#market-stats-screen').getByText('Pan',{exact:true}).isVisible());assert.deepEqual(errors,[]);
 console.log('Mobile UI passed: switch, manual, category, exclusion, JSON, totals, no horizontal overflow, Sinc preserved, account switch isolated, no JS errors.',geom);
 await b.close();
})().catch(e=>{console.error(e);process.exit(1);});
