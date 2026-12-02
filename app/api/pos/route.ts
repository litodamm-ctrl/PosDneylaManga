import {initialMangaState as initialState} from '../../../lib/manga';
import {authContext,session,sameOrigin} from '../../../lib/pos-auth';
import {canCommand,visibleState} from '../../../lib/permissions';
import {  applyCommand, type State } from '../../../lib/pos';
import { z } from 'zod';
import {mergeSnapshot,validateSnapshot} from '../../../lib/loggro';
import {DatabaseNotConfiguredError,isDbError} from '../../../lib/db';
export const dynamic='force-dynamic';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
type StateRow={revision:number;payload:string};
export async function GET(req:Request){try{
 const c=await authContext();
 const login=await session(req,c);if(!login)return json({error:'Ingresa con tu usuario del POS.',posLogin:true},401);if(login.must_change)return json({error:'Cambia tu clave temporal.',mustChange:true},403);
 await c.db.query('INSERT INTO pos_state (user_id,revision,payload,updated_at) VALUES ($1,0,$2,$3) ON CONFLICT (user_id) DO NOTHING',[c.owner,JSON.stringify(initialState()),new Date().toISOString()]);
 let row=await c.db.first<StateRow>('SELECT revision,payload FROM pos_state WHERE user_id=$1',[c.owner]);
 if(!row)return json({error:'No se pudo cargar la caja.'},503);
 const current:State=JSON.parse(row.payload);
 if(!current.loggro){
  const imported=await c.db.first<{payload:string}>('SELECT payload FROM loggro_imports ORDER BY imported_at DESC LIMIT 1');
  if(imported){
   const updated=mergeSnapshot(current,validateSnapshot(JSON.parse(imported.payload)));
   await c.db.query('UPDATE pos_state SET payload=$1,revision=revision+1,updated_at=$2 WHERE user_id=$3 AND revision=$4',[JSON.stringify(updated),new Date().toISOString(),c.owner,row.revision]);
   row=await c.db.first<StateRow>('SELECT revision,payload FROM pos_state WHERE user_id=$1',[c.owner]);
   if(!row)return json({error:'No se pudo cargar la importación.'},503);
  }
 }
 return json({state:visibleState(JSON.parse(row.payload),login.role),revision:row.revision,user:login.username,role:login.role});
 }catch(e){console.error('POS GET failed',e);return json({error:e instanceof DatabaseNotConfiguredError?e.message:'No pudimos conectar con la caja. Vuelve a intentar.'},503);}}
export async function POST(req:Request){try{
 if(!sameOrigin(req,true))return json({error:'Origen no autorizado.'},403);
 const c=await authContext();
 const login=await session(req,c);if(!login||login.must_change)return json({error:'Inicia sesión y actualiza tu clave.',posLogin:true},401);
 const raw=await req.text();if(raw.length>300000)return json({error:'El archivo supera el tamaño permitido.'},413);
 const body=z.object({revision:z.number().int().min(0),requestId:z.string().uuid(),command:z.object({type:z.string()}).passthrough()}).parse(JSON.parse(raw));
 if(!canCommand(login.role,body.command.type))return json({error:'Esta operación requiere el usuario administrativo.'},403);
 const row=await c.db.first<StateRow>('SELECT revision,payload FROM pos_state WHERE user_id=$1',[c.owner]);
 if(!row)return json({error:'Primero carga el punto de venta.'},409);
 const state:State=JSON.parse(row.payload);
 if(state.processed[body.requestId])return json({state:visibleState(state,login.role),revision:row.revision,...state.processed[body.requestId]});
 if(row.revision!==body.revision)return json({error:'La caja cambió en otra pestaña. Actualizamos los datos; revisa y vuelve a intentar.',state:visibleState(state,login.role),revision:row.revision},409);
 const result=applyCommand(state,{...body.command,actor:login.username},body.requestId);
 const saved=await c.db.query('UPDATE pos_state SET payload=$1,revision=revision+1,updated_at=$2 WHERE user_id=$3 AND revision=$4',[JSON.stringify(result.state),new Date().toISOString(),c.owner,body.revision]);
 if(!saved.rowCount)return json({error:'Otro movimiento se guardó primero. Actualiza antes de reintentar.'},409);
 return json({state:visibleState(result.state,login.role),revision:body.revision+1,entityId:result.entityId});
 }catch(e){if(e instanceof z.ZodError)return json({error:'Revisa los campos: usa nombres completos, montos enteros positivos y cantidades válidas.'},400);if(e instanceof SyntaxError)return json({error:'Formato inválido.'},400);if(e instanceof DatabaseNotConfiguredError)return json({error:e.message},503);if(isDbError(e)){console.error('POS command failed',e);return json({error:'No pudimos conectar con la caja. Vuelve a intentar.'},503);}console.error('POS command failed',e);return json({error:e instanceof Error?e.message:'No pudimos guardar el cambio.'},400);}}
