# Parametrización de cuentas en MenTech

Estado al 26 de noviembre de 2026. Describe **lo que hace hoy el sistema** y deja al final una **plantilla para
formular** cómo identificar a los empleados de administración y de ventas, y qué cuentas puede usar cada área.

> MenTech no pone cuentas solo: todas las escribe el contador (o las aprueba desde las reglas sugeridas de Contai).
> Las cuentas del PUC que aparecen en este documento como «referencia» son las del Decreto 2650 que el sistema usa
> para reconocer cada concepto, no las que quedan puestas.

---

## 1. Dónde se parametriza

Todo está en **Contabilidad → Parametrización**, por pestañas. Los módulos (Ventas, Compras, Nómina) ya no tienen
recuadro de parametrización.

| Pestaña | Qué se pone | Dónde se guarda (`config`) |
|---|---|---|
| Empresa y planos | Formato de fecha de Contai; comprobante, centro, plazo y formato de cada plano de facturas; comprobantes y centros de bancos y activos; qué cuentas llevan base | `formatoContai`, `planos.<tipo>`, `conciliacion`, `activos`, `basePlano` |
| Ventas | Cuenta de ingreso (única o por IVA), cuentas de la empresa, retenciones que te practican, cuenta por cobrar | `cuentasIngresoIva`, `cuentasManual.empresa / porDefecto / fija` |
| Compras | Gasto (gravado y no gravado), IVA descontable, retenciones, cuenta por pagar, perfil de costos | `cuentasManual.fija / empresa / porDefecto`, perfil de costos |
| Nómina y provisiones | Cuentas de conceptos, cuentas por grupo (51, 52, 72, 73), provisiones laborales, seguridad social; comprobantes, centros por área, empleados, reglas por cargo, régimen | `nomina.cuentas`, `nomina.cuentasGrupo`, `nomina.centros`, `nomina.empleados`, `nomina.reglasCargo` |
| Terceros | Cuenta propia de un cliente o proveedor y su retención | `cuentasManual.porNit[nit]`, `reglasTercero` |
| Reglas de ítems | Reglas por palabras de ítems de venta y de compra | `reglasItemVenta`, `reglasItemVentaCliente`, `reglasItemCompra`, `reglasItem` |

**Orden en que se escoge una cuenta de factura** (`cuentaDeRol`, `utils/cuentasEmpresa.js`):
1. **Cuenta fija** del módulo (`cuentasManual.fija`): manda sin excepción (hoy: gasto, gasto no gravado y retefuente de compras).
2. **Cuenta del tercero** (`cuentasManual.porNit[nit]`), si el rol es por tercero.
3. **Cuenta de la empresa** (`cuentasManual.empresa`), si el rol no es por tercero.
4. **Cuenta por defecto** (`cuentasManual.porDefecto`) para los roles por tercero sin cuenta propia.
5. Sin ninguna: la línea queda «Falta la cuenta».

Las reglas de ítems y la cuenta de ingreso por IVA se aplican ítem por ítem encima de esto. Lo cambiado a mano en una
factura (`contabilidad.accounts`) manda sobre todo, solo para esa factura.

---

## 2. Ventas

| Cuenta | Rol | Alcance | Prefijo de referencia |
|---|---|---|---|
| Ingreso: **una cuenta para todos los ítems** | `cuentasIngresoIva.unica` | Empresa | 41, 42 |
| Ingreso **por clase de IVA**: gravado 19 %, gravado 5 %, no gravado (exento o excluido) | `cuentasIngresoIva.gravado19 / gravado5 / noGravado` | Empresa | 41 |
| Cuenta por cobrar (clientes) | `cliente` | Por defecto o por cliente | 1305 |
| IVA generado 19 % y 5 % | `iva_generado`, `iva_generado_5` | Empresa | 2408 |
| ReteFuente, ReteIVA y ReteICA que te practican | `retefte_sufrida`, `reteiva_sufrida`, `reteica_sufrida` | Por defecto o por cliente | 135515, 135517, 135518 |
| Devolución en ventas e IVA de devoluciones (notas crédito) | `devolucion_ventas`, `iva_devolucion_ventas` | Empresa | 4175, 2408 |
| Descuentos y cargos de cabecera | `descuento_venta`, `cargo_venta` | Empresa | 5305/4175, 41/42 |
| INC generado | `inc_generado` | Empresa | 2495 |
| Anticipos de clientes | `anticipo_cliente` | Empresa | 2805 |

