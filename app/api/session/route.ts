import {authContext,session,hash,passwordHash,equal,cookie,cookieName} from '../../../lib/pos-auth';
export const dynamic='force-dynamic';
const json=(data:unknown,status=200,extra:Record<string,string>={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...extra}});
export async function POST(req:Request){
 if(req.headers.get('origin')!==new URL(req.url).origin)return json({error:'Origen no autorizado.'},403);
 try{const c=await authContext();if(!c)return json({error:'Primero inicia sesión con ChatGPT.'},401);
 const raw=await req.text();if(raw.length>4000)return json({error:'Solicitud inválida.'},400);const b=JSON.parse(raw);
 if(b.action==='logout'){const token=req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);if(token)await c.db.prepare('DELETE FROM pos_sessions WHERE token=? AND owner=?').bind(await hash(token),c.user.userId).run();return json({ok:true},200,{'Set-Cookie':cookie('',0)});}
 if(b.action==='password'){
 const s=await session(req,c);if(!s)return json({error:'Inicia sesión en el POS.'},401);
 if(typeof b.password!=='string'||b.password.length<12||b.password.length>128)return json({error:'Usa una clave entre 12 y 128 caracteres.'},400);
 const u=await c.db.prepare('SELECT salt,hash FROM pos_users WHERE owner=? AND username=?').bind(c.user.userId,s.username).first<{salt:string;hash:string}>();
 if(!u||typeof b.current!=='string'||!equal(await passwordHash(b.current,u.salt),u.hash))return json({error:'La clave actual no es correcta.'},400);
 if(b.current===b.password)return json({error:'La nueva clave debe ser diferente.'},400);
 const salt=crypto.randomUUID();await c.db.batch([c.db.prepare('UPDATE pos_users SET salt=?,hash=?,must_change=0 WHERE owner=? AND username=?').bind(salt,await passwordHash(b.password,salt),c.user.userId,s.username),c.db.prepare('DELETE FROM pos_sessions WHERE owner=? AND username=?').bind(c.user.userId,s.username)]);
 return json({ok:true},200,{'Set-Cookie':cookie('',0)});
 }
 const username=typeof b.username==='string'?b.username.toLowerCase().trim():'';
 if(!['comercial','administrativo'].includes(username)||typeof b.password!=='string'||b.password.length>128)return json({error:'Usuario o clave incorrectos.'},401);
 const now=Date.now();await c.db.prepare('INSERT INTO pos_login_attempts(owner,username,count,until_at) VALUES(?,?,1,?) ON CONFLICT(owner,username) DO UPDATE SET count=CASE WHEN until_at<? THEN 1 ELSE count+1 END,until_at=CASE WHEN until_at<? THEN excluded.until_at ELSE until_at END').bind(c.user.userId,username,now+900000,now,now).run();
 const attempt=await c.db.prepare('SELECT count FROM pos_login_attempts WHERE owner=? AND username=?').bind(c.user.userId,username).first<{count:number}>();
 if((attempt?.count||0)>5)return json({error:'Demasiados intentos. Espera 15 minutos.'},429);
 const u=await c.db.prepare('SELECT salt,hash,role,must_change FROM pos_users WHERE owner=? AND username=?').bind(c.user.userId,username).first<{salt:string;hash:string;role:string;must_change:number}>();
 if(!u||!equal(await passwordHash(b.password,u.salt),u.hash))return json({error:'Usuario o clave incorrectos.'},401);
 const token=crypto.randomUUID()+crypto.randomUUID();await c.db.batch([c.db.prepare('DELETE FROM pos_login_attempts WHERE owner=? AND username=?').bind(c.user.userId,username),c.db.prepare('DELETE FROM pos_sessions WHERE expires<?').bind(now),c.db.prepare('INSERT INTO pos_sessions(token,owner,username,expires) VALUES(?,?,?,?)').bind(await hash(token),c.user.userId,username,now+28800000)]);
 return json({ok:true,mustChange:!!u.must_change},200,{'Set-Cookie':cookie(token)});
 }catch{return json({error:'No se pudo completar el acceso. Intenta nuevamente.'},503);}
}
