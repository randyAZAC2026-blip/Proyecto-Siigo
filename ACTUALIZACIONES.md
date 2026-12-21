# Actualizaciones — Natillera App

## Diciembre 2026 · Proyección al cierre, moras y rifas atrasadas, utilidades por préstamo

> **Mora:** en el cierre 2025-26 **no se cobra** (la de $1.000 por día es regla del ciclo 2027).

**Motor único de cálculo:** `natillera-app/src/lib/natillera/motorLiquidacion.js`.
Lo usan el modo Supabase y el backend Express, así que las cifras salen
iguales en ambos.

1. **Mora** ($1.000 por día) **apagada en el cierre 2025-26**: es regla del ciclo 2027. El motor la sabe calcular
   y se activa a propósito.
   - Ahorro: el mes M se paga del **1 al 5 del mes M+1** (diciembre → 1 al 5 de enero).
   - Intereses: cada préstamo vence el mismo día del mes de su desembolso.
   - Para activarla: `VITE_NAT_MORA_HABILITADA=true` (Supabase) o `MORA_HABILITADA=true` (backend).
2. **Informe nuevo "Moras y rifas atrasadas"** (menú Informes): por cada socio muestra las
   cuotas de ahorro e intereses vencidos, la mora y las boletas de rifa sin pagar. Tiene un detalle
   desplegable, exportación a Excel y un mensaje de cobro por WhatsApp.
3. **Las boletas de rifa sin pagar se descuentan** en la liquidación: Liquidación, Mi liquidación y el
   simulador. Solo cuentan las boletas cuyo evento ya pasó.
   - Las boletas de un referido se cargan al socio que lo refirió.
4. **Simulador → Proyección al cierre** (por defecto, 30-nov-2027):
   - suma las cuotas que faltan y los intereses que van a vencer, con el saldo actual de cada préstamo;
   - aplica el % de lo atrasado que se espera recuperar;
   - lo que no se recupera sigue sumando mora;
   - muestra el neto de hoy, el neto al cierre y la diferencia.
5. **Reparto de utilidad según lo que presta cada uno:** dos modos nuevos, "Por intereses pagados" y
   "Mixto ahorro + préstamos" (con % ajustable). La suma repartida cuadra al peso.

**Paso en Supabase (una vez):** correr `scripts/natillera-migracion/supabase-boletas-socio.sql`.
Así cada socio puede leer las rifas y su "Mi liquidación" descuenta las boletas igual que la del
administrador.

---

Resumen de los cambios aplicados en la rama
`claude/natillera-monthly-payments-f1kdo8`.

---

## 1. Mora desactivada por defecto

La regla de mora ($500/día por atraso) queda **apagada** hasta que se
active explícitamente.

- Nueva variable de entorno del backend: **`MORA_HABILITADA`**
  - `MORA_HABILITADA=false` (default) → todas las moras salen en **$0**.
  - `MORA_HABILITADA=true` → activa el cobro.
- En **Mora ahorros** y **Mora intereses** aparece un banner amarillo
  ⚠️ *"Regla de mora DESACTIVADA. No se cobra mora en este momento."*
- La liquidación no descuenta mora mientras la regla esté apagada.

**Cómo reactivarla:**

```powershell
$env:MORA_HABILITADA="true"; pnpm dev  # temporal
```

O ponerla en el `.env` del backend de forma permanente.

---

## 2. Panel principal más limpio

- Se quitó la grilla de **"Módulos"** del Panel — ya no duplicaba lo
  que ya está en el menú lateral.
- El Panel ahora solo muestra los **KPIs del ciclo actual**.
- La navegación entre módulos se hace desde el menú lateral izquierdo.

---

## 3. Módulo único de Préstamos

Antes había dos vistas separadas (`Préstamos activos` + `Matriz de
préstamos`). Ahora hay **una sola pantalla**: **Préstamos**.

**Estructura:**

1. **5 indicadores generales** arriba (tiles):
   Total prestado · Saldo capital pendiente · Intereses cobrados ·
   Mora pendiente · Socios con préstamo.
2. **Filtros:** buscador por socio + ordenamiento (por saldo, por
   mora, por nombre).
3. **Tabla principal** — **una fila por socio** con los totales
   acumulados de todos sus préstamos:
   - Columnas: Socio · Préstamos (nº) · Capital inicial · Saldo
     capital · Int. pagados · Mora pendiente · Deuda total · Estado.
   - Estados: **Al día** (verde) · **En mora** (rojo) · **Cancelado**
     (gris).
4. **Fila desplegable** (clic en cualquier socio):
   - Sub-tabla con **los préstamos individuales** (solo si tiene más
     de uno; para casos como Randy con varios préstamos).
   - **Matriz mensual** del socio: mes × (abono capital + intereses +
     total).
   - **Vencimientos de intereses** por cada préstamo con su estado.

**Matriz de préstamos:** se removió el modo "Abono + Intereses". Ahora
solo alterna entre **"Solo capital"** y **"Solo intereses"** (modo por
defecto: capital).

