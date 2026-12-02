import { productSchema, type Product } from './pos';
export function parseCsv(text:string):string[][] {
 const src=text.replace(/^\uFEFF/,'');const first=src.split(/\r?\n/)[0];const delimiter=first.includes(';')?';':',';
 const rows:string[][]=[];let row:string[]=[],cell='',quote=false;
 for(let i=0;i<src.length;i++){const c=src[i];if(c==='"'){if(quote&&src[i+1]==='"'){cell+='"';i++;}else quote=!quote;}else if(c===delimiter&&!quote){row.push(cell.trim());cell='';}else if((c==='\n'||c==='\r')&&!quote){if(c==='\r'&&src[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=c;}
 if(quote)throw new Error('Hay una comilla sin cerrar en el CSV.');row.push(cell.trim());if(row.some(Boolean))rows.push(row);return rows;
}
export function readProducts(text:string):Omit<Product,'id'>[]{
 const [head,...rows]=parseCsv(text);if(!head||!rows.length)throw new Error('El archivo está vacío.');if(rows.length>500)throw new Error('Importa hasta 500 productos por archivo.');
 const headers=head.map(x=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());const required=['codigo','nombre','categoria','precio','existencias'];if(required.some(x=>!headers.includes(x)))throw new Error('Usa las columnas: codigo, nombre, categoria, precio, existencias.');
 const seen=new Set<string>();return rows.map((r,i)=>{const get=(k:string)=>r[headers.indexOf(k)]??'';for(const key of ['precio','existencias'])if(!/^\d+$/.test(get(key)))throw new Error(`Fila ${i+2}: ${key} debe ser entero, sin puntos ni símbolos.`);const p=productSchema.omit({id:true}).safeParse({code:get('codigo'),name:get('nombre'),category:get('categoria'),price:Number(get('precio')),stock:Number(get('existencias')),min:5,active:true});if(!p.success)throw new Error(`Revisa los datos de la fila ${i+2}.`);if(seen.has(p.data.code.toLowerCase()))throw new Error(`Código repetido: ${p.data.code}.`);seen.add(p.data.code.toLowerCase());return p.data;});
}
export function csvText(rows:(string|number)[][]){return '\uFEFF'+rows.map(r=>r.map(c=>{let v=String(c);if(typeof c==='string'&&/^[=+@\-\t\r]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"';}).join(';')).join('\r\n');}