- La cuenta de ingreso se usa **en un solo modo**. Guardar «por IVA» borra la única y al revés. Con la única puesta,
  todo va a esa cuenta, con o sin IVA.
- Una regla de ítem (por palabras o solo para un cliente) manda sobre la cuenta de ingreso.

## 3. Compras

| Cuenta | Rol | Alcance | Prefijo de referencia |
|---|---|---|---|
| Gasto o costo (todos los ítems) | `gasto` | **Fija** | 5, 6, 7, 14, 15 |
| Gasto o costo no gravado (ítems sin IVA) | `gasto_no_gravado` | **Fija** (vacía = va a la del gasto) | 5, 6, 7, 14, 15 |
| Cuenta por pagar (proveedores) | `proveedor` | Por defecto o por proveedor | 2205, 2335 |
| IVA descontable 19 % y 5 % | `iva_descontable`, `iva_descontable_5` | Empresa | 2408 |
| Retención en la fuente practicada | `retefte_practicada` | **Fija** | 2365 |
| ReteIVA y ReteICA practicadas | `reteiva_practicada`, `reteica_practicada` | Empresa | 2367, 2368 |
| INC de las compras (mayor valor del gasto) | `inc_compra` | Empresa | 5, 6, 7 |
| Devolución en compras e IVA de devoluciones | `devolucion_compras`, `iva_devolucion_compras` | Empresa | —, 2408 |
| Descuentos y cargos de cabecera | `descuento_compra`, `cargo_compra` | Empresa | 4210/5305, 5/6/7 |
| Anticipos a proveedores | `anticipo_proveedor` | Empresa | 1330 |

---

## 4. Nómina

### 4.1 Conceptos de la nómina electrónica

Devengados al débito y deducciones al crédito. La cuenta de cada concepto se escribe en Parametrización → Nómina →
«Cuentas de conceptos» (`nomina.cuentas[concepto]`).

| Concepto | Clave | Referencia PUC | ¿Cambia por área? |
|---|---|---|---|
| Sueldo | `sueldo` | 510506 | Sí |
| Auxilio de transporte | `aux_transporte` | 510527 | Sí |
| Viáticos salariales / no salariales | `viaticos_s` / `viaticos_ns` | 510545 | Sí |
| Horas extras · Recargos | `horas_extras` · `recargos` | 510515 | Sí |
| Incapacidades · Licencias | `incapacidades` · `licencias` | 510506 | Sí |
| Bonificaciones (salarial / no salarial) · Bonos y vales | `bonif_s` / `bonif_ns` · `bono_s` / `bono_ns` | 510548 | Sí |
| Auxilios · Otros conceptos · Compensaciones · Otros devengados · Apoyo de sostenimiento | `aux_s`, `aux_ns`, `otros_s`, `otros_ns`, `compensaciones`, `otros_dev`, `apoyo_sost` | 510595 | Sí |
| Comisiones | `comisiones` | 510518 | Sí |
| Dotación | `dotacion` | 510551 | Sí |
| Indemnización | `indemnizacion` | 510560 | Sí |
| Prima no salarial | `prima_ns` | 510536 | Sí |
| Vacaciones, prima, cesantías e intereses pagados | — | — | No entran al comprobante: van contra su provisión |
| Salud (aporte del empleado) | `salud` | 237005 | No |
| Pensión y fondo de solidaridad | `pension`, `fsp` | 238030 | No |
| Cuota sindical | `sindicato` | 237045 | No |
| Sanciones · Libranzas · Pensión voluntaria y AFC · Otras deducciones | `sanciones`, `libranzas`, `ahorro_voluntario`, `otras_deducciones` | 237095 | No |
| Retención en la fuente por salarios | `retefuente` | 236505 | No |
| Anticipos de nómina | `anticipos` | 133015 | No |
| **Salarios por pagar (neto)** | `neto` | 250505 | No |

La salud y la pensión del empleado salen con el NIT de su EPS y su fondo (ficha del empleado). Las demás líneas, con
la cédula del empleado.

### 4.2 Provisiones

Plano propio, documento `PROV<AAAAMM>` con fecha del último día del mes. El gasto va al débito por empleado (cambia
por área) y el pasivo al crédito (no cambia).

