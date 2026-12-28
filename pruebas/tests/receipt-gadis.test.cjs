const test=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../receipt-reader/receipt-draft.mjs');
const fixture=[
'GADIS TIENDA DE PRUEBA',
'TIENDA: 123 CAJ:2 N.FRA:X0000',
'20/01/2027 10:11 CJR:FICTICIO',
'-----------------------',
'PAN DE PRUEBA 1.20',
'CAFE DE PRUEBA 8.00',
'CAFE DE PRUEBA [0] 4,00',
'FRUTA DE PRUEBA 2.50',
'DTO. PROMO -0.30',
'- CLIENTE GADIS + : 0000 -',
'TOTAL......: 15.40',
'TARJETAS...: 15.40',
'BASE IVA CUOTA TOTAL',
'10.00 21.00 2.10 12.10',
'VISA 15.40'
].join('\n');
test('Gadis papel: delimita productos y conserva ofertas positivas y descuentos',async()=>{
 const {parseDraft}=await load(),r=parseDraft(fixture);
 assert.equal(r.cadena,'Gadis');assert.equal(r.fechaLocal,'2027-01-20T10:11');assert.equal(r.totalCent,1540);assert.equal(r.calculatedCent,1540);assert(r.balanced);
 assert.equal(r.items.length,4);assert.deepEqual(r.items.map(x=>x.totalCent),[120,800,400,250]);assert.equal(r.items[2].producto,'CAFE DE PRUEBA');assert.deepEqual(r.items.map(x=>x.cantidad),[null,1,1,null]);assert.equal(r.items[2].ofertaSegundaUnidad,true);assert(r.items.filter(x=>x.cantidad===null).every(x=>x.cantidadNoImpresa===true));assert.deepEqual(r.descuentos.map(x=>x.cent),[-30]);assert.deepEqual(r.unparsed,[]);assert.deepEqual(r.errors,[]);assert(r.requiresReview);
});
test('Importe OCR mal reconocido: no inventa decimales ni fuerza cuadratura',async()=>{
 const {parseDraft}=await load(),r=parseDraft(fixture.replace('1.20','0120'));assert.equal(r.items.length,3);assert.equal(r.differenceCent,120);assert.equal(r.unparsed.length,1);assert(!r.balanced);assert(r.errors.length);
});
test('No confunde totales múltiples o ausencia de cabecera fiscal',async()=>{
 const {parseDraft}=await load();assert.equal(parseDraft(fixture.replace('TARJETAS...:','TOTAL...:')).items.length,0);assert.equal(parseDraft(fixture.replace('TIENDA:','NIF:')).items.length,0);
});
test('Un descuento no identificado no se resta automáticamente',async()=>{
 const {parseDraft}=await load(),r=parseDraft(fixture.replace('DTO. PROMO','AJUSTE'));assert.equal(r.descuentos.length,0);assert.equal(r.unparsed.length,1);assert(!r.balanced);
});
test('Formato genérico con cantidades explícitas se mantiene',async()=>{
 const {parseDraft}=await load(),r=parseDraft('CARREFOUR\n20/01/2027 10:11\nPRODUCTOS\nLECHE 2 ud x 1,20 2,40\nPAN 1 ud 1,10\nTOTAL 3,50');assert(r.balanced);assert.deepEqual(r.items.map(p=>p.cantidad),[2,1]);assert.deepEqual(r.errors,[]);
 const r2=parseDraft('GADIS\n20/01/2027 10:11\nPRODUCTOS\nLECHE 2 ud x 1,20 2,40\nTOTAL 2,40');assert(r2.balanced);assert.equal(r2.items[0].cantidad,2);
});
test('Solo la ausencia explícita de cantidad es admitida',async()=>{
 const {parseDraft,checkDraft}=await load(),r=parseDraft(fixture);delete r.items[0].cantidadNoImpresa;assert(checkDraft(r).errors.length);r.items[0].cantidad=2;assert.deepEqual(checkDraft(r).errors,[]);
});

test('No presupone parejas por mero nombre, marca o precio: deben ser consecutivas y coincidir',async()=>{
 const {parseDraft}=await load();const a=parseDraft(fixture.replace('[0]',''));assert(a.items.every(x=>x.cantidad===null));const b=parseDraft(fixture.replace('CAFE DE PRUEBA [0]','CAFE DISTINTO [O]'));assert(b.items.every(x=>x.cantidad===null));const c=parseDraft(fixture.replace('CAFE DE PRUEBA [0] 4,00','CAFE DE PRUEBA [0] 8,00'));assert(c.items.every(x=>x.cantidad===null));const d=parseDraft(fixture.replace('CAFE DE PRUEBA [0]','CAFE DE,PRUEBA [O]'));assert.equal(d.items[2].ofertaSegundaUnidad,true);
});
