# Natillera 2027 — Estructura propuesta (EN CONSTRUCCIÓN)

> Estado: **pendiente / en construcción**. Nada de esto está activo en la app ni en la base.
> El esqueleto de módulos está en `src/modulos2027/` y solo se ve con `VITE_NAT_2027=1`.
> El borrador de base de datos está en `scripts/natillera-2027/0001_esquema_2027_BORRADOR.sql` (**no correr**).

## 1. Lo que aprendimos en 2026

| Problema en 2026 | Causa | Cómo se evita en 2027 |
|---|---|---|
| Préstamos "fantasma" de $0 que se quedaban con abonos (Jair, Cristina, Martha) | Migración desde Excel y abonos aplicados "al préstamo que tocara" | El préstamo solo nace de una transferencia real desde la cuenta bancaria y cada abono va a un préstamo explícito |
| Abonos con fecha anterior al préstamo (Danissa) | Se registraba el mes y no la fecha real | Validación: fecha del abono ≥ fecha de desembolso |
| Movimientos del banco cargados dos veces | El extracto se subía varias veces y el saldo venía o no | Huella única por movimiento (fecha + monto + descripción + saldo + orden) y aviso de repetidos al importar |
| Préstamos falsos o mal asignados (Ana Garavito, Randy, Karina) | Transferencias del banco asignadas al socio equivocado | Desembolso con soporte (destinatario, comprobante) y aprobación de dos personas |
| Intereses, actividades y multas "pendientes" escritos a mano | No había causación automática | Los intereses se causan solos cada mes sobre el saldo; las deudas de boletas y las multas nacen solas |
| Reglas cambiando en la marcha (multas, administración, rubros sin derecho, utilidades desde el mes de ingreso) | Las reglas estaban dentro de una vista SQL gigante | Reglas del ciclo en una tabla, fijadas al empezar el año y versionadas |
| Cuadre de caja con valores digitados y efectivo en manos de personas | Pagos y desembolsos en efectivo sin soporte | **Cero efectivo:** todo entra y sale por la cuenta bancaria; el cuadre es el extracto |
| El pago de la liquidación era solo una marca | No existía el egreso "pago de liquidación" | El pago es una transferencia desde la cuenta bancaria, unida al socio |
| Socios que no son socios (cuentas internas, Karina) | Un solo tipo de registro | Tipos claros: socio, referido y cuenta interna |
| El contador recibía administración, multas y utilidades sin derecho, pero sin cuenta | No estaba modelado | **En 2027 no hay contador:** la administración va al fondo de fin de año; multas y utilidades sin derecho son de los socios |

## 2. Principios para 2027

0. **Nada en efectivo.** Todo se maneja por la cuenta bancaria de la natillera, por trazabilidad: ahorros, rifas, boletas, préstamos, abonos, premios y pagos de liquidación entran y salen solo por transferencia o consignación. Cada peso queda en el extracto.

1. **Un ciclo = un año.** Todo lleva `ciclo_id`. Al cerrar el ciclo la liquidación queda congelada (foto inmutable) y 2028 empieza limpio con los saldos que pasen.
2. **Reglas del ciclo, no reglas en el código.** Ahorro fijo mensual (cada socio elige su cuota al entrar, mínimo $50.000 en múltiplos de $50.000, y no la cambia en el año), rifa polla de $10.000, tasa socios (5 %), tasa referidos (10 %), administración ($100.000), multas como utilidad de los socios (se reparten según el ahorro), reparto de utilidades (rifa y multas por ahorro mes a mes; intereses para los socios que prestan, según su porcentaje), fecha de corte y mora: en `reglas_ciclo`, editables solo antes de abrir el ciclo.
3. **Libro único de movimientos.** Cada peso entra o sale de una cuenta: banco, préstamos por cobrar, ahorro del socio, utilidades y fondo de fin de año. El cuadre de caja sale solo y siempre cuadra contra el extracto.
4. **Nada nace sin soporte.** Desembolso, pago y premio llevan su movimiento del extracto bancario; la IA sugiere, la persona confirma (nunca se concilia sola).
5. **Causación automática.** Intereses mensuales, mora y deudas de boletas se generan solas y quedan como cuentas por cobrar del socio.
6. **Cierre mensual.** Checklist (extracto cargado, sin movimientos del banco sin asignar, intereses causados) y bloqueo del mes cerrado.
7. **Transparencia.** El socio ve en el celular lo mismo que la tesorería sobre él, y acepta su liquidación desde la app.
8. **Auditoría.** Todo cambio queda con quién, cuándo y por qué; los borrados son anulaciones.

## 3. Módulos 2027

### Inicio
- **Panel del ciclo**: ahorro del año, prestado, utilidades acumuladas, saldo del banco, alertas (mora, extracto sin cargar, mes sin cerrar).