| Provisión | Grupo | Tasa | Gasto (referencia) | Pasivo (referencia) |
|---|---|---|---|---|
| Cesantías | Laborales | 8,3333 % | 510530 | 261005 |
| Intereses sobre cesantías | Laborales | 1 % mensual | 510533 | 261010 |
| Prima de servicios | Laborales | 8,3333 % | 510536 | 261020 |
| Vacaciones | Laborales | 4,1667 % | 510539 | 261015 |
| Salud (empleador) | Seguridad social | 8,5 % (exonerable) | 510569 | 237005 |
| Pensión (empleador) | Seguridad social | 12 % | 510570 | 238030 |
| Riesgos laborales (ARL) | Seguridad social | Según la clase de riesgo | 510568 | 237006 |
| Caja de compensación | Parafiscales | 4 % | 510572 | 237010 |
| ICBF | Parafiscales | 3 % (exonerable) | 510575 | 237015 |
| SENA | Parafiscales | 2 % (exonerable) | 510578 | 237020 |

Se escriben en Parametrización → Nómina → «Cuentas de provisiones laborales» o «de seguridad social»
(`nomina.cuentas.prov_<concepto>_gasto` y `prov_<concepto>_pasivo`).

---

## 5. Cómo identifica hoy el área de un empleado

Hay cuatro áreas, cada una con el grupo del PUC al que va su gasto (`AREAS`, `utils/nominaContable.js`):

| Área | Clave | Grupo del gasto |
|---|---|---|
| Administración | `admin` | **51** |
| Ventas | `ventas` | **52** |
| Producción (mano de obra directa) | `produccion` | 72 |
| Costos indirectos | `indirectos` | 73 |

El XML de la nómina electrónica **no trae el cargo ni el área**. El área sale **solo de la ficha del empleado**
(`fichaEmpleado`; Parametrización → 4. Excepciones → Empleados; `nomina.empleados[cédula].area`):

```
¿La ficha del empleado tiene área?
 ├─ Sí → esa área                                         (fuente: «ficha»)
 └─ No → Administración (51), con aviso en la ficha y en Revisión
```

- La regla por cargo ya **no define el área**: solo la clase de riesgo de la ARL. Si el cargo coincide con una regla
  que tenía área, la ficha muestra «Sin área (el cargo dice Ventas)» y el botón **«Pasar a la ficha el área que da el
  cargo (N)»** la copia a la ficha de esos empleados, solo al hacer clic.
- El centro de costo sale del área (`nomina.centros[área]`) o, sin uno propio, del centro general de nómina.

## 6. Cómo resuelve la cuenta según el área

Cada área tiene su **lista de cuentas** (Parametrización → 3. Cuentas por módulo → Nómina → pestaña del área;
`nomina.cuentasGrupo[prefijo][concepto]`) para **cada devengado** y para el **gasto de cada provisión**
(`cuentaDeGrupo`):

1. **Administración (51):** la de su lista; sin una propia, la **cuenta del concepto**.
2. **Ventas (52), Producción (72), Indirectos (73):** solo la de su lista. Si falta, la línea queda **sin cuenta**
   («Sin cuenta para sueldo en Ventas (52)»), la nómina queda en «revisar» y no sale en el plano. Ya no se cambia el
   prefijo en silencio.

Controles:

- Toda cuenta de la lista de un área debe empezar por su prefijo y estar en el plan; si no, no se guarda.
- En el visor de la nómina, la cuenta de un devengado debe empezar por el prefijo del área del empleado.
- Un devengado o un gasto de provisión con una cuenta de otro grupo queda en «revisar» («Cuenta 51050601 de sueldo no
  es de Ventas (52)»).
- Revisión lista «Faltan N cuentas de Ventas (52)» para cada área que tiene empleados.
- **«Llenar desde Administración con el prefijo 52»** pone en las celdas vacías la de administración con el prefijo
  del área (si existe en el plan). Solo al hacer clic.

**Qué no cambia con el área:** deducciones, neto y pasivos de provisiones (`nomina.cuentas`).

### Provisiones (Parametrización → 3. Cuentas por módulo → Provisiones)

Pestaña propia, con dos listas: **Provisiones laborales** (cesantías, intereses, prima, vacaciones) y **Seguridad social
y parafiscales** (salud, pensión, ARL, caja, ICBF, SENA). Por cada concepto:

| Columna | Dónde se guarda | Regla |
|---|---|---|
| Gasto Administración (51) | `nomina.cuentas.prov_<concepto>_gasto` | Debe empezar por 51 y estar en el plan |
| Gasto Ventas (52) · Producción (72) · Indirectos (73) | `nomina.cuentasGrupo[prefijo].prov_<concepto>_gasto` | Debe empezar por el prefijo del área; sin cuenta, la provisión de ese empleado queda sin cuenta |
| Pasivo | `nomina.cuentas.prov_<concepto>_pasivo` | Igual para todas las áreas |

