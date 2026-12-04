import {vitrinaStats} from './vitrina';
import {openShift,type State} from './pos';
import {supplierDirectory} from './suppliers';
export type Role='comercial'|'administrativo';
export function canCommand(role:Role,type:string){return role==='administrativo'||['sale','open','close','order','order-status','product','stock-entry','import','purchase','supplier','customer'].includes(type);}
export function visibleState(state:State,role:Role):State{
 if(role==='administrativo')return state;
 const shift=openShift(state);
 return {vitrina:vitrinaStats(state),purchases:state.purchases??[],suppliers:supplierDirectory(state),customers:state.customers??[],receiptInfo:state.receiptInfo,products:state.products.map(({cost,...p})=>p),sales:state.sales.filter(s=>s.shiftId===shift?.id),shifts:shift?[shift]:[],movements:state.movements.filter(m=>m.shiftId===shift?.id),orders:state.orders.filter(o=>!['Cancelado','Entregado'].includes(o.status)),audit:[],processed:{}};
}
