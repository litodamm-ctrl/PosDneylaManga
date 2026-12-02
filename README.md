# D’Neyla Manga · POS

Punto de venta privado de D’Neyla Manga, hecho con Next.js, React y TypeScript, y desplegado en **Netlify** con base de datos Postgres. Sigue en modo de prueba y emite recibos internos. No es facturación electrónica.

## Funciones

- Catálogo de 105 referencias con las fotos disponibles en la web de D’Neyla.
- Vitrina «Más vendidos» y productos ingresados al inventario.
- Venta con efectivo, datáfono, transferencia o pagos combinados.
- Se permite inventario negativo, y las entradas posteriores ajustan el saldo.
- Compras de productos con ingreso al inventario.
- Apertura y cierre de caja con ventas por medio de pago, total, efectivo esperado y diferencia.
- Usuarios internos `comercial` y `administrativo`.
- Recibos térmicos de 80 mm o 58 mm.
- Pedidos, administración, exportaciones e importación Loggro.

## Publicar en Netlify

1. En Netlify, entra a **Add new project → Import an existing project → GitHub** y elige este repositorio. Netlify toma la configuración de `netlify.toml` (Next.js, Node 22), así que no hay que cambiar nada en la configuración de build.
2. En **Project configuration → Environment variables**, agrega:

   | Variable | Para qué sirve |
   |---|---|
   | `POS_CLAVE_COMERCIAL` | Clave temporal del usuario `comercial` |
   | `POS_CLAVE_ADMINISTRATIVO` | Clave temporal del usuario `administrativo` |
   | `LOGGRO_IMPORT_KEY` | *(Opcional)* Clave de 32 caracteres o más para la importación protegida de Loggro |

   Las claves temporales solo se usan para crear los usuarios la primera vez. En el primer ingreso, el POS obliga a cambiarlas por una clave personal de al menos 12 caracteres. Las variables nunca sobrescriben a un usuario que ya existe.

3. Haz deploy. Al detectar `@netlify/database`, Netlify crea la base de datos Postgres (**Netlify Database**) y aplica la migración de `netlify/database/migrations/` antes de publicar.
4. Abre el sitio, ingresa con `comercial` o `administrativo` y la clave temporal, y define la clave definitiva.

### Si tu cuenta de Netlify no tiene Netlify Database

Netlify Database requiere un plan por créditos. Si el deploy falla con `database feature not available for this account`, puedes usar cualquier otro Postgres, por ejemplo Supabase:

1. Crea un proyecto en Supabase y copia la cadena de conexión (**Connect → Transaction pooler**).
2. En Netlify, agrega la variable `DATABASE_URL` con esa cadena.
3. Quita `@netlify/database` del `package.json` (`npm uninstall @netlify/database`) y haz push.

Con `DATABASE_URL`, las tablas se crean solas la primera vez que el POS se conecta.

### Otras variables opcionales

- `POS_INITIAL_USERS`: alternativa a las claves en texto. Es un JSON con la clave ya cifrada; puede ser el mismo valor que tenía el sitio en ChatGPT Sites, o puedes generarlo con `npm run usuarios -- comercial=ClaveTemporal1 administrativo=ClaveTemporal2`.
- `POS_OWNER`: identificador de la caja (por defecto `dneyla-manga`). Cámbialo solo si quieres separar los datos de otra sede que use la misma base.

## Seguridad y datos

- El acceso es con los usuarios del POS: sesiones de 8 horas, claves cifradas con PBKDF2 y bloqueo de 15 minutos después de 5 intentos fallidos. La capa de login de ChatGPT ya no existe; si quieres una barrera adicional, activa la protección por contraseña del sitio en Netlify.
- **Los datos del sitio en ChatGPT Sites (ventas, inventario, usuarios) no se copian.** El POS en Netlify arranca con el catálogo inicial. Para cargar inventario puedes usar la importación de Loggro.
- Cada *deploy preview* de Netlify recibe una copia de la base de producción. Esas URLs pueden contener datos reales, así que no las compartas.
- No subas contraseñas, archivos `.env` ni cadenas de conexión al repositorio.

## Desarrollo local

Requisitos: Node.js 22.13 o superior.

```sh
npm install
# Opción A: con Netlify CLI (levanta un Postgres local)
netlify dev
netlify database migrations apply
# Opción B: con cualquier Postgres
DATABASE_URL=postgres://usuario:clave@localhost:5432/pos POS_CLAVE_COMERCIAL=temporal123 POS_CLAVE_ADMINISTRATIVO=temporal456 npm run dev
```

Comprobaciones:

```sh
npm run typecheck
npm test
npm run build
```

Para cambiar el esquema, crea una migración nueva en `netlify/database/migrations/` (con un número mayor) y actualiza `db/schema.ts`. No edites las migraciones que ya se aplicaron.

## Impresora POS

En el recibo, elige 80 mm o 58 mm. En el diálogo de impresión del navegador, selecciona la impresora térmica con el mismo ancho de papel, escala al 100 %, sin márgenes y sin encabezados ni pies de página. La web no puede elegir la impresora ni cambiar su controlador automáticamente, así que la impresión física debe probarse en el equipo del local.

## Operación

El estado de la caja se guarda en Postgres con control de revisiones y claves de idempotencia para evitar ventas duplicadas. El stock inicial del catálogo está pendiente de conteo, y hay que revisar los precios para Manga antes de usar el POS en operación.
