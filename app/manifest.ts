import type {MetadataRoute} from 'next';

// Manifiesto de la app web: permite instalar el POS desde Chrome (ventana propia, ícono en el escritorio o la barra de tareas).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'D’Neyla · Punto de venta',
    short_name: 'D’Neyla POS',
    description: 'Ventas, caja e inventario de D’Neyla Manga y Centro Histórico.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#f7f6f3',
    theme_color: '#a9526c',
    lang: 'es-CO',
    dir: 'ltr',
    categories: ['business', 'productivity'],
    icons: [
      {src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any'},
      {src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any'},
      {src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
    ],
  };
}
