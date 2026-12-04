# D’Neyla · POS (Manga y Centro Histórico)

Punto de venta privado de D’Neyla para sus dos sedes. Está hecho con Next.js, React y TypeScript, se publica en **Netlify** y guarda los datos y las claves en **Supabase**. Sigue en modo de prueba y emite recibos internos. No es facturación electrónica.

## Funciones

- Dos sedes, **Manga** y **Centro Histórico**, cada una con su propia caja, inventario, ventas, compras y pedidos.
- Usuario comercial por sede: solo ve y opera su sede.
- Usuario administrativo: cambia de sede desde el menú lateral («Ver sede») y revisa y opera las dos.
- Catálogo de 105 referencias con las fotos disponibles en la web de D’Neyla.
- Venta con efectivo, datáfono, transferencia o pagos combinados. Apertura y cierre de caja con diferencia de efectivo.
- Compras con ingreso al inventario, pedidos, administración, exportaciones e importación de Loggro.
- Recibos térmicos de 80 mm o 58 mm.

## Puesta en marcha

### 1. Supabase

1. Crea un proyecto en Supabase (puede ser uno nuevo, por ejemplo «dneyla-pos») o usa uno existente. Las tablas del POS empiezan por `pos_` y quedan protegidas con RLS.
2. Abre **SQL Editor → New query**, pega el contenido de [`supabase/schema.sql`](supabase/schema.sql) y dale **Run**.
3. En otra consulta, crea los usuarios. Con `null` en la clave, Supabase genera una clave temporal y la muestra en el resultado. También puedes escribir tu propia clave temporal, de al menos 12 caracteres:

   ```sql
   select pos_admin.crear_usuario('manga',          null, 'comercial', 'manga')
   union all select pos_admin.crear_usuario('centro',         null, 'comercial', 'centro')
   union all select pos_admin.crear_usuario('administrativo', null, 'administrativo');
   ```

   Los usuarios aparecen en **Authentication → Users**, y su rol y sede en la tabla `pos_usuarios`. En el primer ingreso, cada persona debe cambiar la clave temporal por una propia.

### 2. Netlify

1. Entra a **Add new project → Import an existing project → GitHub** y elige este repositorio. Netlify toma la configuración de `netlify.toml`.
2. En **Project configuration → Environment variables**, agrega:

   | Variable | Dónde se encuentra en Supabase |
   |---|---|
   | `SUPABASE_URL` | Project Settings → API → Project URL |
   | `SUPABASE_SECRET_KEY` | Project Settings → API Keys → **Secret keys** (`sb_secret_…`). Márcala como secreta. Si el proyecto solo tiene las claves antiguas, dale a «Create new API keys»: la `service_role` deja de funcionar a finales de 2026. |
   | `LOGGRO_IMPORT_KEY` | *(Opcional)* Una clave tuya de 32 caracteres o más para la importación protegida de Loggro |

3. Haz deploy, entra con `manga`, `centro` o `administrativo` y la clave temporal, y define la clave definitiva.

La clave secreta de Supabase solo la usa el servidor (las funciones de Netlify) y nunca llega al navegador.

## Administrar usuarios

Desde el POS: entra con el usuario **administrativo general** (sin sede) → **Configuración → Usuarios del POS**. Ahí se crean usuarios (comercial de una sede, administrativo de una sede o administrativo general), se restablece la clave temporal y se activa o desactiva el acceso. La clave temporal se muestra una sola vez y se pide cambiarla al entrar.

Un administrativo con sede (por ejemplo `angel`, solo Manga) ve la administración de esa sede y no puede ver la otra ni administrar usuarios.

También se puede hacer en Supabase:


| Para… | Haz esto |
|---|---|
| Agregar un empleado | `select pos_admin.crear_usuario('nombre', null, 'comercial', 'manga');` (la clave temporal sale en el resultado) |
| Restablecer una clave olvidada | `select pos_admin.restablecer_clave('manga', 'ClaveTemporalNueva1');` |
| Bloquear el acceso a alguien | Table Editor → `pos_usuarios` → `activo` = false |
| Cambiar a alguien de sede | Table Editor → `pos_usuarios` → `sede` (`manga` o `centro`) |
| Dar acceso a las dos sedes | `rol` = `administrativo` y `sede` vacía |

El usuario también puede entrar con su correo. Si no se da uno, `crear_usuario` usa `<usuario>@pos.dneyla.local`, que no envía correos. Las funciones de `pos_admin` solo se pueden ejecutar desde el SQL Editor y no están expuestas en la API.

## Copia de Loggro (Centro Histórico)

En **Configuración → Copia de Loggro**, el administrativo carga primero la copia principal (catálogo, existencias y ventas) y luego los complementos (`"kind": "complemento"`): clientes, proveedores, gastos, cuadres de caja, detalle de productos por factura, compras y movimientos de inventario. Cada sección de un complemento reemplaza la anterior de su tipo; nada mueve la caja ni las existencias actuales. Los gastos quedan en Administración como pagados en Loggro.

## Seguridad y datos

- Las claves viven en Supabase Auth. El POS abre su propia sesión de 8 horas en una cookie HttpOnly y bloquea durante 15 minutos después de 5 intentos fallidos.
- Las tablas `pos_*` tienen RLS sin políticas, así que la clave pública de Supabase (publishable o anon) no puede leerlas.
- **Los datos del sitio en ChatGPT Sites no se copian.** Cada sede arranca con el catálogo inicial. Para cargar la información de Loggro de una sede, envía el archivo a `/api/import-loggro?sede=manga` o `?sede=centro`, con el encabezado `X-Import-Key`.
- No subas claves ni archivos `.env` al repositorio.

## Desarrollo local

Requisitos: Node.js 22.13 o superior y un proyecto de Supabase con `supabase/schema.sql` ya aplicado.

```sh
npm install
SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SECRET_KEY=sb_secret_... npm run dev
```

Comprobaciones:

```sh
npm run typecheck
npm test
npm run build
```

## Impresora POS

El comprobante impreso sigue el formato de la factura de Loggro (negocio, NIT/Doc, dirección, teléfono, web, fecha, cliente, medio y forma de pago, vendedor, productos y valor a pagar). Sus datos se editan por sede en **Configuración → Datos del recibo** (solo el administrativo); por defecto Centro usa los de Sary y Manga los del RUT de Angel.

En el recibo, elige 80 mm o 58 mm. En el diálogo de impresión del navegador, selecciona la impresora térmica con el mismo ancho de papel, escala al 100 %, sin márgenes y sin encabezados ni pies de página. La impresión física debe probarse en el equipo de cada sede.

## Operación

El estado de cada caja se guarda en Supabase con control de revisiones y claves de idempotencia para evitar ventas duplicadas. El stock inicial del catálogo está pendiente de conteo, y hay que revisar los precios de cada sede antes de operar.
