# D’Neyla Manga · POS

Código fuente del POS privado de Manga, desarrollado con React, TypeScript, Vinext y Cloudflare D1 en ChatGPT Sites. Sigue en modo de prueba y emite recibos internos; no es facturación electrónica.

## Funciones

- Catálogo de 105 referencias con fotos disponibles de la web de D’Neyla.
- Vitrina «Más vendidos» y productos ingresados al inventario.
- Venta con efectivo, datáfono, transferencia y pagos combinados.
- Inventario negativo permitido y entradas posteriores para ajustar el saldo.
- Compras de productos e ingreso al inventario.
- Apertura y cierre de caja con ventas por medio de pago, total, efectivo esperado y diferencia.
- Usuarios internos comercial y administrativo, además del acceso privado de ChatGPT.
- Recibos térmicos de 80 mm o 58 mm, con altura calculada según su contenido. La preferencia de ancho se recuerda en el navegador.
- Pedidos, administración, exportaciones e importación Loggro.

## Subir a GitHub

1. Descomprime el ZIP.
2. Crea un repositorio, preferiblemente privado.
3. Sube el contenido completo de la carpeta, incluidos `.gitignore` y `.openai/hosting.json`.
4. No subas contraseñas, archivos `.env`, `.dev.vars`, bases de datos ni `node_modules`.

GitHub almacena el código. **Subirlo a GitHub no despliega la aplicación ni copia los clientes, ventas, facturas de compra, inventarios actuales o usuarios de la base de datos.** Estos datos permanecen en D1 del sitio publicado. El JSON del catálogo incluido es la plantilla inicial, no el inventario actual.

No es un sitio estático para GitHub Pages. El proyecto usa funciones de servidor, autenticación de ChatGPT Sites y D1. Para alojarlo fuera de Sites se debe configurar el entorno de Cloudflare y adaptar la autenticación y los enlaces de despliegue. No se incluyen credenciales ni una base de datos exportada.

## Desarrollo

Requisitos: Node.js >=22.13 y pnpm 11.25.0 (versiones declaradas en package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Los accesos protegidos necesitan la configuración de identidad y base de datos del entorno. La configuración de desarrollo no constituye autenticación de producción.

```sh
pnpm exec tsc --noEmit
pnpm build
```

Las migraciones están en `drizzle/`. En Sites se aplican al publicar. La variable secreta `POS_INITIAL_USERS` configura usuarios iniciales con hashes en el servidor; no contiene contraseñas en este repositorio. `LOGGRO_IMPORT_KEY` es necesaria solo para la importación protegida. No desactives los controles de autenticación al trasladar el proyecto.

## Impresora POS

En el recibo selecciona 80 mm o 58 mm. En el diálogo del navegador selecciona la impresora térmica, el mismo ancho de papel, escala 100 %, sin márgenes ni encabezados/pies de página. La web no puede seleccionar la impresora ni cambiar su controlador automáticamente. La impresión física depende del controlador y requiere una prueba en el equipo del local.

## Datos y operación

La aplicación guarda el estado en D1 mediante revisión de concurrencia y claves de idempotencia para evitar duplicados. El sitio de Manga tiene datos separados de Centro. Conserva copias verificadas antes de migrar de entorno. El stock inicial del catálogo está pendiente de conteo; los precios deben revisarse para Manga antes del uso operativo.