### Operación
- **Banco y conciliación**: importar extracto con huella única, reglas por cuenta de origen, sugerencia IA de socio y concepto, conciliación manual.
- **Aportes**: el socio entra debiendo su ahorro del año (compromiso = cuota fija × meses); se generan sus cuotas mensuales y cada pago abona a la más antigua; la cuota vencida es deuda con mora; con 3 cuotas vencidas seguidas el socio queda retirado (se liquida sin utilidades). Rifa polla de $10.000. Comprobantes del socio pendientes de validar.
- **Préstamos**: solicitud → aprobación → desembolso → cuotas → abonos. Tope: lo que el socio debe en préstamos no puede superar 4 veces su ahorro pagado a la fecha. Cada socio presta de su propio ahorro (hasta lo que tenga ahorrado y no esté prestado) a quien consiga, socio o referido; varios se pueden unir para un préstamo más grande. Los intereses y los abonos a capital son solo de quien prestó, según lo que puso cada uno; no se reparten entre todos (es justo: cada socio aumenta su propia utilidad). Intereses causados cada mes sobre el saldo y abono siempre a un préstamo explícito.
- **Referidos**: préstamos a terceros con socio responsable y tasa de referido.
- **Actividades y rifa polla**: evento, boletas por socio, premios y utilidad por boleta; boletas sin pagar quedan como deuda.
- **Multas**: mora automática de $1.000 por día de atraso desde el día 5, solo sobre el ahorro y los intereses de préstamo (la rifa no causa mora), con exoneración justificada. Las multas pagadas son utilidad de los socios y se reparten según el ahorro.

### Cierre
- **Cierre mensual**: checklist y bloqueo del mes.
- **Cuadre de caja**: automático desde el libro: saldo del banco según el extracto contra lo registrado, por cobrar y por pagar.
- **Liquidación del ciclo**: simulación en vivo, liquidación definitiva (foto), aceptación del socio, pago real y recibo PDF.
- **Fondo de fin de año**: en 2027 no hay contador ni digitador. Solo se cobra la administración ($100.000 por socio activo, descontada en la liquidación) y va a un fondo para el espacio de fin de año 2027; sus gastos se pagan por transferencia y quedan registrados.

### Socios
- **Socios**: alta, fecha de ingreso (utilidades desde), derechos por rubro, retiro con liquidación parcial.
- **Portal del socio**: ahorros, préstamos, liquidación proyectada, solicitar préstamo y subir comprobante.

### Configuración
- **Reglas del ciclo**: parámetros del año.
- **Usuarios y roles**: tesorería, auditor, socio; PIN con cambio obligatorio.
- **Auditoría**: historial de cambios y anulaciones.

### Informes (se conservan)
Socios y aportes, estado de cuenta, liquidación, liquidación de préstamos, cuadre, matrices y validación mensual; todos con Excel e impresión.

## 4. Modelo de datos (resumen)

- `ciclos`, `reglas_ciclo`
- `socios` (+ `tipo`: socio / referido / cuenta_interna, `fecha_ingreso`, `derechos`)
- `compromisos_ahorro` + `cuotas_ahorro` (el ahorro del año como obligación, cuota por cuota)
- `cuentas` (banco, utilidades, fondo de fin de año, por cobrar) — sin efectivo
- `asientos` + `asiento_lineas` (libro único, débitos = créditos)
- `prestamos`, `prestamo_prestamistas` (quién pone cuánto), `cuotas_prestamo`, `causaciones_interes`, `abonos` (con `prestamo_id` obligatorio)
- `eventos` (actividades y rifa polla), `boletas`, `premios`
- `multas` (automáticas, con exoneración)
- `movimientos_banco` (+ `huella` única), `conciliaciones`
- `cuentas_origen` (aprendizaje: cuenta → socio, montos y conceptos típicos; arranca con lo de 2026 en `aprendizaje_cuentas_origen`)
- `cierres_mes`
- `liquidaciones` (foto por ciclo) + `liquidacion_detalle` + `pagos_liquidacion` + `aceptaciones`
- `comprobantes_socio` (soportes subidos por el socio)
- `auditoria`

## 5. Plan de arranque

1. Antes del 5 de enero: definir y cargar las reglas del ciclo 2027.
2. Cerrar 2026: liquidación definitiva (foto), pagos registrados, consignar todo el efectivo que quede y arrancar 2027 con un solo saldo: el del banco.
3. Crear socios 2027 (los que siguen) con fecha de ingreso y derechos.
4. Activar primero **Banco, Aportes y Préstamos**; luego Actividades y Multas; al final Portal del socio y Cierre mensual.
5. Cada mes: cierre mensual con checklist.

## 6. Aspectos tributarios y de control a validar

- GMF (4×1000) y gastos bancarios: se reparten por igual o se registran como gasto del ciclo (definir en reglas).
- Rendimientos financieros de la cuenta: a quién pertenecen y cómo se reparten.
- Soporte de cada desembolso y pago (comprobante) para trazabilidad.
- Política de cero efectivo: no se reciben ni se entregan pagos en efectivo; si alguien paga así, se consigna el mismo día y se registra con el soporte de la consignación.
