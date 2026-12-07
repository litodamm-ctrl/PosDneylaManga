import { z } from 'zod';
import {purchaseCommand,type Purchase} from './purchases';
import {adminCommand,type Admin} from './admin';
import type { LoggroSnapshot } from './loggro';
import type { LoggroExtra } from './loggro-extra';
import {supplierCommand,rememberSupplier,type Supplier} from './suppliers';
import {customerCommand,importLoggroCustomers,type Customer} from './customers';
import {receiptInfoCommand,type ReceiptInfo} from './receipt';
import {stockMoveCommand,type StockMove} from './stock-moves';
import type {ShiftReport} from './shift-report';

export type Product={id:string;code:string;name:string;category:string;price:number;stock:number;min:number;active:boolean;source?:string;sourceId?:string;stockKnown?:boolean;cost?:number;sourceUnit?:string|null;image?:string|null;lastInventoryEntry?:string};
export type Line={productId:string;code:string;name:string;price:number;qty:number};
export type Payments={cash:number;card:number;transfer:number;rappi?:number};
/** Código de un pedido de Rappi: letras, números, # y guiones (3 a 40). */
export const RAPPI_REF=/^[A-Z0-9#-]{3,40}$/;
export const normalizeRef=(v:unknown)=>String(v??'').trim().toUpperCase().replace(/\s+/g,'');
export type Sale={id:string;number:string;date:string;shiftId:string;customer:string;notes:string;lines:Line[];subtotal:number;discount:number;total:number;payments:Payments;received:number;change:number;voided?:string;voidReason?:string;voidedBy?:string;voidAuthorizedBy?:string;orderId?:string;reference?:string;offline?:{ref:string;at:string;syncedAt:string}};
export type Shift={id:string;operator:string;opened:string;base:number;closed?:string;counted?:number;expected?:number;difference?:number;baseLeft?:number;salesCash?:number;correction?:{previousCounted:number;previousDifference:number;date:string;note:string};number?:string;offline?:boolean};
export type Movement={id:string;shiftId:string;date:string;amount:number;reason:string;type:'entrada'|'salida'};
export type Order={id:string;number:string;date:string;due:string;customer:string;phone:string;notes:string;lines:Line[];discount:number;total:number;status:'Pendiente'|'Preparando'|'Listo'|'Entregado'|'Cancelado';saleId?:string};
export type Audit={id:string;date:string;action:string;detail:string;actor?:string};
export type State={vitrina?:Record<string,{sold:number;receivedAt:string}>;purchases?:Purchase[];admin?:Admin;products:Product[];sales:Sale[];shifts:Shift[];movements:Movement[];orders:Order[];audit:Audit[];processed:Record<string,{entityId?:string}>;loggro?:LoggroSnapshot;loggroExtra?:LoggroExtra;suppliers?:Supplier[];customers?:Customer[];receiptInfo?:ReceiptInfo;stockMoves?:StockMove[];posExpenses?:(Admin['bills'][number]&{pending?:number})[];closingReports?:ShiftReport[]};
export type Command={type:string;[key:string]:unknown};
const int=z.number().int().min(0).max(1000000000);
const txt=z.string().trim().max(300);
const required=txt.min(1);
export const productSchema=z.object({id:z.string().optional(),code:required.max(40),name:required.max(100),category:required.max(40),price:int.min(1),stock:z.number().int().min(-1000000000).max(100000),min:int.max(100000),active:z.boolean()});
const lineInput=z.array(z.object({productId:z.string(),qty:z.number().int().min(1).max(10000)})).min(1).max(100);
export function initialState():State {
 const products=[
 ['DEMO-001','Genovesa','Porciones',12000,16],['DEMO-002','Pionono','Porciones',12000,12],['DEMO-003','Manjar español','Porciones',14000,8],['DEMO-004','Trufa de chocolate','Porciones',14000,10],['DEMO-005','Selva negra','Porciones',14000,7],['DEMO-006','Tres leches de fresa','Postres',14000,14],['DEMO-007','Tres leches de chocolate','Postres',14000,9],['DEMO-008','Pudín entero','Pudines',70000,4],['DEMO-009','Cupcake','Antojos',10000,18],['DEMO-010','Brownie con helado','Antojos',16000,6],['DEMO-011','Café americano','Bebidas',5000,30],['DEMO-012','Agua','Bebidas',5000,24]
 ].map((p,i)=>({id:`demo-${i+1}`,code:String(p[0]),name:String(p[1]),category:String(p[2]),price:Number(p[3]),stock:Number(p[4]),min:5,active:true}));
 return {products,sales:[],shifts:[],movements:[],orders:[],audit:[],processed:{}};
}
export function day(date:string){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(date));}
export function openShift(s:State){return s.shifts.find(x=>!x.closed);}
export function shiftSalesTotals(s:State,shiftId:string){
 return s.sales.filter(sale=>sale.shiftId===shiftId&&!sale.voided).reduce((totals,sale)=>({cash:totals.cash+sale.payments.cash,card:totals.card+sale.payments.card,transfer:totals.transfer+sale.payments.transfer,rappi:totals.rappi+(sale.payments.rappi??0),total:totals.total+sale.total}),{cash:0,card:0,transfer:0,rappi:0,total:0});
}
export function expectedCash(s:State,shift:Shift){return shift.base+s.sales.filter(x=>x.shiftId===shift.id&&!x.voided).reduce((n,x)=>n+x.payments.cash,0)+s.movements.filter(x=>x.shiftId===shift.id).reduce((n,x)=>n+(x.type==='entrada'?x.amount:-x.amount),0);}
function assert(ok:unknown,message:string):asserts ok {if(!ok)throw new Error(message);}
function sum(lines:Line[]){const n=lines.reduce((a,l)=>a+l.price*l.qty,0);assert(Number.isSafeInteger(n)&&n<=1000000000,'El total supera el límite de esta versión.');return n;}
function makeLines(s:State,items:unknown):Line[]{
 const input=lineInput.parse(items), ids=new Set<string>();
 return input.map(x=>{assert(!ids.has(x.productId),'Producto repetido.');ids.add(x.productId);const p=s.products.find(p=>p.id===x.productId&&p.active);assert(p,'Producto no disponible.');assert(p.price>0,'Este producto requiere configurar su precio antes de venderlo.');return {productId:p.id,code:p.code,name:p.name,price:p.price,qty:x.qty};});
}
/** Acciones que la caja puede guardar sin internet y enviar después. */
export const OFFLINE_COMMANDS=['open','sale','close'];
export function applyCommand(original:State,cmd:Command,requestId:string,now=new Date().toISOString()):{state:State;entityId?:string}{
 if(original.processed[requestId])return {state:original,...original.processed[requestId]};
 const s:State=structuredClone(original);let entityId:string|undefined;
 const serverNow=now,offline=cmd.offlineAt!==undefined;
 // Ventas hechas sin internet: se guardan con la hora en que ocurrieron (hasta 7 días atrás).
 if(offline){assert(OFFLINE_COMMANDS.includes(cmd.type),'Esta acción no se puede guardar sin conexión.');const t=Date.parse(String(cmd.offlineAt));assert(Number.isFinite(t)&&t<=Date.parse(serverNow)+5*60e3&&t>=Date.parse(serverNow)-7*864e5,'La hora guardada sin conexión no es válida.');now=new Date(t).toISOString();}
 const id=()=>crypto.randomUUID();
 const audit=(action:string,detail:string)=>s.audit.unshift({id:id(),date:now,action,detail,actor:typeof cmd.actor==='string'?cmd.actor:undefined});
 const needShift=()=>{const v=openShift(s);assert(v,'Abre la caja antes de registrar este movimiento.');return v;};
 switch(cmd.type){
 case 'purchase':case 'purchase-cancel':{entityId=purchaseCommand(s,cmd,now);if(cmd.type==='purchase')rememberSupplier(s,String(cmd.vendor??''),String(cmd.taxId??'').trim(),now);break;}
 case 'supplier':{entityId=supplierCommand(s,cmd,now);break;}
 case 'customer':{entityId=customerCommand(s,cmd,now);break;}
 case 'receipt-info':{entityId=receiptInfoCommand(s,cmd,now);break;}
 case 'stock-move':{entityId=stockMoveCommand(s,cmd,now);break;}
 case 'expense':{entityId=adminCommand(s,cmd,now);break;}
 case 'customer-import-loggro':{entityId=importLoggroCustomers(s,now,typeof cmd.actor==='string'?cmd.actor:'');break;}
 case 'open':{
   assert(!openShift(s),'Ya hay una caja abierta.');const operator=required.max(80).parse(cmd.operator),base=int.parse(cmd.base);const shiftId=cmd.id===undefined?id():z.string().uuid().parse(cmd.id);assert(!s.shifts.some(x=>x.id===shiftId),'Esa caja ya fue registrada.');const sh:Shift={id:shiftId,operator,base,opened:now,...(offline?{offline:true}:{})};s.shifts.unshift(sh);entityId=sh.id;audit('Apertura de caja',`${operator} · base ${base}`);break;
 }
 case 'close':{
   const sh=needShift(),counted=int.parse(cmd.counted);if(cmd.shiftId!==undefined)assert(cmd.shiftId===sh.id,'Esa caja ya no está abierta.');const expected=expectedCash(s,sh);assert(expected>=0,'Revisa los movimientos: el efectivo esperado no puede ser negativo.');
   // La base y el efectivo de ventas se cuentan por separado; deben sumar lo contado.
   const parts=cmd.baseLeft===undefined&&cmd.salesCash===undefined?null:{baseLeft:int.parse(cmd.baseLeft),salesCash:int.parse(cmd.salesCash)};assert(!parts||parts.baseLeft+parts.salesCash===counted,'La base y el efectivo de ventas deben sumar lo contado.');
   Object.assign(sh,{closed:now,counted,expected,difference:counted-expected},parts??{});sh.number=`CC-${String(s.shifts.filter(x=>x.closed).length).padStart(5,'0')}`;entityId=sh.id;audit('Cierre de caja',`${sh.operator} · diferencia ${counted-expected}`);break;
 }
 case 'movement':{
   const sh=needShift(),amount=int.min(1).parse(cmd.amount),reason=required.parse(cmd.reason),type=z.enum(['entrada','salida']).parse(cmd.direction);
   assert(type!=='salida'||amount<=expectedCash(s,sh),'La salida supera el efectivo disponible.');const m={id:id(),shiftId:sh.id,date:now,amount,reason,type};s.movements.unshift(m);entityId=m.id;audit('Movimiento de caja',`${type} ${amount} · ${reason}`);break;
 }
 case 'stock-entry':{
   const p=s.products.find(p=>p.id===cmd.productId);assert(p,'Producto no encontrado.');const qty=z.number().int().min(1).max(100000).parse(cmd.qty),reason=required.parse(cmd.reason);const next=p.stock+qty;assert(Number.isSafeInteger(next)&&next<=100000,'El saldo supera el límite permitido.');audit('Entrada de inventario',`${p.code} · +${qty} · saldo ${p.stock} → ${next} · ${reason}`);p.stock=next;p.lastInventoryEntry=now;entityId=p.id;break;
 }
 case 'product':{
   const p=productSchema.parse(cmd.product),reason=required.parse(cmd.reason);assert(!s.products.some(x=>x.code.toLowerCase()===p.code.toLowerCase()&&x.id!==p.id),'Ya existe un producto con ese código.');
   if(p.id){const old=s.products.find(x=>x.id===p.id);assert(old,'Producto no encontrado.');audit('Producto actualizado',`${old.code} · stock ${old.stock} → ${p.stock} · precio ${old.price} → ${p.price} · ${reason}`);if(p.stock>old.stock)old.lastInventoryEntry=now;Object.assign(old,p,{stockKnown:true});entityId=old.id;}
   else{const newId=id();s.products.push({...p,id:newId,lastInventoryEntry:p.stock>0?now:undefined});entityId=newId;audit('Producto creado',`${p.code} · ${reason}`);}break;
 }
 case 'import':{
   const rows=z.array(productSchema.omit({id:true})).min(1).max(500).parse(cmd.rows);const seen=new Set<string>();
   for(const p of rows){const k=p.code.toLowerCase();assert(!seen.has(k),`Código duplicado: ${p.code}`);seen.add(k);const old=s.products.find(x=>x.code.toLowerCase()===k);if(old){audit('Importación de producto',`${p.code} · stock ${old.stock} → ${p.stock} · precio ${old.price} → ${p.price}`);if(p.stock>old.stock)old.lastInventoryEntry=now;Object.assign(old,p,{stockKnown:true});}else{s.products.push({...p,id:id(),lastInventoryEntry:p.stock>0?now:undefined});}}
   audit('Importación CSV',`${rows.length} productos · nombres, precios y existencias del archivo`);break;
 }
 case 'sale':{
   const sh=needShift();let order:Order|undefined;
   if(cmd.shiftId!==undefined)assert(cmd.shiftId===sh.id,'La caja donde se hizo esta venta sin conexión ya no está abierta.');
   assert(!(offline&&cmd.orderId),'Los pedidos se cobran con conexión.');if(offline&&now<sh.opened)now=sh.opened;
   const offlineRef=offline?z.string().trim().min(1).max(30).parse(cmd.offlineId):'';
   if(cmd.orderId){order=s.orders.find(x=>x.id===cmd.orderId);assert(order&&!['Cancelado','Entregado'].includes(order.status),'El pedido ya no está pendiente.');}
   const lines=order?structuredClone(order.lines):makeLines(s,cmd.items);const subtotal=sum(lines);const discount=order?order.discount:int.parse(cmd.discount??0);assert(discount<subtotal,'El descuento debe ser menor al subtotal.');const total=subtotal-discount;
   const paid=z.object({cash:int,card:int,transfer:int,rappi:int.optional()}).parse(cmd.payments);const payments:Payments={cash:paid.cash,card:paid.card,transfer:paid.transfer,...(paid.rappi?{rappi:paid.rappi}:{})};assert(payments.cash+payments.card+payments.transfer+(payments.rappi??0)===total,'La suma de los pagos debe ser igual al total.');
   // Rappi: el pedido completo se paga en la app y se registra con su código de referencia.
   let reference:string|undefined;if(payments.rappi){assert(payments.rappi===total,'Rappi se cobra por el total de la venta, sin combinar con otros medios.');reference=normalizeRef(cmd.reference);assert(RAPPI_REF.test(reference),'Escribe el código de referencia del pedido de Rappi (de 3 a 40 letras o números).');assert(!s.sales.some(x=>!x.voided&&x.reference===reference),`Ya hay una venta registrada con el código de Rappi ${reference}.`);}
   const received=int.parse(cmd.received??payments.cash);assert(received>=payments.cash,'El efectivo recibido es insuficiente.');assert(payments.cash>0||received===0,'No hay pago en efectivo.');
   for(const line of lines){const p=s.products.find(x=>x.id===line.productId);assert(p&&p.active,`Producto no disponible: ${line.name}`);assert(Number.isSafeInteger(p.stock-line.qty)&&p.stock-line.qty>=-1000000000,'El saldo supera el límite permitido.');if(p.stockKnown===false||p.stock<line.qty)audit('Venta con inventario pendiente',`${p.code} · saldo ${p.stock} → ${p.stock-line.qty}${p.stockKnown===false?' · base sin verificar':''}`);p.stock-=line.qty;}
   const sale:Sale={id:id(),number:`PR-${String(s.sales.length+1).padStart(5,'0')}`,date:now,shiftId:sh.id,customer:order?.customer||txt.parse(cmd.customer??'')||'Consumidor final',notes:order?.notes||txt.parse(cmd.notes??''),lines,subtotal,discount,total,payments,received,change:received-payments.cash,orderId:order?.id,...(reference?{reference}:{}),...(offline?{offline:{ref:offlineRef,at:now,syncedAt:serverNow}}:{})};
   s.sales.unshift(sale);entityId=sale.id;if(order){order.status='Entregado';order.saleId=sale.id;}audit('Venta registrada',`${sale.number} · ${total}${reference?` · Rappi ${reference}`:''}${offline?` · sin conexión ${offlineRef}`:''}`);break;
 }
 case 'void':{
   const sh=needShift(),sale=s.sales.find(x=>x.id===cmd.saleId);assert(sale&&!sale.voided,'Venta no disponible para anulación.');assert(sale.shiftId===sh.id,'Solo puedes anular ventas de la caja actualmente abierta.');assert(expectedCash(s,sh)>=sale.payments.cash,'No hay suficiente efectivo para registrar el reintegro.');const reason=required.parse(cmd.reason);
   // La autoriza la persona a cargo: el cajero escribe su nombre; si anula el administrativo, queda él.
   const authorizedBy=typeof cmd.authorizedBy==='string'?cmd.authorizedBy.trim().replace(/\s+/g,' '):'';assert(authorizedBy&&authorizedBy.length<=80,'La anulación necesita la autorización de la persona a cargo.');
   sale.voided=now;sale.voidReason=reason;sale.voidAuthorizedBy=authorizedBy;if(typeof cmd.actor==='string')sale.voidedBy=cmd.actor;
   for(const l of sale.lines){const p=s.products.find(x=>x.id===l.productId);assert(p,'Producto no encontrado.');p.stock+=l.qty;}
   if(sale.orderId){const order=s.orders.find(x=>x.id===sale.orderId);if(order){order.status='Cancelado';}}
   entityId=sale.id;audit('Venta anulada',`${sale.number} · reintegro registrado ${sale.total} · ${reason} · autorizó ${authorizedBy}`);break;
 }
 case 'order':{
   const lines=makeLines(s,cmd.items),discount=int.parse(cmd.discount??0),subtotal=sum(lines);assert(discount<subtotal,'Descuento inválido.');const due=required.parse(cmd.due);assert(Number.isFinite(Date.parse(due))&&Date.parse(due)>=Date.parse(now),'Selecciona una entrega futura.');
   const order:Order={id:id(),number:`PED-${String(s.orders.length+1).padStart(4,'0')}`,date:now,due,customer:required.max(100).parse(cmd.customer),phone:txt.max(40).parse(cmd.phone??''),notes:txt.parse(cmd.notes??''),lines,discount,total:subtotal-discount,status:'Pendiente'};s.orders.unshift(order);entityId=order.id;audit('Pedido guardado',`${order.number} · ${order.customer}`);break;
 }
 case 'order-status':{
   const o=s.orders.find(x=>x.id===cmd.orderId);assert(o&&!['Cancelado','Entregado'].includes(o.status),'Pedido no editable.');const status=z.enum(['Pendiente','Preparando','Listo','Cancelado']).parse(cmd.status);o.status=status;entityId=o.id;audit('Estado del pedido',`${o.number} · ${status}`);break;
 }
 default:if(cmd.type.startsWith('admin-')){entityId=adminCommand(s,cmd,now);break;}throw new Error('Acción no reconocida.');
 }
 s.processed[requestId]={entityId};return {state:s,entityId};
}
