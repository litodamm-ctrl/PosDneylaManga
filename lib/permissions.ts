import {vitrinaStats} from './vitrina';
import {openShift,type State} from './pos';
import {supplierDirectory} from './suppliers';
import {outstanding} from './admin';
import {recentClosings} from './shift-report';
export type Role='comercial'|'administrativo';
export function canCommand(role:Role,type:string){return role==='administrativo'||['sale','open','close','order','order-status','product','stock-entry','import','purchase','supplier','customer','stock-move','expense'].includes(type);}
export function visibleState(state:State,role:Role,now=new Date().toISOString()):State{
 if(role==='administrativo')return state;
 const shift=openShift(state);
 return {closingReports:recentClosings(state,now),vitrina:vitrinaStats(state),purchases:state.purchases??[],suppliers:supplierDirectory(state),customers:state.customers??[],receiptInfo:state.receiptInfo,stockMoves:(state.stockMoves??[]).slice(0,150),posExpenses:state.admin?(state.admin.bills.filter(b=>b.origin==='pos'&&!b.cancelled).slice(0,100).map(b=>({...b,pending:outstanding(state.admin!,b)}))):[],products:state.products.map(({cost,...p})=>p),sales:state.sales.filter(s=>s.shiftId===shift?.id),shifts:shift?[shift]:[],movements:state.movements.filter(m=>m.shiftId===shift?.id),orders:state.orders.filter(o=>!['Cancelado','Entregado'].includes(o.status)),audit:[],processed:{}};
}
