'use client';
import {useEffect,useRef,useState} from 'react';
import {Printer} from 'lucide-react';

export default function ReceiptPrint({label='Imprimir recibo',autoPrint=false,onPrint,controls=true}:{label?:string;autoPrint?:boolean;onPrint?:()=>void;controls?:boolean}={}){
 const [width,setWidth]=useState<80|58>(80);
 const printed=useRef(false);
 useEffect(()=>{try{if(localStorage.getItem('dneyla-receipt-width')==='58')setWidth(58);}catch{}},[]);
 useEffect(()=>{
  const receipt=document.getElementById('receipt');
  if(!receipt)return;
  receipt.classList.add('thermal-receipt');
  receipt.style.setProperty('--receipt-width',`${width}mm`);
  const style=document.createElement('style');
  document.head.appendChild(style);
  const prepare=()=>{
   // Explicit length pair: CSS does not accept “80mm auto”.
   const height=Math.max(60,Math.ceil(receipt.getBoundingClientRect().height*25.4/96)+3);
   style.textContent=`@page{size:${width}mm ${height}mm;margin:0}`;
  };
  prepare();
  // Al cerrar la caja la tirilla sale de una vez; el botón queda para reimprimir.
  const timer=autoPrint&&!printed.current?window.setTimeout(()=>{printed.current=true;prepare();onPrint?.();window.print();},400):0;
  const observer=new ResizeObserver(prepare);observer.observe(receipt);
  window.addEventListener('beforeprint',prepare);
  return()=>{window.clearTimeout(timer);observer.disconnect();window.removeEventListener('beforeprint',prepare);style.remove();receipt.classList.remove('thermal-receipt');receipt.style.removeProperty('--receipt-width');};
 },[width]); // eslint-disable-line react-hooks/exhaustive-deps
 // Sin controles (p. ej. mientras se confirma que salió la tirilla) sigue preparando la página para imprimir.
 if(!controls)return null;
 return <div className="receipt-print-controls"><label className="field"><span>Papel de la impresora POS</span><select value={width} onChange={e=>{const next=e.target.value==='58'?58:80;setWidth(next);try{localStorage.setItem('dneyla-receipt-width',String(next));}catch{}}}><option value="80">Rollo de 80 mm</option><option value="58">Rollo de 58 mm</option></select></label><p className="muted">En la ventana de impresión, elige tu impresora POS y el mismo ancho de rollo. Usa escala 100 %, sin márgenes ni encabezados o pies de página.</p><button className="primary full" onClick={()=>{onPrint?.();window.print();}}><Printer size={17}/>{label}</button></div>;
}
