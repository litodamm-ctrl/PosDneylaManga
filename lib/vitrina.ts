import type {State} from './pos';
export function vitrinaStats(s:State){
 const stats:Record<string,{sold:number;receivedAt:string}>={};
 for(const p of s.products)stats[p.id]={sold:0,receivedAt:p.lastInventoryEntry||''};
 for(const sale of s.sales)if(!sale.voided)for(const l of sale.lines)if(stats[l.productId])stats[l.productId].sold+=l.qty;
 for(const p of s.purchases??[])if(!p.cancelledAt)for(const l of p.lines)if(stats[l.productId]&&p.receivedAt>stats[l.productId].receivedAt)stats[l.productId].receivedAt=p.receivedAt;
 return stats;
}
export function featuredProducts(s:State){const stats=s.vitrina??vitrinaStats(s);return s.products.filter(p=>p.active&&(stats[p.id]?.sold>0||stats[p.id]?.receivedAt||p.stock>0)).sort((a,b)=>(stats[b.id]?.sold||0)-(stats[a.id]?.sold||0)||(stats[b.id]?.receivedAt||'').localeCompare(stats[a.id]?.receivedAt||'')||a.name.localeCompare(b.name));}
