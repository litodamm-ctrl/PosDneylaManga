import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';

export const metadata: Metadata = {
  title: 'D’Neyla · Punto de venta',
  description: 'Ventas, caja e inventario de D’Neyla Manga y Centro Histórico. Acceso privado.',
  applicationName: 'D’Neyla POS',
  icons: {icon: '/favicon.svg', apple: '/icons/apple-touch-icon.png'},
  appleWebApp: {capable: true, title: 'D’Neyla POS', statusBarStyle: 'default'},
  formatDetection: {telephone: false},
};

export const viewport: Viewport = { themeColor: '#a9526c' };

// Chrome avisa que el POS se puede instalar antes de que cargue la página: se guarda el aviso
// para el botón «Instalar app» (app/install-app.tsx).
const installPrompt = `window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__dneylaInstall=e;window.dispatchEvent(new Event('dneyla-install'));});
window.addEventListener('appinstalled',function(){window.__dneylaInstall=null;window.dispatchEvent(new Event('dneyla-install'));});`;

export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="es"><body>{children}<Script id="install-prompt" strategy="beforeInteractive">{installPrompt}</Script></body></html>;
}
