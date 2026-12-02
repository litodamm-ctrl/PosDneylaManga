import {authContext,session,hash,passwordHash,equal,cookie,sessionToken,sameOrigin,USERNAMES} from '../../../lib/pos-auth';
import {DatabaseNotConfiguredError,transaction} from '../../../lib/db';
export const dynamic='force-dynamic';
const json=(data:unknown,status=200,extra:Record<string,string>={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...extra}});
export async function POST(req:Request){
 if(!sameOrigin(req))return json({error:'Origen no autorizado.'},403);
 try{const c=await authContext();
 const raw=await req.text();if(raw.length>4000)return json({error:'Solicitud inválida.'},400);const b=JSON.parse(raw);
 if(b.action==='logout'){const token=sessionToken(req);if(token)await c.db.query('DELETE FROM pos_sessions WHERE token=$1 AND owner=$2',[await hash(token),c.owner]);return json({ok:true},200,{'Set-Cookie':cookie('',0)});}
 if(b.action==='password'){
 const s=await session(req,c);if(!s)return json({error:'Inicia sesión en el POS.'},401);
 if(typeof b.password!=='string'||b.password.length<12||b.password.length>128)return json({error:'Usa una clave entre 12 y 128 caracteres.'},400);
 const u=await c.db.first<{salt:string;hash:string}>('SELECT salt,hash FROM pos_users WHERE owner=$1 AND username=$2',[c.owner,s.username]);
 if(!u||typeof b.current!=='string'||!equal(await passwordHash(b.current,u.salt),u.hash))return json({error:'La clave actual no es correcta.'},400);
 if(b.current===b.password)return json({error:'La nueva clave debe ser diferente.'},400);
 const salt=crypto.randomUUID(),newHash=await passwordHash(b.password,salt);
 await transaction(async db=>{await db.query('UPDATE pos_users SET salt=$1,hash=$2,must_change=0 WHERE owner=$3 AND username=$4',[salt,newHash,c.owner,s.username]);await db.query('DELETE FROM pos_sessions WHERE owner=$1 AND username=$2',[c.owner,s.username]);});
 return json({ok:true},200,{'Set-Cookie':cookie('',0)});
 }
 const username=typeof b.username==='string'?b.username.toLowerCase().trim():'';
 if(!(USERNAMES as readonly string[]).includes(username)||typeof b.password!=='string'||b.password.length>128)return json({error:'Usuario o clave incorrectos.'},401);
 const now=Date.now();await c.db.query('INSERT INTO pos_login_attempts AS a (owner,username,count,until_at) VALUES($1,$2,1,$3) ON CONFLICT (owner,username) DO UPDATE SET count=CASE WHEN a.until_at<$4 THEN 1 ELSE a.count+1 END,until_at=CASE WHEN a.until_at<$4 THEN EXCLUDED.until_at ELSE a.until_at END',[c.owner,username,now+900000,now]);
 const attempt=await c.db.first<{count:number}>('SELECT count FROM pos_login_attempts WHERE owner=$1 AND username=$2',[c.owner,username]);
 if((attempt?.count||0)>5)return json({error:'Demasiados intentos. Espera 15 minutos.'},429);
 const u=await c.db.first<{salt:string;hash:string;role:string;must_change:number}>('SELECT salt,hash,role,must_change FROM pos_users WHERE owner=$1 AND username=$2',[c.owner,username]);
 if(!u){const any=await c.db.first('SELECT 1 FROM pos_users WHERE owner=$1 LIMIT 1',[c.owner]);if(!any)return json({error:'Aún no hay usuarios del POS. Configura POS_CLAVE_COMERCIAL y POS_CLAVE_ADMINISTRATIVO en Netlify.'},503);}
 if(!u||!equal(await passwordHash(b.password,u.salt),u.hash))return json({error:'Usuario o clave incorrectos.'},401);
 const token=crypto.randomUUID()+crypto.randomUUID(),tokenHash=await hash(token);
 await transaction(async db=>{await db.query('DELETE FROM pos_login_attempts WHERE owner=$1 AND username=$2',[c.owner,username]);await db.query('DELETE FROM pos_sessions WHERE expires<$1',[now]);await db.query('INSERT INTO pos_sessions(token,owner,username,expires) VALUES($1,$2,$3,$4)',[tokenHash,c.owner,username,now+28800000]);});
 return json({ok:true,mustChange:!!u.must_change},200,{'Set-Cookie':cookie(token)});
 }catch(e){if(e instanceof DatabaseNotConfiguredError)return json({error:e.message},503);console.error('POS session failed',e);return json({error:'No se pudo completar el acceso. Intenta nuevamente.'},503);}
}
