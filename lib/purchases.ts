import {z} from 'zod';
import {day,type State,type Command} from './pos';
export type Purchase={id:string;vendor:string;taxId:string;invoice:string;date:string;receivedAt:string;actor:string;notes:string;lines:{productId:string;name:string;code:string;qty:number;unitCost:number}[];total:number;cancelledAt?:string;cancelReason?:string;origin?:'loggro';paidTotal?:number};
const text=z.string().trim().min(1).max(120);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;});
const normalize=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('es').replace(/\s+/g,' ').trim();
export function purchaseCommand(s:State,c:Command,now:string):string{
 const all=s.purchases??=[];
 if(c.type==='purchase-cancel'){
  const p=all.find(p=>p.id===c.id);if(!p||p.cancelledAt)throw Error('Factura no disponible para anular.');if(p.origin==='loggro')throw Error('Esta compra es histórica de Loggro y no modifica el inventario actual.');const reason=text.parse(c.reason);
  for(const l of p.lines){const product=s.products.find(x=>x.id===l.productId);if(!product)throw Error('Producto no encontrado.');if(product.stock-l.qty < -1e9)throw Error('Saldo fuera del límite.');product.stock-=l.qty;}
  p.cancelledAt=now;p.cancelReason=reason;
  s.audit.unshift({id:crypto.randomUUID(),date:now,actor:String(c.actor||''),action:'Compra anulada',detail:`${p.vendor} · ${p.invoice} · ${reason} · unidades retiradas del inventario`});return p.id;
 }
 const v=z.object({vendor:text,taxId:z.string().trim().max(40).default(''),invoice:text,date,notes:z.string().trim().max(300).default(''),lines:z.array(z.object({productId:text,qty:z.number().int().min(1).max(100000),unitCost:z.number().int().min(0).max(1e9)})).min(1).max(100)}).parse(c);
 if(v.date>day(now))throw Error('La factura no puede tener fecha futura.');
 if(all.some(p=>!p.cancelledAt&&normalize(p.invoice)===normalize(v.invoice)&&((v.taxId&&p.taxId&&p.taxId.replace(/[^0-9a-z]/gi,'')===v.taxId.replace(/[^0-9a-z]/gi,''))||normalize(p.vendor)===normalize(v.vendor))))throw Error('Esta factura ya fue registrada para el proveedor.');
 // Las remisiones pueden traer el mismo producto en varios renglones (p. ej. con costos distintos): se aceptan y se suman.
 const added=new Map<string,number>();const lines=v.lines.map(l=>{const p=s.products.find(p=>p.id===l.productId&&p.active);if(!p)throw Error('Producto no disponible.');const sum=(added.get(p.id)??0)+l.qty;if(!Number.isSafeInteger(p.stock+sum)||p.stock+sum>100000)throw Error(`Saldo fuera del límite: ${p.name}`);added.set(p.id,sum);return {...l,name:p.name,code:p.code};});
 const total=lines.reduce((n,l)=>n+l.qty*l.unitCost,0);if(!Number.isSafeInteger(total)||total>1e9)throw Error('Total de factura fuera del límite.');
 const p:Purchase={...v,lines,total,id:crypto.randomUUID(),receivedAt:now,actor:String(c.actor||'')};
 for(const l of lines)s.products.find(p=>p.id===l.productId)!.stock+=l.qty;
 all.unshift(p);s.audit.unshift({id:crypto.randomUUID(),date:now,actor:p.actor,action:'Compra recibida',detail:`${p.vendor} · factura ${p.invoice} · ${lines.reduce((n,l)=>n+l.qty,0)} unidades · $${total}`});return p.id;
}
