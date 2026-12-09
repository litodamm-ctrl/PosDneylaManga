import {z} from 'zod';
import {day,expectedCash,openShift,type State,type Command} from './pos';
import {costIndex} from './costs';
import {DAMAGE} from './stock-moves';
import {costOfSales,inPeriod,salesRecords} from './performance';
import {inRange,previous,wholeMonths,type Range} from './range';
export const categories=['Arriendo','Servicios públicos','Nómina','Insumos de operación','Transporte','Publicidad','Mantenimiento','Inversión','Otros'] as const;
/** Gasto de inversión: equipos, muebles, adecuaciones o mejoras que duran más de un año. Se muestra aparte y no resta del resultado del periodo. */
export const INVESTMENT='Inversión';
export const isInvestment=(b:{category:string})=>b.category===INVESTMENT;
export const categoryLabel=(c:string)=>c===INVESTMENT?'Inversión (equipos, muebles, adecuaciones)':c;
/** Accionista que puso el dinero de una inversión (obligatorio en las inversiones). */
const investorOf=(c:Command)=>{const n=String(c.investor??'').trim().replace(/\s+/g,' ');check(n.length>=2&&n.length<=120,'Escribe el nombre del accionista que puso el dinero.');return n.toLocaleLowerCase('es').replace(/(^|[\s'-])(\p{L})/gu,(_,sp:string,ch:string)=>sp+ch.toLocaleUpperCase('es'));};
/** Nombres de accionistas ya usados, para sugerirlos al registrar. */
export const knownInvestors=(bills:{investor?:string}[])=>[...new Set(bills.map(b=>b.investor?.trim()).filter((x):x is string=>!!x))].sort((x,y)=>x.localeCompare(y,'es'));
/** Inversiones del periodo agrupadas por accionista. */
export function investmentsByInvestor(bills:Bill[]){const m=new Map<string,number>();for(const b of bills)if(!b.cancelled&&isInvestment(b)){const k=b.investor?.trim()||'Sin accionista';m.set(k,(m.get(k)??0)+b.amount);}return [...m].map(([name,amount])=>({name,amount})).sort((x,y)=>y.amount-x.amount);}
export type Bill={id:string;date:string;due:string;category:string;vendor:string;reference:string;description:string;amount:number;cancelled?:string;origin?:string;paidOutside?:string;createdBy?:string;investor?:string;paidByInvestor?:boolean;number?:string;createdAt?:string;cashier?:string};
export type Account={id:string;name:string;opening:number;date:string};
export type Entry={id:string;date:string;accountId:string;amount:number;kind:string;reference:string;billId?:string;reversed?:string;reverses?:string};
export type Recurring={id:string;vendor:string;category:string;description:string;amount:number;dueDay:number};
export type Payroll={id:string;employee:string;month:string;gross:number;deductions:number;employer:number;billIds:string[];cancelled?:string};
export type Admin={bills:Bill[];accounts:Account[];entries:Entry[];recurring:Recurring[];payroll:Payroll[];budgets:Record<string,number>;costs:Record<string,{amount:number;reference:string}>};
/** Consecutivo del comprobante de egreso de los gastos registrados desde la caja (CE-00001…). Los anteriores a la numeración
 * toman su puesto por orden de registro (las facturas se guardan de la más nueva a la más vieja y no se borran). */
export function expenseNumber(bills:Bill[],b:Bill){if(b.number)return b.number;const pos=bills.filter(x=>x.origin==='pos');const i=pos.findIndex(x=>x.id===b.id);return i<0?'':`CE-${String(pos.length-i).padStart(5,'0')}`;}
const nextExpenseNumber=(bills:Bill[])=>{const pos=bills.filter(x=>x.origin==='pos');return `CE-${String(Math.max(pos.length,...pos.map(x=>Number(x.number?.slice(3))||0))+1).padStart(5,'0')}`;};
export const emptyAdmin=():Admin=>({bills:[],accounts:[],entries:[],recurring:[],payroll:[],budgets:{},costs:{}});
const amount=z.number().int().min(0).max(1e9),positive=amount.min(1),text=z.string().trim().min(1).max(200);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;});
const month=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const category=z.enum(categories);
function check(v:unknown,msg:string):asserts v{if(!v)throw Error(msg);}
export function balance(a:Admin,id:string){const acc=a.accounts.find(x=>x.id===id);return (acc?.opening||0)+a.entries.filter(x=>x.accountId===id).reduce((n,x)=>n+x.amount,0);}
export function paid(a:Admin,billId:string){return -a.entries.filter(x=>x.billId===billId).reduce((n,x)=>n+x.amount,0);}
export function outstanding(a:Admin,b:Bill){return b.cancelled||b.paidOutside||b.paidByInvestor?0:b.amount-paid(a,b.id);}
export function adminCommand(s:State,c:Command,now:string):string|undefined{
 const a=s.admin??=emptyAdmin(),id=()=>crypto.randomUUID();let entityId:string|undefined;
 const dated=()=>{const d=date.parse(c.date);check(d<=day(now),'No puedes registrar un movimiento futuro.');return d;};
 // Misma factura (tercero + número) solo una vez. En inversiones, la misma factura puede repetirse si la pagó otro accionista.
 const noDuplicate=(v:{vendor:string;reference:string},inv:string|undefined,label:string)=>{if(!v.reference)return;const same=a.bills.find(b=>!b.cancelled&&b.vendor.toLowerCase()===v.vendor.toLowerCase()&&b.reference.toLowerCase()===v.reference.toLowerCase()&&(!inv||!isInvestment(b)||(b.investor??'').toLowerCase()===inv.toLowerCase()));check(!same,same&&inv&&isInvestment(same)?`Ya registraste la factura ${v.reference} de ${v.vendor} como inversión de ${same.investor}.`:`Ya existe un gasto con este ${label} y número de factura (${v.reference}).`);};
 const bill=(b:Omit<Bill,'id'>)=>{check(b.due>=b.date,'El vencimiento debe ser posterior o igual a la fecha del gasto.');const v={...b,id:id()};a.bills.unshift(v);return v.id;};
 const entry=(accountId:string,value:number,d:string,kind:string,reference:string,billId?:string)=>{
  if(accountId==='pos'){const sh=openShift(s);check(sh,'Abre la caja para usar el efectivo del POS.');check(d===day(now),'Los movimientos de caja deben registrarse hoy.');check(value>=0||expectedCash(s,sh)>=-value,'Efectivo insuficiente en caja.');s.movements.unshift({id:id(),shiftId:sh.id,date:now,amount:Math.abs(value),reason:reference,type:value<0?'salida':'entrada'});}
  else{const acc=a.accounts.find(x=>x.id===accountId);check(acc,'Cuenta no encontrada.');check(d>=acc.date,'La fecha es anterior al saldo inicial de la cuenta.');check(value>=0||balance(a,accountId)>=-value,'Saldo insuficiente en la cuenta.');}
  const e:Entry={id:id(),date:d,accountId,amount:value,kind,reference,billId};a.entries.unshift(e);return e;
 };
 switch(c.type){
 case 'admin-bill':{const v=z.object({date,due:date,category,vendor:text,reference:z.string().trim().max(100),description:text,amount:positive,paidBy:z.enum(['pendiente','accionista']).optional()}).parse(c);dated();
  const inv=isInvestment(v)?investorOf(c):undefined;noDuplicate(v,inv,'tercero');check(v.paidBy!=='accionista'||inv,'Solo una inversión puede quedar pagada por el accionista.');
  const {paidBy,...rest}=v;entityId=bill({...rest,...(inv?{investor:inv}:{}),...(inv&&paidBy==='accionista'?{paidByInvestor:true}:{})});break;}
 case 'expense':{
  // Factura de gasto registrada desde el POS por la caja de la sede; puede pagarse con el efectivo de la caja.
  const v=z.object({date,category,vendor:text,reference:z.string().trim().max(100),description:text,amount:positive,paid:z.enum(['caja','pendiente','accionista'])}).parse(c);dated();
  // Inversión: se registra el accionista que puso el dinero; la paga él directamente o queda pendiente.
  const inv=isInvestment(v)?investorOf(c):undefined;noDuplicate(v,inv,'proveedor');
  check(inv?v.paid!=='caja':v.paid!=='accionista',inv?'Una inversión la paga el accionista o queda por pagar; no sale del efectivo de la caja.':'Solo una inversión puede quedar pagada por el accionista.');
  const cashier=v.paid==='caja'?openShift(s)?.operator:undefined;
  const billId=bill({date:v.date,due:v.date,category:v.category,vendor:v.vendor,reference:v.reference,description:v.description,amount:v.amount,origin:'pos',createdBy:String(c.actor||''),number:nextExpenseNumber(a.bills),createdAt:now,...(cashier?{cashier}:{}),...(inv?{investor:inv}:{}),...(v.paid==='accionista'?{paidByInvestor:true}:{})});
  if(v.paid==='caja')entry('pos',-v.amount,v.date,'Pago',`Gasto ${v.vendor}${v.reference?` · ${v.reference}`:''}`,billId);
  entityId=billId;break;}
 case 'admin-cancel':{const b=a.bills.find(x=>x.id===c.id);check(b&&!b.cancelled,'Gasto no disponible.');check(!b.paidOutside,'Este gasto viene de Loggro y ya está pagado; se conserva como histórico.');check(paid(a,b.id)===0,'Reintegra los pagos antes de anular el gasto.');check(!b.origin?.startsWith('payroll:'),'La nómina registrada se conserva como soporte; revisa sus valores antes de crearla.');b.cancelled=text.parse(c.reason);entityId=b.id;break;}
 case 'admin-account':{const name=text.parse(c.name);check(!a.accounts.some(x=>x.name.toLowerCase()===name.toLowerCase()),'Ya existe esa cuenta.');entityId=id();a.accounts.push({id:entityId,name,opening:amount.parse(c.opening),date:dated()});break;}
 case 'admin-pay':{const b=a.bills.find(x=>x.id===c.id);check(b&&!b.cancelled,'Gasto no disponible.');const value=positive.parse(c.amount),d=dated();check(d>=b.date,'El pago no puede ser anterior al gasto.');check(value<=outstanding(a,b),'El abono supera el saldo pendiente.');entityId=entry(text.parse(c.accountId),-value,d,'Pago',text.parse(c.reference),b.id).id;break;}
 case 'admin-refund':{const e=a.entries.find(x=>x.id===c.id);check(e&&e.billId&&e.amount<0&&!e.reversed,'Pago no disponible para reintegro.');const d=dated();check(d>=e.date,'El reintegro no puede ser anterior al pago.');const r=entry(e.accountId,-e.amount,d,'Reintegro',text.parse(c.reference),e.billId);r.reverses=e.id;e.reversed=r.id;entityId=r.id;break;}
 case 'admin-transfer':{const from=text.parse(c.from),to=text.parse(c.to);check(from!==to,'Selecciona dos cuentas distintas.');const value=positive.parse(c.amount),d=dated(),ref=text.parse(c.reference);entityId=entry(from,-value,d,'Traslado',ref).id;entry(to,value,d,'Traslado',ref);break;}
 case 'admin-funding':{const kind=z.enum(['Aporte del propietario','Retiro del propietario']).parse(c.kind),v=positive.parse(c.amount);entityId=entry(text.parse(c.accountId),kind==='Retiro del propietario'?-v:v,dated(),kind,text.parse(c.reference)).id;break;}
 case 'admin-recurring':{const v=z.object({vendor:text,category,description:text,amount:positive,dueDay:z.number().int().min(1).max(28)}).parse(c);entityId=id();a.recurring.push({...v,id:entityId});break;}
 case 'admin-generate':{const m=month.parse(c.month);check(m<=day(now).slice(0,7),'Genera obligaciones del mes actual o anterior.');const r=a.recurring.find(x=>x.id===c.id);check(r,'Plantilla no encontrada.');const origin=`recurring:${r.id}:${m}`;check(!a.bills.some(x=>x.origin===origin),'Este gasto mensual ya fue generado.');entityId=bill({date:m+'-01',due:m+'-'+String(r.dueDay).padStart(2,'0'),category:r.category,vendor:r.vendor,reference:'',description:r.description,amount:r.amount,origin});break;}
 case 'admin-payroll':{const v=z.object({employee:text,month,gross:positive,deductions:amount,employer:amount,due:date}).parse(c);check(v.month<=day(now).slice(0,7),'No registres una nómina de un mes futuro.');check(v.deductions<=v.gross,'Las deducciones superan el devengado.');check(!a.payroll.some(p=>!p.cancelled&&p.employee.toLowerCase()===v.employee.toLowerCase()&&p.month===v.month),'Ya existe una nómina para esta persona y mes.');const pid=id(),base={date:v.month+'-01',due:v.due,category:'Nómina',reference:'',origin:'payroll:'+pid};const billIds:string[]=[];
  for(const [value,description,vendor] of [[v.gross-v.deductions,'Neto a pagar',v.employee],[v.deductions,'Deducciones por consignar',`Deducciones · ${v.employee}`],[v.employer,'Obligaciones del empleador',`Aportes · ${v.employee}`]] as const)if(value)billIds.push(bill({...base,amount:value,description:description+' · '+v.month,vendor}));
  a.payroll.unshift({...v,id:pid,billIds});entityId=pid;break;}
 case 'admin-payroll-cancel':{const p=a.payroll.find(x=>x.id===c.id);check(p&&!p.cancelled,'Nómina no disponible.');const bills=a.bills.filter(b=>p.billIds.includes(b.id));check(bills.every(b=>paid(a,b.id)===0),'Reintegra todos los pagos antes de anular la nómina.');const reason=text.parse(c.reason);p.cancelled=reason;for(const b of bills)b.cancelled=reason;entityId=p.id;break;}
 case 'admin-budget':{const m=month.parse(c.month),cat=category.parse(c.category);a.budgets[m+'|'+cat]=amount.parse(c.amount);break;}
 case 'admin-cost':{const m=month.parse(c.month),source=z.enum(['loggro','trial']).parse(c.source);a.costs[source+'|'+m]={amount:amount.parse(c.amount),reference:text.parse(c.reference)};break;}
 default:throw Error('Acción administrativa no reconocida.');
 }
 s.audit.unshift({id:id(),date:now,action:c.type,detail:JSON.stringify({...c,actor:undefined}).slice(0,1500),actor:typeof c.actor==='string'?c.actor:undefined});return entityId;
}
export function report(s:State,m:string,source:'loggro'|'trial'){
 const a=s.admin||emptyAdmin();const revenue=source==='loggro'?(s.loggro?.documents||[]).filter(x=>x.status==='Pagada'&&day(x.date).startsWith(m)).reduce((n,x)=>n+x.total,0):s.sales.filter(x=>!x.voided&&day(x.date).startsWith(m)).reduce((n,x)=>n+x.total,0);
 const expenses=a.bills.filter(b=>!b.cancelled&&!isInvestment(b)&&b.date.startsWith(m)).reduce((n,b)=>n+b.amount,0),cost=a.costs[source+'|'+m];
 return {revenue,expenses,cost:cost?.amount,estimatedResult:cost?revenue-cost.amount-expenses:null,pending:a.bills.reduce((n,b)=>n+outstanding(a,b),0),payments:a.entries.filter(e=>e.billId&&e.date.startsWith(m)).reduce((n,e)=>n-e.amount,0)};
}

export type SalesSource='all'|'loggro'|'trial';
/** Números del periodo para Panorama: ventas, costo de venta según compras, gastos, pagos y compras. */
export function rangeReport(s:State,r:Range,source:SalesSource,today:string){
 const a=s.admin||emptyAdmin(),costOf=costIndex(s);
 const all=salesRecords(s).filter(x=>source==='all'||(source==='loggro'?x.source==='loggro':x.source==='pos'));
 const cur=inPeriod(all,r),prevRange=previous(r),prev=inPeriod(all,prevRange);
 const cos=costOfSales(cur,costOf),prevCos=costOfSales(prev,costOf);
 const billsIn=(rr:Range,investment=false)=>a.bills.filter(b=>!b.cancelled&&isInvestment(b)===investment&&inRange(rr,b.date));
 const expenses=billsIn(r).reduce((n,b)=>n+b.amount,0),prevExpenses=billsIn(prevRange).reduce((n,b)=>n+b.amount,0);
 const investments=billsIn(r,true).reduce((n,b)=>n+b.amount,0),prevInvestments=billsIn(prevRange,true).reduce((n,b)=>n+b.amount,0),investors=investmentsByInvestor(billsIn(r,true));
 const purchases=(s.purchases||[]).filter(p=>!p.cancelledAt&&inRange(r,p.date));
 // Mermas: productos dañados o vencidos que salieron del inventario, al costo de compra del día.
 const losses=(rr:Range)=>{let value=0,units=0,uncosted=0;for(const m of s.stockMoves||[]){if(m.kind!=='salida'||m.reason!==DAMAGE||!inRange(rr,m.date))continue;for(const l of m.lines){const u=costOf(l,day(m.date));units+=-l.qty;if(u)value+=u.unit*-l.qty;else uncosted+=-l.qty;}}return {value,units,uncosted};};
 const loss=losses(r),prevLoss=losses(prevRange);
 // Costo verificado: solo con meses completos y un costo registrado por cada origen con ventas en cada mes.
 const months=wholeMonths(r,today);let verified:number|null=null;
 if(months){let total=0,complete=true;for(const m of months)for(const src of source==='all'?['loggro','trial'] as const:[source]){const sold=all.some(x=>(src==='loggro')===(x.source==='loggro')&&day(x.date).startsWith(m)&&inRange(r,x.date));const c=a.costs[src+'|'+m];if(c)total+=c.amount;else if(sold)complete=false;}verified=complete&&total>0?total:null;}
 return {revenue:cos.revenue,count:cur.length,prevRevenue:prevCos.revenue,prevRange,cost:cos.cost,coverage:cos.coverage,fromPurchases:cos.fromPurchases,fromPortions:cos.fromPortions,fromCatalog:cos.fromCatalog,uncovered:cos.uncovered,uncoveredProducts:cos.uncoveredProducts,
  grossProfit:cos.revenue-cos.cost,prevGrossProfit:prevCos.revenue-prevCos.cost,expenses,prevExpenses,investments,prevInvestments,investors,losses:loss.value,lossUnits:loss.units,lossUncosted:loss.uncosted,prevLosses:prevLoss.value,result:cos.revenue-cos.cost-expenses-loss.value,prevResult:prevCos.revenue-prevCos.cost-prevExpenses-prevLoss.value,
  verifiedResult:verified===null||!months?null:cos.revenue-verified-expenses-loss.value,verifiedCost:verified,months,
  payments:a.entries.filter(e=>e.billId&&inRange(r,e.date)).reduce((n,e)=>n-e.amount,0),pending:a.bills.reduce((n,b)=>n+outstanding(a,b),0),
  purchasesTotal:purchases.reduce((n,p)=>n+p.total,0),purchasesCount:purchases.length};
}
