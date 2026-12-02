import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'D’Neyla · Punto de venta', description: 'Ventas, caja e inventario de D’Neyla Manga y Centro Histórico. Versión de prueba privada.', icons: {icon:'/favicon.svg'} };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="es"><body>{children}</body></html>; }
