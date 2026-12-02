import {initialMangaState as initialState} from '../../../lib/manga';
import { env } from 'cloudflare:workers';
import {authContext,session} from '../../../lib/pos-auth';
import {canCommand,visibleState} from '../../../lib/permissions';
import {  applyCommand, type State } from '../../../lib/pos';
import { z } from 'zod';
import {mergeSnapshot,validateSnapshot} from '../../../lib/loggro';
export const dynamic='force-dynamic';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(req:Request){try{
 const c=await authContext();if(!c)return json({error:'Inicia sesión para abrir tu punto de venta.'},401);
 const login=await session(req,c);if(!login)return json({error:'Ingresa con tu usuario del POS.',posLogin:true},401);if(login.must_change)return json({error:'Cambia tu clave temporal.',mustChange:true},403);
 await c.db.prepare('INSERT OR IGNORE INTO pos_state (user_id,revision,payload,updated_at) VALUES (?,0,?,?)').bind(c.user.userId,JSON.stringify(initialState()),new Date().toISOString()).run();
 let row=await c.db.prepare('SELECT revision,payload FROM pos_state WHERE user_id=?').bind(c.user.userId).first<{revision:number;payload:string}>();
 if(!row)return json({error:'No se pudo cargar la caja.'},503);
 const current:State=JSON.parse(row.payload);
 if(!current.loggro){
  const imported=await c.db.prepare('SELECT payload FROM loggro_imports ORDER BY imported_at DESC LIMIT 1').first<{payload:string}>();
  if(imported){
   const updated=mergeSnapshot(current,validateSnapshot(JSON.parse(imported.payload)));
   await c.db.prepare('UPDATE pos_state SET payload=?,revision=revision+1,updated_at=? WHERE user_id=? AND revision=?').bind(JSON.stringify(updated),new Date().toISOString(),c.user.userId,row.revision).run();
   row=await c.db.prepare('SELECT revision,payload FROM pos_state WHERE user_id=?').bind(c.user.userId).first<{revision:number;payload:string}>();
   if(!row)return json({error:'No se pudo cargar la importación.'},503);
  }
 }
 return json({state:visibleState(JSON.parse(row.payload),login.role),revision:row.revision,user:login.username,role:login.role});
 }catch(e){console.error('POS GET failed',e);return json({error:'No pudimos conectar con la caja. Vuelve a intentar.'},503);}}
export async function POST(req:Request){try{
 const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return json({error:'Origen no autorizado.'},403);
 const c=await authContext();if(!c)return json({error:'Tu sesión terminó. Vuelve a iniciar sesión.'},401);
 const login=await session(req,c);if(!login||login.must_change)return json({error:'Inicia sesión y actualiza tu clave.',posLogin:true},401);
 const raw=await req.text();if(raw.length>300000)return json({error:'El archivo supera el tamaño permitido.'},413);
 const body=z.object({revision:z.number().int().min(0),requestId:z.string().uuid(),command:z.object({type:z.string()}).passthrough()}).parse(JSON.parse(raw));
 if(!canCommand(login.role,body.command.type))return json({error:'Esta operación requiere el usuario administrativo.'},403);
 const row=await c.db.prepare('SELECT revision,payload FROM pos_state WHERE user_id=?').bind(c.user.userId).first<{revision:number;payload:string}>();
 if(!row)return json({error:'Primero carga el punto de venta.'},409);
 const state:State=JSON.parse(row.payload);
 if(state.processed[body.requestId])return json({state:visibleState(state,login.role),revision:row.revision,...state.processed[body.requestId]});
 if(row.revision!==body.revision)return json({error:'La caja cambió en otra pestaña. Actualizamos los datos; revisa y vuelve a intentar.',state:visibleState(state,login.role),revision:row.revision},409);
 const result=applyCommand(state,{...body.command,actor:login.username},body.requestId);
 const saved=await c.db.prepare('UPDATE pos_state SET payload=?,revision=revision+1,updated_at=? WHERE user_id=? AND revision=?').bind(JSON.stringify(result.state),new Date().toISOString(),c.user.userId,body.revision).run();
 if(!saved.meta.changes)return json({error:'Otro movimiento se guardó primero. Actualiza antes de reintentar.'},409);
 return json({state:visibleState(result.state,login.role),revision:body.revision+1,entityId:result.entityId});
 }catch(e){if(e instanceof z.ZodError)return json({error:'Revisa los campos: usa nombres completos, montos enteros positivos y cantidades válidas.'},400);if(e instanceof SyntaxError)return json({error:'Formato inválido.'},400);console.error('POS command failed',e);return json({error:e instanceof Error?e.message:'No pudimos guardar el cambio.'},400);}}
