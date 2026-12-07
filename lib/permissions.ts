import {vitrinaStats} from './vitrina';
import {day,openShift,type State} from './pos';
import {supplierDirectory} from './suppliers';
import {outstanding} from './admin';
import {recentClosings} from './shift-report';
export type Role='comercial'|'administrativo';
// El cajero puede anular ('void') solo con la autorización de la persona a cargo: la valida /api/pos.
export function canCommand(role:Role,type:string){return role==='administrativo'||['sale','open','close','void','order','order-status','product','stock-entry','import','purchase','supplier','customer','stock-move','expense'].includes(type);}
/** Quién puede autorizar una anulación del cajero: un administrativo activo de esa sede o uno general. */
export function canAuthorizeVoid(user:{rol:Role;sede:string|null;activo:boolean},sede:string){return user.activo&&user.rol==='administrativo'&&(!user.sede||user.sede===sede);}
export function visibleState(state:State,role:Role,now=new Date().toISOString()):State{
 if(role==='administrativo')return state;
 const shift=openShift(state),today=day(now);
 // El cajero revisa las facturas del turno abierto y las del día (también las de turnos ya cerrados hoy).
 return {closingReports:recentClosings(state,now),vitrina:vitrinaStats(state),purchases:state.purchases??[],suppliers:supplierDirectory(state),customers:state.customers??[],receiptInfo:state.receiptInfo,stockMoves:(state.stockMoves??[]).slice(0,150),posExpenses:state.admin?(state.admin.bills.filter(b=>b.origin==='pos'&&!b.cancelled).slice(0,100).map(b=>({...b,pending:outstanding(state.admin!,b)}))):[],products:state.products.map(({cost,...p})=>p),sales:state.sales.filter(s=>s.shiftId===shift?.id||day(s.date)===today),shifts:shift?[shift]:[],movements:state.movements.filter(m=>m.shiftId===shift?.id),orders:state.orders.filter(o=>!['Cancelado','Entregado'].includes(o.status)),audit:[],processed:{}};
}