---

## 4. Módulo único de Banco

Antes había `Conciliación` + `Extracto detallado` en el menú. Ahora
hay **una sola pantalla**: **Banco** (solo Bancolombia).

**Estructura:**

1. **4 tiles arriba** con el resumen de Bancolombia:
   Movimientos · Ingresos totales · Egresos totales · Ingresos
   natillera.
2. **Filtros:** Origen · Conciliado · Desde · Hasta · Buscar. (Ya no
   hay selector de banco.)
3. **Tabla de movimientos** (5 columnas): Fecha · Descripción · Socio
   · Monto · Origen.
   - Se quitó la columna **"Conciliado"** (los botones de
     vincular/desvincular).
   - Se quitó la columna **"Banco"** (siempre es Bancolombia).
4. **Acciones:** *Agregar movimiento* · *Importar extracto* ·
   *Actualizar* · *Volver*.
5. **Registrar pago:** sigue funcionando **haciendo clic en el
   monto** de cualquier movimiento.

**Nequi** ya no aparece en la lista — el filtro fuerza siempre
Bancolombia. Sigue existiendo en la BD por si algún día se reactiva.

---

## 5. Menú lateral reorganizado

**Antes:**

```txt
INICIO      → Panel
SOCIOS      → Socios y aportes, Estado de cuenta
AHORROS     → Matriz de ahorros, Control de pagos, Mora ahorros
PRÉSTAMOS   → Préstamos activos, Matriz de préstamos, Mora intereses,
              Liquidación, Simulador cierre
BANCO       → Conciliación, Extracto detallado
OTROS       → Local (offline)
```

**Ahora:**

```txt
INICIO      → Panel, Banco
SOCIOS      → Socios y aportes, Estado de cuenta
AHORROS     → Matriz de ahorros, Control de pagos, Mora ahorros
PRÉSTAMOS   → Préstamos, Mora intereses, Liquidación, Simulador cierre
OTROS       → Local (offline)
```

- **Banco** subió al grupo `Inicio` para acceso rápido.
- Los dos módulos duplicados (`Préstamos activos` y `Matriz de
  préstamos`) se unificaron en **Préstamos**.
- Los dos módulos duplicados (`Conciliación` y `Extracto detallado`)
  se unificaron en **Banco**.
- El grupo `BANCO` como cabecera separada desapareció.

---

## 6. Soporte para leer de Supabase

La app puede alternar entre el backend Express local y Supabase con
solo cambiar una variable.

**Variables en `natillera-app/.env.local`:**

```env
# Elige la fuente de datos
VITE_NAT_DATA_SOURCE=supabase    # o "express"

# Solo si es "express"
VITE_NAT_API=http://localhost:4000

# Solo si es "supabase" (usa la ANON key, nunca la service_role)
VITE_SUPABASE_URL=https://xxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
```

**Modo `express`:** usa `natillera-backend` en `http://localhost:4000`
(hay que arrancarlo con `pnpm dev` en `natillera-backend`).

**Modo `supabase`:** el frontend habla directamente con Supabase — **no
se necesita arrancar el backend**. Requiere:

- Que las 8 tablas estén migradas a Supabase (ya hecho).
- Que las 7 vistas SQL estén creadas
  (`scripts/natillera-migracion/supabase-vistas.sql`).
- Que RLS permita lectura anónima y escritura de transacciones y
  movimientos bancarios (mismo archivo).

**Endpoints portados a Supabase:** todos los de lectura (panel,
socios, matrices, préstamos, liquidación, banco, mora) y los de
escritura básicos (registrar pago, desglose, movimiento manual,
vincular/desvincular).

**Aún no portados** (usar modo `express` para estos):

- **Simulador de liquidación** (cálculo complejo).
- **Importar extracto masivo** desde Excel (requiere lógica de
  deduplicación server-side).

---

## 7. Natillera en el celular: acceso por socio (cédula + PIN)

Cada socio entra desde su celular con **cédula + PIN** y ve **solo lo
suyo**: Inicio, Mis ahorros, Mis préstamos y Mi liquidación, más una
tarjeta "La natillera hoy" con los totales del grupo (sin nombres). El
administrador ve todo, como antes.

En el celular la navegación es una **barra de pestañas abajo**
(admin: Inicio · Ahorros · Préstamos · Banco · Más). En el computador
sigue el menú lateral.

> ⚠️ **Seguridad:** antes, `supabase-vistas.sql` dejaba que cualquiera
> con la anon key leyera y **borrara** pagos. Ahora las tablas quedan
> cerradas y los permisos los pone `supabase-acceso.sql`. No compartas
> el enlace de Netlify sin haber hecho los pasos 1 y 2.

### Paso 1 · SQL en Supabase (una vez)

Supabase → SQL Editor → New query, en este orden:

1. `scripts/natillera-migracion/supabase-vistas.sql` (vuelve a crear
   las vistas, ahora respetando permisos).
