import {validateSnapshot} from '../../../lib/loggro';
import {getDb} from '../../../lib/db';
export const dynamic='force-dynamic';
function authorized(req:Request){const key=process.env.LOGGRO_IMPORT_KEY;return !!key&&key.length>=32&&req.headers.get('X-Import-Key')===key;}
export async function POST(req:Request){
 if(!authorized(req))return Response.json({error:'No autorizado.'},{status:401});
 try{
  const body=await req.text();if(body.length>1500000)return Response.json({error:'Archivo demasiado grande.'},{status:413});
  const s=validateSnapshot(JSON.parse(body));const db=await getDb();
  await db.query('INSERT INTO loggro_imports (batch_id,payload,imported_at) VALUES ($1,$2,$3) ON CONFLICT (batch_id) DO NOTHING',[s.batchId,JSON.stringify(s),new Date().toISOString()]);
  return Response.json({ok:true,batchId:s.batchId,summary:s.summary,issues:s.issues.length},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return Response.json({error:e instanceof Error?e.message:'Error al importar.'},{status:400});}
}
export async function GET(req:Request){
 if(!authorized(req))return Response.json({error:'No autorizado.'},{status:401});
 const db=await getDb();
 const row=await db.first<{payload:string}>('SELECT payload FROM loggro_imports ORDER BY imported_at DESC LIMIT 1');
 if(!row)return Response.json({imported:false});
 const s=validateSnapshot(JSON.parse(row.payload));return Response.json({imported:true,batchId:s.batchId,summary:s.summary,issues:s.issues,inventoryUnits:s.inventory.reduce((n,p)=>n+p.stock,0)},{headers:{'Cache-Control':'no-store'}});
}