- «Llenar 52 / 72 / 73 desde Administración» llena las vacías de esa área (solo al hacer clic).
- Debajo, el **régimen** para calcularlas: exoneración (Art. 114-1), ARL por defecto y SMMLV.
- Los comprobantes de provisiones siguen en 1. Empresa; la clase de riesgo de cada empleado, en 4. Excepciones.
- Revisión lista los gastos que faltan por área con empleados y los pasivos que faltan.
- La pestaña Nómina ya no repite las provisiones: solo conceptos y la lista de devengados por área.

---

## 7. Plantilla para formular la regla

### 7.1 ¿Cómo se identifica el área? (marca la opción u opciones)

| # | Criterio | Ventaja | Riesgo | ¿Se usa? |
|---|---|---|---|---|
| A | Área marcada a mano en la ficha de cada empleado (hoy existe) | Exacto | Hay que hacerlo por empleado | ☐ |
| B | Regla por palabras del cargo, p. ej. «vendedor», «asesor comercial», «mercaderista» → Ventas (hoy existe) | Una vez para todos | El cargo hay que escribirlo; un cargo ambiguo cae mal | ☐ |
| C | Lista de cédulas por área (importar un Excel: cédula, área) | Rápido para muchos empleados | Hay que mantenerla al día | ☐ |
| D | Por centro de costo del empleado | Coincide con contabilidad de costos | El XML no trae centro: hay que asignarlo | ☐ |
| E | Por concepto: quien recibe **comisiones** es de ventas | Automático | Hay administrativos con comisiones | ☐ |
| F | Sin área → **no dejar generar el plano** hasta asignarla (en vez de Administración por defecto) | Nada queda mal en silencio | Más trabajo al inicio | ☐ |

Orden de prioridad propuesto (ajústalo): **ficha (A) → lista (C) → cargo (B) → [E] → sin área: (F) bloquear / avisar**.

### 7.2 Cuentas permitidas por área

Escribe en cada celda la cuenta (o las cuentas) que **sí** puede usar cada área. Una celda vacía significa que no se
permite.

| Concepto | Administración (51…) | Ventas (52…) |
|---|---|---|
| Sueldo | X | X |
| Auxilio de transporte | X | X |
| Horas extras y recargos | X | X |
| Comisiones | X | X |
| Bonificaciones | X | X |
| Viáticos | X | X |
| Dotación | X | X |
| Incapacidades y licencias | X | X |
| Otros devengados | X | X |
| Gasto cesantías | X | X |
| Gasto intereses de cesantías | X | X |
| Gasto prima | X | X |
| Gasto vacaciones | X | X |
| Gasto salud empleador | X | X |
| Gasto pensión empleador | X | X |
| Gasto ARL | X | X |
| Gasto caja de compensación | X | X |
| Gasto ICBF | X | X |
| Gasto SENA | X | X |

Deducciones, neto y pasivos son iguales para todas las áreas. Si alguno debe ser distinto, agrégalo aquí.

### 7.3 Reglas de control propuestas

1. Toda cuenta de **gasto** de un empleado de **ventas** debe empezar por **52** y estar en su lista de la tabla 7.2.
2. Toda cuenta de **gasto** de un empleado de **administración** debe empezar por **51** y estar en su lista.
3. Si una línea no cumple (elige una):
   - ☐ bloquear el plano de nómina o de provisiones de ese empleado, con el motivo;
   - ☐ avisar en Generar plano y en Nómina, pero dejar generar.
4. Empleado sin área (elige una):
   - ☐ bloquear hasta asignarla;
   - ☐ Administración con aviso, como hoy, pero visible.
5. Las listas por área se parametrizan una vez en Parametrización → Nómina, y la validación corre en:
   - el visor de cada nómina;
   - la ventana Provisiones;
   - Generar plano (nómina, provisiones laborales y seguridad social);
   - el plano discriminado.

---

## 8. Siguiente paso

Con las secciones 7.1, 7.2 y 7.3 llenas, se implementan:
- el criterio de área que se elija;
- las listas de cuentas permitidas por área, en Parametrización → Nómina;
- la validación en nómina, provisiones y Generar plano, con su prueba para un empleado de ventas y uno de
  administración.
