'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../market-stats-receipt-text.js')();
const dia={texto:[
'Compra en Centro','24/8/2026 14:01 Nº de Tienda 001','ID: ES-001-PRUEBA-11','Total sin promociones','4,26 €','Total a pagar','4,26 €',
'Productos vendidos por Dia','DESCRIPCIÓN','CANTIDAD','PRECIO KG','TOTAL','PAN','1 ud','0,69 €','0,69 €','A',
'YOGUR','2 ud','0,29 €','0,58 €','A','CAFÉ','1 ud','2,99 €','2,99 €','B','Total venta Dia','4,26 €','FECHA: 24/08/2026 HORA: 14:03'].join('\n')};
const lid={texto:['LIDL SUPERMERCADOS','32001Ourense','EUR','PAN       0,99x  3    2,97 B','FRUTA   1,49 A',' 0,304 kg x 4,89   EUR/kg','Desc.   -0,26','PROMO LIDL PLUS -0,28','-----------','TOTAL    3,92','27/08/2026    20:43:27','0864  456789/03     27.08.26  20:42'].join('\n')};
const c={texto:'Carrefour Prueba | 28/11/2026\n3 ART. TOTAL A PAGAR :   7,98\nDESCUENTOS: 3,99\n28/11/2026  15:10:05\n28/11/26 15:10:12 0219 019 0042 0001',filas:[['YOGUR A','2 Ud.','7,98 €'],['YOGUR B','1 Ud.','0,00 €']]};
test('DIA · lectura por unidades y dos horas',()=>{let t=core.dia(dia);assert.equal(t.fechaLocal,'2026-08-24T14:01');assert.equal(t.pagoLocal,'2026-08-24T14:03');assert.equal(t.items[1].cantidad,2);assert.equal(t.items[1].totalCent,58)});
test('DIA · descuento global solo si se verifica el importe bruto',()=>{let t=core.dia({texto:dia.texto.replace('pagar\n4,26','pagar\n4,06')});assert.equal(t.pendienteRepartirCent,20)});
test('Lidl · peso, varias unidades y descuentos separados',()=>{let t=core.lidl(lid);assert.deepEqual(t.items.map(x=>x.cantidad),[3,304]);assert.equal(t.items[1].precioReferenciaCent,489);assert.equal(t.pendienteRepartirCent,54);assert.equal(t.totalCent,392)});
test('Lidl · descarta una línea ilegible y un peso incoherente',()=>{for(const t of ['0,004 kg','sin peso'])assert.throws(()=>core.lidl({texto:lid.texto.replace('0,304 kg',t)}))});
test('Carrefour · 3×2 neto sin descontarlo dos veces',()=>{const t=core.carrefour(c);assert.equal(t.totalCent,798);assert.equal(t.descuentos.length,0);assert.equal(t.descuentoYaAplicadoCent,399);assert.equal(t.items[1].totalCent,0)});
test('Carrefour · detiene importación incompleta incluso si falta una unidad a cero',()=>{assert.throws(()=>core.carrefour({...c,filas:c.filas.slice(0,1)}))});
test('Comprobación de importes en céntimos',()=>{for(const [k,v] of [['1.222,45 €',122245],['0,01',1],['-0,23',-23]])assert.equal(core.cent(k),v);assert.throws(()=>core.cent('0,1'));assert.throws(()=>core.lidl({...lid,esperado:394}));assert.throws(()=>core.lidl({texto:lid.texto.replace('3,92','3,93')}))});
