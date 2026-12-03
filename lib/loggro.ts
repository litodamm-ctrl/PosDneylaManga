import {z} from 'zod';
import type {State} from './pos';
const amount=z.number().finite().nonnegative().max(1000000000);
const date=z.string().refine(v=>Number.isFinite(Date.parse(v)),'Fecha inválida');
const product=z.object({id:z.string(),code:z.string(),sourceId:z.string(),source:z.literal('loggro'),name:z.string().min(1),category:z.string(),price:amount,cost:amount,stock:z.number().finite(),stockKnown:z.boolean(),min:amount,active:z.boolean(),sourceUnit:z.string().nullable()});
const document=z.object({id:z.string(),number:z.string(),date,operator:z.string(),status:z.enum(['Pagada','Anulada','Facturada','Por Pagar']),paymentLabel:z.string(),total:amount,customer:z.string(),payments:z.array(z.object({method:z.string(),amount,date:date.nullable()})),tax:amount.nullable(),taxBase:amount.nullable(),lines:z.array(z.object({name:z.string(),code:z.string(),category:z.string(),productId:z.string().nullable(),qty:z.number(),price:z.number(),discount:z.number(),total:z.number()})).optional()});
export type LoggroDocument=z.infer<typeof document>;
export const loggroDocumentSchema=document;
export const snapshotSchema=z.object({batchId:z.string().regex(/^[a-f0-9]{64}$/),source:z.literal('Loggro POS Tienda'),business:z.literal("D'Neyla Repostería - Centro Histórico"),capturedAt:date,queryStart:date,queryEnd:date,products:z.array(product).min(1).max(2000),documents:z.array(document).max(10000),inventory:z.array(z.object({sourceRow:z.number(),createdAt:date,category:z.string(),name:z.string(),unit:z.string(),stock:z.number(),averageCost:amount,totalCost:z.number(),min:amount,lastPurchaseQty:z.number(),lastPurchaseUnitCost:amount,lastPurchaseTotal:amount})),issues:z.array(z.object({kind:z.string(),name:z.string(),sourceId:z.string(),message:z.string()})),summary:z.object({products:z.number(),inventoryRecords:z.number(),documents:z.number(),paidDocuments:z.number(),voidDocuments:z.number(),paidTotal:amount,voidTotal:amount,firstDate:date,lastDate:date,detailIncluded:z.boolean()})});
export type LoggroSnapshot=z.infer<typeof snapshotSchema>;
export function validateSnapshot(value:unknown):LoggroSnapshot{
 const s=snapshotSchema.parse(value);const paid=s.documents.filter(d=>d.status==='Pagada'),voids=s.documents.filter(d=>d.status==='Anulada');
 if(new Set(s.products.map(p=>p.sourceId)).size!==s.products.length||new Set(s.documents.map(d=>d.id)).size!==s.documents.length)throw new Error('El archivo contiene identificadores duplicados.');
 const checks=[s.products.length===s.summary.products,s.inventory.length===s.summary.inventoryRecords,s.documents.length===s.summary.documents,paid.length===s.summary.paidDocuments,voids.length===s.summary.voidDocuments,Math.abs(paid.reduce((n,d)=>n+d.total,0)-s.summary.paidTotal)<.01,Math.abs(voids.reduce((n,d)=>n+d.total,0)-s.summary.voidTotal)<.01];
 if(checks.some(x=>!x))throw new Error('Los totales de control no coinciden.');
 if(paid.some(d=>Math.abs(d.payments.reduce((n,p)=>n+p.amount,0)-d.total)>.01))throw new Error('Los pagos no coinciden con los documentos.');
 return s;
}
/** Productos iniciales del catálogo web (o de demostración) que la copia de Loggro reemplaza. */
export function isStarterProduct(p:{id:string;source?:string}){return p.id.startsWith('demo-')||p.source==='web';}
function normalizeName(name:string){return name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/·/g,' ').replace(/\blibras?\b/g,'lb').replace(/\s+/g,' ').trim();}
export function mergeSnapshot(state:State,snapshot:LoggroSnapshot):State{
 if(state.loggro)return state;
 const next=structuredClone(state);
 // Preserve any trial records; hide starter products instead of deleting their history.
 const starters=next.products.filter(isStarterProduct);
 next.products=next.products.map(p=>isStarterProduct(p)?{...p,active:false}:p);
 // Reuse the web catalog photo when a Loggro product has the same name.
 const photos=new Map(starters.filter(p=>p.image).map(p=>[normalizeName(p.name),p.image]));
 next.products.push(...snapshot.products.map(p=>({...p,image:photos.get(normalizeName(p.name))??null})));
 next.loggro=snapshot;
 next.audit.unshift({id:`loggro-${snapshot.batchId}`,date:new Date().toISOString(),action:'Copia de Loggro importada',detail:`${snapshot.summary.products} productos · ${snapshot.summary.documents} documentos históricos. Sin movimientos de caja ni descuento de stock por ventas pasadas.`});
 return next;
}
