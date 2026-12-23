'use strict';
// Mismo lector en el piloto de la Raspberry y en la prueba de las páginas visibles.
// No utiliza cookies, llamadas privadas ni datos del medio de pago.
function lectorMarketStats() {
  const clean = s => String(s ?? '').replace(/[\u00A0\u202F]/g,' ').replace(/\r/g,'').trim();
  const lines = s => clean(s).split('\n').map(clean).filter(Boolean);
  function exigir(b,m) {if(!b)throw Error(m)}
  const importe=/^(-?)(\d+(?:\.\d{3})*),(\d{2})\s*(?:€|EUR)?$/i;
  function cent(s) {
    const m=clean(s).match(importe);
    exigir(m,'Importe no reconocido');
    const n=Number(m[2].replace(/\./g,''))*100+Number(m[3]);
    exigir(Number.isSafeInteger(n)&&n<100000000,'Importe fuera de rango');
    return m[1]?-n:n;
  }
  function fecha(ds,ts){
    const [day,month,y]=ds.split(/[./]/).map(Number);
    const year=y<100?2000+y:y;
    const d=new Date(Date.UTC(year,month-1,day));
    exigir(year>=2000&&year<2100&&d.getUTCMonth()===month-1&&d.getUTCDate()===day&&/^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(ts),'Fecha u hora inválida');
    return d.toISOString().slice(0,10)+'T'+ts.split(':').slice(0,2).map(x=>x.padStart(2,'0')).join(':');
  }
  function cantidad(s) {
    let a=clean(s).match(/^([\d]+(?:[.,]\d{1,3})?)\s*(kg|g|ud(?:s|s\.)?\.?|unidades?|u\.?)$/i);
    exigir(a,'Cantidad sin unidad reconocible');
    let n=Number(a[1].replace(',','.')),u=a[2].toLowerCase();
    if(u==='kg')n=Math.round(n*1000);
    exigir(Number.isSafeInteger(n)&&n>0,'Cantidad no válida');
    return {cantidad:n,unidad:/^(kg|g)$/.test(u)?'g':'ud'};
  }
  const producto=(nombre,q,total,p=null)=>{
    exigir(clean(nombre)&&clean(nombre).length<180&&!/^(?:\+|=|@|tarjeta\b|visa\b|mastercard\b|autorización|n[º°]\s*(?:socio|cliente))/i.test(clean(nombre)),'Descripción no válida');
    exigir(total>=0,'Devolución o abono pendiente de revisión');
    const ref=p===null?null:p;
    return {producto:clean(nombre),...q,totalCent:total,precioReferenciaCent:ref};
  };
  function cerrar(cadena,tienda,local,abono,total,items,descuentos,clave,extra={}){
    exigir(items.length>0&&items.length<1500&&total>0&&clave,'Faltan datos de la venta');
    const articulos=items.reduce((s,p)=>s+p.totalCent,0);
    const ajustes=descuentos.reduce((s,d)=>s+d.cent,0);
    exigir(articulos+ajustes===total,'El desglose no cuadra con el total. Revisar antes de importar');
    return {version:1,cadena,tienda:clean(tienda),fechaLocal:local,pagoLocal:abono||null,zona:'Europe/Madrid',moneda:'EUR',totalCent:total,items,descuentos,pendienteRepartirCent:-ajustes||0,...extra,
      // Este campo efímero se convierte en huella antes de escribir en disco.
      claveTemporal:[cadena,local.slice(0,10),clave].join('|')};
  }
  function lidl({texto,esperado}) {
    const a=lines(texto), start=a.findIndex(x=>x==='EUR'), end=a.findIndex(x=>/^TOTAL\s+[\d.]+,\d{2}$/.test(x));
    exigir(start>0&&end>start,'No se reconoce la cabecera de Lidl');
    const cifra=cent(a[end].replace(/^TOTAL\s+/,''));
    if(esperado!==undefined)exigir(esperado===cifra,'El importe de la lista de Lidl no coincide');
    const id=a.slice(end).join('\n').match(/^(\d+\s+\d+\/\d+)\s+(\d{2}\.\d{2}\.\d{2,4})\s+(\d\d:\d\d)/m);
    exigir(id,'Falta la identificación de caja de Lidl');
    const pago=a.slice(end).join('\n').match(/(\d\d\/\d\d\/\d{4})\s+(\d\d:\d\d(?::\d\d)?)/);
    const tienda=a.slice(0,start).find(x=>/^\d{5}\s*\D/.test(x))||'Tienda '+id[1].split(' ')[0];
    const items=[],ds=[];
    for(const row of a.slice(start+1,end)){
      if(/^[-=]{3,}$/.test(row))continue;
      let m=row.match(/^(\d+[,.]\d{1,3})\s*kg\s*x\s*(\d+,\d\d)\s*EUR\/kg$/i);
      if(m) {
        const p=items.at(-1);
        exigir(p&&p.unidad==='ud'&&p.cantidad===1&&p.precioReferenciaCent===null,'Peso sin artículo');
        Object.assign(p,cantidad(m[1]+' kg'),{precioReferenciaCent:cent(m[2])});
        exigir(Math.abs(Math.round(p.cantidad*p.precioReferenciaCent/1000)-p.totalCent)<=1,'Peso y precio no cuadran');
        continue;
      }
      m=row.match(/^(.+?)\s+(-?[\d.]+,\d{2})(?:\s+([A-Z]))?$/);
      exigir(m,'Línea de Lidl no reconocida');
      const n=cent(m[2]);
      if(n<0){
        exigir(/^(Desc\.?|Descuento|PROMO|CUP[OÓ]N|DTO\.?|AHORRO|OFERTA)/i.test(m[1]),'Abono desconocido en Lidl');
        ds.push({concepto:m[1],cent:n});continue;
      }
      const multi=m[1].match(/^(.+?)\s+(\d+,\d\d)\s*[xX]\s*(\d+)$/);
      if(multi)exigir(cent(multi[2])*Number(multi[3])===n,'Multiplicación no válida en Lidl');
      items.push(producto(multi?multi[1]:m[1],cantidad((multi?multi[3]:1)+' ud'),n,multi?cent(multi[2]):null));
    }
    return cerrar('lidl',tienda,fecha(id[2],id[3]),pago&&fecha(pago[1],pago[2]),cifra,items,ds,id[1].replace(/\s+/g,' '));
  }
  function dia({texto,esperado}) {
    const s=clean(texto),a=lines(s);
    const f=s.match(/(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d\d)\s+N[º°]\s*de Tienda\s*(\d+)/i);
    const id=s.match(/^ID:\s*([\w/-]+)/mi),pago=s.match(/FECHA:\s*([\d/]+)\s+HORA:\s*([\d:]+)/i);
    const t=s.match(/Total a pagar\s+([\d.]+,\d\d)\s*€/i);
    exigir(f&&id&&t,'Falta fecha, ID o total de DIA');
    const total=cent(t[1]);
    if(esperado!==undefined)exigir(esperado===total,'El importe de la lista de DIA no coincide');
    let start=a.findIndex(x=>/^Productos vendidos por Dia$/i.test(x)),end=a.findIndex(x=>/^Total venta Dia$/i.test(x));
    exigir(start>=0&&end>start,'Sección de artículos de DIA desconocida');
    start=a.findIndex((x,i)=>i>start&&x==='TOTAL');
    exigir(start>=0&&start<end,'Falta encabezado de DIA');
    const items=[],ds=[];
    for(let i=start+1;i<end;){
      const name=a[i++];
      if(/^(?:Dto\.?|Descuento|Promo|Cup[oó]n)/i.test(name)&&/^-\d/.test(a[i]||'')){
        ds.push({concepto:name,cent:cent(a[i++])});
        continue;
      }
      exigir(i+2<end,'Falta parte de una línea de DIA');
      const q=cantidad(a[i++]),pr=cent(a[i++]),sub=cent(a[i++]);
      items.push(producto(name,q,sub,pr));
      if(/^[A-Z]$/.test(a[i]))i++;
    }
    const bruto=s.match(/Total sin promociones\s+([\d.]+,\d\d)\s*€/i);
    const suma=items.reduce((s,v)=>s+v.totalCent,0);
    if(!ds.length&&bruto&&cent(bruto[1])===suma&&total<suma)ds.push({concepto:'Promociones del ticket',cent:total-suma});
    return cerrar('dia',(a.find(x=>/^Compra en /.test(x))||'').replace(/^Compra en /,'')||'Tienda '+f[3],fecha(f[1],f[2]),pago&&fecha(pago[1],pago[2]),total,items,ds,id[1]);
  }
  function carrefour({texto,filas,esperado}) {
    const s=clean(texto), a=lines(s);
    const f=s.match(/^\s*(\d{2}\/\d{2}\/\d{2})\s+(\d{2}:\d{2}:\d{2})\s+(\d+(?:\s+\d+){2,4})\s*$/m);
    const pago=s.match(/(\d{2}\/\d{2}\/\d{4})\s+(\d{2}:\d{2}:\d{2})/);
    const t=s.match(/(\d+)\s+ART\.\s*TOTAL A PAGAR\s*:\s*([\d.]+,\d\d)/i);
    exigir(t&&f&&Array.isArray(filas),'Faltan líneas, hora de caja o total de Carrefour');
    const total=cent(t[2]);
    if(esperado!==undefined)exigir(esperado===total,'El resumen de Carrefour no coincide');
    const items=filas.map(row=>producto(row[0],cantidad(row[1]),cent(row[2])));
    const num=items.reduce((a,x)=>a+(x.unidad==='ud'?x.cantidad:1),0);
    exigir(num===Number(t[1]),'Faltan artículos de Carrefour');
    const promo=s.match(/^\s*DESCUENTOS:\s*([\d.]+,\d\d)/mi);
    const tienda=a.find(x=>/\|\s*\d\d\/\d\d\/\d{4}/.test(x))?.split('|')[0];
    exigir(tienda,'Falta la tienda de Carrefour');
    // La tabla ya está neta. El ahorro del recibo es informativo.
    return cerrar('carrefour',tienda,fecha(f[1],f[2]),pago&&fecha(pago[1],pago[2]),total,items,[],f[3].replace(/\s+/g,' '),{descuentoYaAplicadoCent:promo?cent(promo[1]):0});
  }
  return {carrefour,dia,lidl,cent,fecha,exigir};
}
// Reutiliza el lector estricto del piloto; el texto pegado nunca se envía a servidores.
if(typeof module!=='undefined')module.exports=lectorMarketStats;
else globalThis.MarketStatsReceiptText=lectorMarketStats;
