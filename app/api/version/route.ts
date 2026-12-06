export const dynamic = 'force-dynamic';

/** Versión publicada del POS. También sirve para saber si hay conexión con el servidor. */
export function GET() {
  return Response.json({build: process.env.NEXT_PUBLIC_BUILD_ID ?? ''}, {headers: {'Cache-Control': 'no-store'}});
}
