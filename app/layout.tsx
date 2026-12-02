import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'D’Neyla Manga · Punto de venta', description: 'Ventas, caja e inventario para D’Neyla Manga. Versión de prueba privada.', icons: {icon:'/favicon.svg'} };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="es"><body>{children}</body></html>; }
