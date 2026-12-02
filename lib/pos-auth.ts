import {env} from 'cloudflare:workers';
import {getChatGPTUser} from '../app/chatgpt-auth';
import type {Role} from './permissions';
export const cookieName='__Host-dneyla-pos';
export const cookie=(token:string,age=28800)=>`${cookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
export async function hash(text:string){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('');}
export async function passwordHash(password:string,salt:string){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);return [...new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256))].map(v=>v.toString(16).padStart(2,'0')).join('');}
export function equal(a:string,b:string){let d=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0;}
export async function authContext(){
 const user=await getChatGPTUser();if(!user||!env.DB)return null;
 const db=env.DB;
 const config=(env as unknown as Record<string,string>).POS_INITIAL_USERS;
 if(config){for(const u of JSON.parse(config) as {username:string;role:Role;salt:string;hash:string}[])await db.prepare('INSERT OR IGNORE INTO pos_users(owner,username,role,salt,hash) VALUES(?,?,?,?,?)').bind(user.userId,u.username,u.role,u.salt,u.hash).run();}
 return {user,db};
}
export async function session(req:Request,c:NonNullable<Awaited<ReturnType<typeof authContext>>>){
 const token=req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
 if(!token)return null;
 return c.db.prepare('SELECT u.username,u.role,u.must_change FROM pos_sessions s JOIN pos_users u ON u.owner=s.owner AND u.username=s.username WHERE s.token=? AND s.owner=? AND s.expires>?').bind(await hash(token),c.user.userId,Date.now()).first<{username:string;role:Role;must_change:number}>();
}
