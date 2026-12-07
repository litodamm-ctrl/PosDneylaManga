import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyCommand,expectedCash,shiftSalesTotals,openShift,type State} from '../lib/pos';
import {readProducts,csvText} from '../lib/csv';
const time='2026-11-03T15:00:00.000Z';
const run=(s:State,c:any,id=crypto.randomUUID())=>applyCommand(s,c,id,time);
const opened=()=>run(initialState(),{type:'open',operator:'Prueba',base:100000}).state;
const sale={type:'sale',items:[{productId:'demo-1',qty:2}],payments:{cash:10000,card:5000,transfer:7000},discount:2000,received:20000,customer:'Prueba'};
test('Venta combinada: total, cambio, inventario, efectivo y registro',()=>{const s=run(opened(),sale).state;assert.equal(s.sales[0].total,22000);assert.equal(s.sales[0].change,10000);assert.equal(s.products[0].stock,14);assert.equal(expectedCash(s,openShift(s)!),110000);assert.equal(s.audit[0].action,'Venta registrada');});
test('Reintentar la misma venta no duplica inventario ni dinero',()=>{const requestId=crypto.randomUUID(),first=run(opened(),sale,requestId);const next=run(first.state,sale,requestId);assert.deepEqual(next,first);assert.equal(next.state.sales.length,1);});
test('No vende con caja cerrada ni pagos incompletos',()=>{assert.throws(()=>run(initialState(),sale),/Abre la caja/);assert.throws(()=>run(opened(),{...sale,payments:{cash:0,card:0,transfer:0}}),/suma/);});
test('Precios del cliente no pueden modificar el total del servidor',()=>{assert.throws(()=>run(opened(),{...sale,items:[{productId:'demo-1',qty:2,price:1}],payments:{cash:2,card:0,transfer:0}}),/suma/);});
test('Fallo no altera el objeto original',()=>{const s=opened(),before=structuredClone(s);assert.throws(()=>run(s,{...sale,items:[{productId:'demo-1',qty:1},{productId:'missing',qty:99}],payments:{cash:1198000,card:0,transfer:0},received:1198000}),/no disponible/);assert.deepEqual(s,before);});
test('Movimientos y cierre calculan diferencia correctamente',()=>{let s=run(opened(),sale).state;s=run(s,{type:'movement',direction:'salida',amount:15000,reason:'Empaques'}).state;assert.equal(expectedCash(s,openShift(s)!),95000);s=run(s,{type:'close',counted:94000}).state;assert.equal(s.shifts[0].difference,-1000);assert.equal(s.shifts[0].expected,95000);assert.equal(openShift(s),undefined);assert.throws(()=>run(s,sale),/Abre/);});
test('Anulación reintegra unidades y efectivo una sola vez',()=>{let s=run(opened(),sale).state;const saleId=s.sales[0].id;s=run(s,{type:'void',saleId,reason:'Devolución completa'}).state;assert.equal(s.products[0].stock,16);assert.equal(expectedCash(s,openShift(s)!),100000);assert.ok(s.sales[0].voided);assert.throws(()=>run(s,{type:'void',saleId,reason:'Otra'}),/no disponible/);});
test('Anulación de turno cerrado está bloqueada',()=>{let s=run(opened(),sale).state;const saleId=s.sales[0].id;s=run(s,{type:'close',counted:110000}).state;s=run(s,{type:'open',operator:'Turno 2',base:10000}).state;assert.throws(()=>run(s,{type:'void',saleId,reason:'Reintegro'}),/actualmente abierta/);});
test('Pedidos conservan precios y cobran sin duplicarse',()=>{let s=opened();s=run(s,{type:'order',items:[{productId:'demo-1',qty:2}],discount:0,customer:'Cliente',due:'2026-11-04T20:00:00-05:00'}).state;const orderId=s.orders[0].id;assert.equal(s.products[0].stock,16);s=run(s,{type:'product',product:{...s.products[0],price:19000},reason:'Precio nuevo'}).state;s=run(s,{type:'sale',orderId,payments:{cash:24000,card:0,transfer:0},received:30000}).state;assert.equal(s.sales[0].total,24000);assert.equal(s.orders[0].status,'Entregado');assert.equal(s.products[0].stock,14);assert.throws(()=>run(s,{...sale,orderId}),/no está pendiente/);});
test('Valida montos, productos repetidos, descuento y retiro de efectivo',()=>{assert.throws(()=>run(opened(),{type:'movement',direction:'salida',amount:100001,reason:'Retiro'}),/supera/);assert.throws(()=>run(opened(),{...sale,discount:24000}),/descuento/);assert.throws(()=>run(opened(),{...sale,items:[{productId:'demo-1',qty:1},{productId:'demo-1',qty:1}]}),/repetido/);assert.throws(()=>run(opened(),{type:'open',operator:'Otra',base:0}),/Ya hay/);});
test('CSV válido preserva nombres, precios y existencias; bloquea duplicados y formatos ambiguos',()=>{const csv='codigo;nombre;categoria;precio;existencias\r\nDN-01;"Pudín, vainilla";Enteros;70000;5';const rows=readProducts(csv);assert.equal(rows[0].name,'Pudín, vainilla');assert.equal(rows[0].price,70000);const s=run(opened(),{type:'import',rows}).state;assert.equal(s.products.at(-1)?.stock,5);assert.throws(()=>readProducts(csv+'\nDN-01;Otro;Enteros;5000;2'),/repetido/);assert.throws(()=>readProducts(csv.replace('70000','70.000')),/entero/);assert.match(csvText([['=SUM(A1)', 'Hola']]),/"'=SUM/);});

test('Venta sin stock, entrada posterior, reintento y anulación conservan saldo',()=>{let s=opened();s.products[0].stock=0;const key=crypto.randomUUID();s=run(s,sale,key).state;assert.equal(s.products[0].stock,-2);assert.equal(run(s,sale,key).state.products[0].stock,-2);const id=s.sales[0].id,entry=crypto.randomUUID();s=run(s,{type:'stock-entry',productId:'demo-1',qty:10,reason:'Producción'},entry).state;assert.equal(s.products[0].stock,8);s=run(s,{type:'stock-entry',productId:'demo-1',qty:10,reason:'Producción'},entry).state;assert.equal(s.products[0].stock,8);s=run(s,{type:'void',saleId:id,reason:'Error de venta'}).state;assert.equal(s.products[0].stock,10);});
test('Stock sin verificar permite vender y solo un conteo confirma la base',()=>{let s=opened();s.products[0].stock=0;s.products[0].stockKnown=false;s=run(s,sale).state;assert.equal(s.products[0].stock,-2);assert.equal(s.products[0].stockKnown,false);s=run(s,{type:'product',product:{...s.products[0],stock:5},reason:'Conteo físico'}).state;assert.equal(s.products[0].stockKnown,true);assert.equal(s.products[0].stock,5);});
test('Cobrar pedido con stock negativo mantiene pagos e inventario',()=>{let s=opened();s.products[0].stock=-3;s=run(s,{type:'order',items:[{productId:'demo-1',qty:2}],discount:0,customer:'Cliente',due:'2026-11-04T20:00:00-05:00'}).state;assert.equal(s.products[0].stock,-3);s=run(s,{type:'sale',orderId:s.orders[0].id,payments:{cash:24000,card:0,transfer:0},received:24000}).state;assert.equal(s.products[0].stock,-5);assert.equal(s.sales[0].total,24000);});

test('Cierre separa medios, excluye anulaciones y otros turnos, base y movimientos',()=>{
 let s=run(opened(),sale).state;
 s=run(s,{type:'close',counted:110000}).state;
 s=run(s,{type:'open',operator:'Siguiente',base:50000}).state;
 const shift=openShift(s)!;
 assert.deepEqual(shiftSalesTotals(s,shift.id),{cash:0,card:0,transfer:0,rappi:0,total:0});
 s=run(s,sale).state;
 s=run(s,sale).state;
 s=run(s,{type:'void',saleId:s.sales[0].id,reason:'Error'}).state;
 s=run(s,{type:'movement',direction:'salida',amount:3000,reason:'Empaques'}).state;
 assert.deepEqual(shiftSalesTotals(s,shift.id),{cash:10000,card:5000,transfer:7000,rappi:0,total:22000});
 assert.equal(expectedCash(s,shift),57000);
});