2. `scripts/natillera-migracion/supabase-acceso.sql` (perfiles,
   permisos admin/socio y totales generales).

Ambos se pueden volver a correr sin problema.

### Paso 2 · Crear los accesos (en tu PC)

Cada socio necesita su **cédula** en la tabla `socios`, columna
`identificacion`. Luego, con la **service_role key** (Supabase →
Settings → API; nunca la pongas en Netlify ni en el navegador):

```powershell
cd C:\Users\ronz8\Proyecto-Siigo\scripts\natillera-migracion
$env:SUPABASE_URL="https://xxxx.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="eyJ..."

node crear-accesos.js --dry-run        # muestra qué haría
node crear-accesos.js                  # crea un acceso por socio activo con cédula
node crear-accesos.js --admin <cedula> # te da rol de administrador
node crear-accesos.js --reset <cedula> # PIN nuevo para quien lo olvidó
```

Los PIN quedan en `accesos_natillera_<fecha>.csv` (ignorado por git).
Repártelos a cada socio y **borra el archivo**. El script lista los
socios sin cédula para que la completes.

### Paso 3 · Publicar en Netlify

1. Netlify → **Add new site → Import an existing project** → este repo.
2. Rama: `claude/natillera-monthly-payments-f1kdo8` · **Base
   directory:** `natillera-app` (el resto lo toma de
   `natillera-app/netlify.toml`).
3. **Environment variables:**
   - `VITE_NAT_DATA_SOURCE` = `supabase`
   - `VITE_SUPABASE_URL` = `https://xxxx.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = la anon / publishable key
4. Deploy. El enlace `https://<nombre>.netlify.app` es el que abren los
   socios en el celular.

### Archivos

- `scripts/natillera-migracion/supabase-acceso.sql` — perfiles, RLS por rol, `nat_totales_generales()`.
- `scripts/natillera-migracion/crear-accesos.js` — crea/resetea accesos (cédula + PIN).
- `natillera-app/src/lib/auth/useSesion.tsx`, `src/components/auth/IngresoSocio.tsx` — ingreso.
- `natillera-app/src/pages/socio/` — Inicio y liquidación del socio.
- `natillera-app/src/components/layout/BarraPestanas.tsx`, `src/lib/navegacion.ts` — pestañas.
- `natillera-app/netlify.toml` — build de Netlify.

Con `VITE_NAT_DATA_SOURCE=express` (backend local) la app funciona
igual que antes, sin login.

---

## Archivos que se eliminaron

Quedaron obsoletos al unificar módulos:

- `natillera-app/src/pages/PrestamosActivosPage.tsx`
- `natillera-app/src/pages/MatrizPrestamosPage.tsx`
- `natillera-app/src/components/dashboard/DeudoresCard.tsx`
- `natillera-app/src/components/dashboard/MatrizPrestamosView.tsx`
- `natillera-app/src/pages/ConciliacionPage.tsx`
- `natillera-app/src/pages/ExtractoPage.tsx` (renombrado a `BancoPage.tsx`)
- `natillera-app/src/components/dashboard/BancosCard.tsx`

---

## Archivos nuevos

- `natillera-app/src/pages/PrestamosPage.tsx` — módulo Préstamos.
- `natillera-app/src/pages/BancoPage.tsx` — módulo Banco.
- `natillera-app/src/lib/supabase/client.ts` — cliente Supabase.
- `natillera-app/src/lib/dashboard/apiSupabase.ts` — adapter Supabase
  con la misma interfaz que el API Express.
- `natillera-app/.env.example` — plantilla de variables de entorno.
- `scripts/natillera-migracion/supabase-vistas.sql` — SQL para crear
  las 7 vistas + policies RLS en Supabase.
- `ACTUALIZACIONES.md` — este documento.

---

## Cómo actualizar tu PC

```powershell
cd C:\Users\ronz8\Proyecto-Siigo
git pull

cd natillera-app
pnpm install    # trae la nueva dependencia @supabase/supabase-js
pnpm dev
```

Refresca el navegador con **Ctrl+F5** para forzar recarga de la
versión nueva.

---

## Commits que trajeron estos cambios

```txt
7742a78  chore: actualizar pnpm-lock.yaml con @supabase/supabase-js
32be468  docs(supabase): script SQL con vistas y RLS
1b6e1de  feat: soporte para leer de Supabase como fuente alterna
0d39371  chore(nav): mover 'Banco' al grupo Inicio
1400e87  feat(banco): unificar Conciliación + Extracto (solo Bancolombia)
d6ffa41  refactor(extracto): quitar columna Conciliado
9cd2d71  refactor(prestamos): agrupar por socio, no por préstamo
090bc33  feat(prestamos): unificar Préstamos activos + Matriz
bfbdcbb  refactor(matriz-prestamos): quitar modo Abono + Intereses
8f96ba7  feat(natillera): quitar la sección de Módulos del panel
c96d03e  feat(natillera): desactivar mora por defecto con MORA_HABILITADA
```
