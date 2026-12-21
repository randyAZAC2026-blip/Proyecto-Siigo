// Motor de liquidación de la natillera — funciones puras, sin acceso a datos.
//
// Lo usan las dos fuentes de datos para que el cálculo sea idéntico:
//   - natillera-app/src/lib/dashboard/apiSupabase.ts (modo supabase)
//   - natillera-backend/server.js                    (modo express)
// Por eso es JavaScript plano (ESM) con sus tipos en motorLiquidacion.d.ts:
// el backend lo importa directo con Node, sin compilar.
//
// Reglas de negocio:
//   - Mora: $1.000 por día de atraso, solo desde MORA_DESDE (2026-08-01).
//     APAGADA por defecto: en el cierre 2025-26 no se cobra; la mora de
//     $1.000/día es regla del ciclo 2027. Se activa con mora.habilitada=true.
//     · Ahorro: el mes M se paga del 1 al 5 del mes M+1 (fecha_corte_ahorro).
//     · Intereses: cada préstamo vence el mismo día del mes de su desembolso.
//   - Boletas de rifa/actividad asignadas a un socio y sin pagar, cuyo evento
//     ya ocurrió a la fecha de corte, se descuentan de lo que recibe.
//   - Préstamos de un referido se le cargan al socio que lo refirió.

export const MORA_POR_DIA = 1000;
export const MORA_DESDE = "2026-08-01";
export const DIA_CORTE_AHORRO = 5;

const DIA_MS = 86400000;

// ---------------- fechas (UTC, sin husos horarios) ----------------

function aFecha(iso) {
  return new Date(String(iso).slice(0, 10) + "T00:00:00Z");
}
function aISO(d) {
  return d.toISOString().slice(0, 10);
}
function diasEntre(desde, hasta) {
  return Math.round((hasta - desde) / DIA_MS);
}
export function hoyISO() {
  return new Date().toISOString().slice(0, 10);
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function configMora(cfg) {
  return {
    habilitada: cfg?.habilitada === true,
    desde: cfg?.desde || MORA_DESDE,
    porDia: cfg?.porDia ?? MORA_POR_DIA,
  };
}

/** Socio al que se le carga un préstamo: el referidor si el deudor es referido. */
function titularDe(socioId, socios) {
  const s = socios?.get(socioId);
  return s?.referido_por ?? socioId;
}

// ---------------- mora por intereses de préstamo ----------------

export function calcularMoraPrestamos({ prestamos, abonos, hoy, mora }) {
  const cfg = configMora(mora);
  const fHoy = aFecha(hoy || hoyISO());
  const moraDesde = aFecha(cfg.desde);

  const pagosPorPrestamo = new Map();
  for (const a of abonos) {
    if (num(a.intereses_pagados) <= 0) continue;
    const lista = pagosPorPrestamo.get(a.prestamo_id) ?? [];
    lista.push(a);
    pagosPorPrestamo.set(a.prestamo_id, lista);
  }
  for (const lista of pagosPorPrestamo.values()) {
    lista.sort((x, y) =>
      String(x.fecha_abono ?? "").localeCompare(String(y.fecha_abono ?? "")) || num(x.id) - num(y.id),
    );
  }

  const resultado = [];
  for (const p of prestamos) {
    if (p.estado && p.estado !== "activo") continue;
    if (num(p.monto_prestado) <= 0 || !p.fecha_desembolso) continue;
    const desembolso = aFecha(p.fecha_desembolso);
    if (Number.isNaN(desembolso.getTime())) continue;

    const vencimientos = [];
    const cursor = new Date(desembolso);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    while (cursor <= fHoy) {
      vencimientos.push(new Date(cursor));
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }

    const pagos = pagosPorPrestamo.get(p.id) ?? [];
    let moraPagada = 0;
    let moraPendiente = 0;
    let sinPagar = 0;
    let pagadosATiempo = 0;
    let pagadosTarde = 0;
    const detalle = [];

    for (let i = 0; i < vencimientos.length; i++) {
      const venc = vencimientos[i];
      const pago = pagos[i];
      const aplicaMora = venc >= moraDesde;
      if (pago && pago.fecha_abono) {
        const dias = Math.max(0, diasEntre(venc, aFecha(pago.fecha_abono)));
        const m = cfg.habilitada && aplicaMora ? dias * cfg.porDia : 0;
        moraPagada += m;
        if (dias > 0) pagadosTarde++;
        else pagadosATiempo++;
        detalle.push({
          vencimiento: aISO(venc),
          fecha_pago: String(pago.fecha_abono).slice(0, 10),
          dias_atraso: dias,
          mora: m,
          aplica_regla: aplicaMora,
          estado: dias > 0 ? "pagado_tarde" : "pagado_a_tiempo",
        });
      } else {
        const dias = Math.max(0, diasEntre(venc, fHoy));
        let diasCobrables = 0;
        if (cfg.habilitada) {
          if (aplicaMora) diasCobrables = dias;
          else if (fHoy >= moraDesde) diasCobrables = Math.max(0, diasEntre(moraDesde, fHoy));
        }
        const m = diasCobrables * cfg.porDia;
        moraPendiente += m;
        sinPagar++;
        detalle.push({
          vencimiento: aISO(venc),
          fecha_pago: null,
          dias_atraso: dias,
          dias_cobrables: diasCobrables,
          mora: m,
          aplica_regla: aplicaMora || fHoy >= moraDesde,
          estado: "sin_pagar",
        });
      }
    }

    resultado.push({
      socio_id: p.socio_id,
      socio: p.socio ?? "",
      prestamo_id: p.id,
      fecha_desembolso: p.fecha_desembolso,
      monto_prestado: num(p.monto_prestado),
      total_vencimientos: vencimientos.length,
      pagados_a_tiempo: pagadosATiempo,
      pagados_tarde: pagadosTarde,
      sin_pagar: sinPagar,
      mora_pagada: moraPagada,
      mora_pendiente: moraPendiente,
      mora_total: moraPagada + moraPendiente,
      detalle,
    });
  }
  return resultado;
}

// ---------------- mora por ahorro tardío ----------------

export function calcularMoraAhorros({ periodos, socios, pagos, hoy, mora }) {
  const cfg = configMora(mora);
  const fHoy = aFecha(hoy || hoyISO());
  const moraDesde = aFecha(cfg.desde);
  const vencidos = periodos
    .filter((p) => p.fecha_corte_ahorro && aFecha(p.fecha_corte_ahorro) <= fHoy)
    .sort((a, b) => num(a.orden) - num(b.orden));

  const idxPagos = new Map();
  for (const p of pagos) {
    if (p.periodo_id == null || !p.fecha_pago) continue;
    const k = `${p.socio_id}:${p.periodo_id}`;
    const f = String(p.fecha_pago).slice(0, 10);
    const previo = idxPagos.get(k);
    if (!previo || f < previo) idxPagos.set(k, f);
  }

  const resultado = [];
  for (const s of socios) {
    // Sin cuota mensual no hay ahorro que cobrar.
    if (num(s.cuota_sostenimiento) <= 0) continue;
    let moraPagada = 0;
    let moraPendiente = 0;
    let sinPagar = 0;
    let pagadosATiempo = 0;
    let pagadosTarde = 0;
    const detalle = [];

    for (const p of vencidos) {
      const corte = aFecha(p.fecha_corte_ahorro);
      const aplicaMora = corte >= moraDesde;
      const pago = idxPagos.get(`${s.id}:${p.id}`);
      if (pago) {
        const dias = Math.max(0, diasEntre(corte, aFecha(pago)));
        const m = cfg.habilitada && aplicaMora ? dias * cfg.porDia : 0;
        moraPagada += m;
        if (dias > 0) pagadosTarde++;
        else pagadosATiempo++;
        detalle.push({
          periodo: p.nombre,
          fecha_corte: p.fecha_corte_ahorro,
          fecha_pago: pago,
          dias_atraso: dias,
          mora: m,
          aplica_regla: aplicaMora,
          estado: dias > 0 ? "pagado_tarde" : "pagado_a_tiempo",
        });
      } else {
        const dias = Math.max(0, diasEntre(corte, fHoy));
        let diasCobrables = 0;
        if (cfg.habilitada) {
          if (aplicaMora) diasCobrables = dias;
          else if (fHoy >= moraDesde) diasCobrables = Math.max(0, diasEntre(moraDesde, fHoy));
        }
        const m = diasCobrables * cfg.porDia;
        moraPendiente += m;
        sinPagar++;
        detalle.push({
          periodo: p.nombre,
          fecha_corte: p.fecha_corte_ahorro,
          fecha_pago: null,
          dias_atraso: dias,
          dias_cobrables: diasCobrables,
          mora: m,
          aplica_regla: aplicaMora || fHoy >= moraDesde,
          estado: "sin_pagar",
        });
      }
    }

    resultado.push({
      socio_id: s.id,
      socio: s.nombre,
      cuota_sostenimiento: num(s.cuota_sostenimiento),
      total_periodos: vencidos.length,
      pagados_a_tiempo: pagadosATiempo,
      pagados_tarde: pagadosTarde,
      sin_pagar: sinPagar,
      mora_pagada: moraPagada,
      mora_pendiente: moraPendiente,
      mora_total: moraPagada + moraPendiente,
      detalle,
    });
  }
  return resultado;
}

/** Arma el reporte que consumen las pantallas Mora ahorros / Mora intereses. */
export function reporteMora(filas, { hoy, mora, clave, detalle }) {
  const cfg = configMora(mora);
  const totales = filas.reduce(
    (a, r) => ({
      mora_pagada: a.mora_pagada + r.mora_pagada,
      mora_pendiente: a.mora_pendiente + r.mora_pendiente,
      mora_total: a.mora_total + r.mora_total,
      sin_pagar: a.sin_pagar + r.sin_pagar,
    }),
    { mora_pagada: 0, mora_pendiente: 0, mora_total: 0, sin_pagar: 0 },
  );
  const lista = filas
    .filter((r) => clave === "prestamos" || r.mora_total > 0 || r.sin_pagar > 0)
    .sort((a, b) => b.mora_pendiente - a.mora_pendiente)
    .map((r) => (detalle ? r : { ...r, detalle: undefined }));
  return {
    hoy: hoy || hoyISO(),
    regla: {
      habilitada: cfg.habilitada,
      mora_por_dia: cfg.porDia,
      aplica_desde: cfg.desde,
      ...(clave === "prestamos"
        ? {
            aniversario: "día del mes = día del desembolso",
            criterio: `$${cfg.porDia} por día de atraso desde el vencimiento; solo cuenta desde ${cfg.desde}`,
          }
        : {
            criterio: `$${cfg.porDia} por día atrasado desde la fecha de corte (día ${DIA_CORTE_AHORRO} del mes siguiente); solo cuenta desde ${cfg.desde}`,
          }),
    },
    totales,
    [clave]: lista,
  };
}

// ---------------- boletas de rifa / actividades sin pagar ----------------

/**
 * Boletas asignadas a socios, sin pagar, de actividades no canceladas cuyo
 * evento ya pasó a la fecha de corte (o no tiene fecha).
 */
export function boletasPendientes({ boletas, hoy }) {
  const fHoy = aFecha(hoy || hoyISO());
  const porSocio = new Map();
  for (const b of boletas) {
    if (b.pagada || b.socio_id == null) continue;
    if (b.estado === "cancelada") continue;
    const valor = num(b.valor_boleta);
    if (valor <= 0) continue;
    if (b.fecha_evento && aFecha(b.fecha_evento) > fHoy) continue;
    const dias = b.fecha_evento ? Math.max(0, diasEntre(aFecha(b.fecha_evento), fHoy)) : 0;
    const fila = porSocio.get(b.socio_id) ?? { socio_id: b.socio_id, boletas: 0, valor: 0, detalle: [] };
    fila.boletas++;
    fila.valor += valor;
    fila.detalle.push({
      boleta_id: b.id,
      actividad_id: b.actividad_id,
      actividad: b.actividad ?? "",
      tipo: b.tipo ?? "rifa",
      numero: String(b.numero ?? ""),
      fecha_evento: b.fecha_evento ?? null,
      dias_atraso: dias,
      valor,
    });
    porSocio.set(b.socio_id, fila);
  }
  for (const f of porSocio.values()) {
    f.detalle.sort((a, b) => String(a.fecha_evento ?? "").localeCompare(String(b.fecha_evento ?? "")));
  }
  return porSocio;
}

// ---------------- saldos de préstamos ----------------

function saldosPrestamos(prestamos, abonos) {
  const capital = new Map();
  for (const a of abonos) capital.set(a.prestamo_id, (capital.get(a.prestamo_id) ?? 0) + num(a.capital_pagado));
  return prestamos
    .filter((p) => (!p.estado || p.estado === "activo") && num(p.monto_prestado) > 0)
    .map((p) => ({ ...p, saldo: Math.max(0, num(p.monto_prestado) - (capital.get(p.id) ?? 0)) }));
}

/** Vencimientos de un préstamo (aniversario mensual) en el intervalo (desde, hasta]. */
function vencimientosEntre(fechaDesembolso, desde, hasta) {
  if (!fechaDesembolso) return 0;
  const cursor = aFecha(fechaDesembolso);
  if (Number.isNaN(cursor.getTime())) return 0;
  let n = 0;
  cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  while (cursor <= hasta) {
    if (cursor > desde) n++;
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return n;
}

/**
 * Cuotas de ahorro que vencen después de hoy y pertenecen a meses hasta el
 * mes de `hasta` inclusive. El mes M vence el día 5 del mes M+1: diciembre
 * se paga del 1 al 5 de enero.
 */
export function cuotasFuturas(hoy, hasta) {
  const fHoy = aFecha(hoy);
  const fin = aFecha(hasta);
  const meses = [];
  const mes = new Date(Date.UTC(fHoy.getUTCFullYear(), fHoy.getUTCMonth() - 1, 1));
  while (mes.getUTCFullYear() < fin.getUTCFullYear() ||
    (mes.getUTCFullYear() === fin.getUTCFullYear() && mes.getUTCMonth() <= fin.getUTCMonth())) {
    const corte = new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + 1, DIA_CORTE_AHORRO));
    if (corte > fHoy) meses.push({ mes: aISO(mes).slice(0, 7), corte: aISO(corte) });
    mes.setUTCMonth(mes.getUTCMonth() + 1);
  }
  return meses;
}

// ---------------- reparto de utilidad ----------------

/**
 * Reparte `total` entre las filas según su participación y corrige el
 * redondeo para que la suma cuadre al peso.
 */
function repartir(filas, total, modo, pesoPrestamo) {
  const sum = (k) => filas.reduce((a, f) => a + num(f[k]), 0);
  const totAhorro = sum("ahorro");
  const totAportes = sum("total_aportes");
  const totIntereses = sum("intereses_pagados");
  const n = filas.length;
  const peso = Math.min(1, Math.max(0, num(pesoPrestamo ?? 0.5)));

  for (const f of filas) {
    const pAhorro = totAhorro > 0 ? num(f.ahorro) / totAhorro : 0;
    const pInt = totIntereses > 0 ? num(f.intereses_pagados) / totIntereses : 0;
    let pAh = 0;
    let pPr = 0;
    if (modo === "igual") pAh = n > 0 ? 1 / n : 0;
    else if (modo === "proporcional_aportes") pAh = totAportes > 0 ? num(f.total_aportes) / totAportes : 0;
    else if (modo === "proporcional_intereses") pPr = pInt;
    else if (modo === "mixto") {
      pAh = (1 - peso) * pAhorro;
      pPr = peso * pInt;
    } else pAh = pAhorro;
    f.proporcion = pAh + pPr;
    f.utilidad_por_ahorro = Math.round(total * pAh);
    f.utilidad_por_prestamo = Math.round(total * pPr);
    f.participacion_utilidad = f.utilidad_por_ahorro + f.utilidad_por_prestamo;
  }

  const repartido = filas.reduce((a, f) => a + f.participacion_utilidad, 0);
  const diferencia = total - repartido;
  const conParte = filas.filter((f) => f.proporcion > 0);
  if (diferencia !== 0 && conParte.length > 0) {
    const mayor = conParte.reduce((a, f) => (f.proporcion > a.proporcion ? f : a));
    mayor.participacion_utilidad += diferencia;
    if (mayor.utilidad_por_prestamo > 0 && mayor.utilidad_por_ahorro === 0) mayor.utilidad_por_prestamo += diferencia;
    else mayor.utilidad_por_ahorro += diferencia;
  }
}

function aplicarModo(bruto, cfg) {
  const modo = cfg?.modo ?? "cobrar";
  if (modo === "condonar") return 0;
  if (modo === "manual") return Math.max(0, Math.round(num(cfg?.valor)));
  if (modo === "porcentaje") return Math.round(bruto * num(cfg?.valor));
  return bruto;
}

// ---------------- cálculo base por socio ----------------

/**
 * Índices por socio titular (referidos → su referidor) de mora, rifas y
 * préstamos a una fecha.
 */
function indicesASocio(entrada, fecha) {
  const socios = new Map(entrada.socios.map((s) => [s.id, s]));
  const moraInt = calcularMoraPrestamos({ prestamos: entrada.prestamos, abonos: entrada.abonos, hoy: fecha, mora: entrada.mora });
  const moraAho = calcularMoraAhorros({
    periodos: entrada.periodos,
    socios: entrada.socios.filter((s) => (s.tipo ?? "persona") === "persona" && (s.estado ?? "activo") === "activo"),
    pagos: entrada.pagosAhorro,
    hoy: fecha,
    mora: entrada.mora,
  });
  const rifas = boletasPendientes({ boletas: entrada.boletas, hoy: fecha });

  const idxInt = new Map();
  for (const m of moraInt) {
    const t = titularDe(m.socio_id, socios);
    const prev = idxInt.get(t) ?? { mora: 0, cuotas_sin_pagar: 0, cuotas_cobrables: 0, prestamos: [] };
    prev.mora += m.mora_pendiente;
    prev.cuotas_sin_pagar += m.sin_pagar;
    prev.cuotas_cobrables += m.detalle.filter((d) => d.estado === "sin_pagar" && d.aplica_regla).length;
    prev.prestamos.push(m);
    idxInt.set(t, prev);
  }
  const idxAho = new Map();
  for (const m of moraAho) {
    idxAho.set(m.socio_id, {
      mora: m.mora_pendiente,
      cuotas_sin_pagar: m.sin_pagar,
      cuotas_cobrables: m.detalle.filter((d) => d.estado === "sin_pagar" && d.aplica_regla).length,
      reporte: m,
    });
  }
  const idxRifas = new Map();
  for (const r of rifas.values()) {
    const t = titularDe(r.socio_id, socios);
    const prev = idxRifas.get(t) ?? { socio_id: t, boletas: 0, valor: 0, detalle: [] };
    prev.boletas += r.boletas;
    prev.valor += r.valor;
    prev.detalle.push(...r.detalle);
    idxRifas.set(t, prev);
  }
  const idxPrestamos = new Map();
  for (const p of saldosPrestamos(entrada.prestamos, entrada.abonos)) {
    const t = titularDe(p.socio_id, socios);
    const lista = idxPrestamos.get(t) ?? [];
    lista.push(p);
    idxPrestamos.set(t, lista);
  }
  return { idxInt, idxAho, idxRifas, idxPrestamos };
}

/**
 * Liquidación a la fecha con todas las deducciones: saldo de préstamos,
 * multas, mora de ahorro, mora de intereses y boletas sin pagar.
 */
export function liquidacionConDeducciones(entrada, fecha) {
  const f = fecha || entrada.hoy || hoyISO();
  const { idxInt, idxAho, idxRifas } = indicesASocio(entrada, f);
  return entrada.base
    .map((r) => {
      const mInt = idxInt.get(r.id)?.mora ?? 0;
      const mAho = idxAho.get(r.id)?.mora ?? 0;
      const rif = idxRifas.get(r.id)?.valor ?? 0;
      const netoBase =
        num(r.total_aportes) - num(r.deducc_prestamo) - num(r.deducc_multas);
      return {
        ...r,
        deducc_mora_intereses: mInt,
        deducc_mora_ahorro: mAho,
        deducc_rifas: rif,
        neto_a_recibir: netoBase - mInt - mAho - rif,
      };
    })
    .sort((a, b) => b.neto_a_recibir - a.neto_a_recibir);
}

/** Detalle de lo que cada socio debe a la fecha: ahorros, intereses, mora y rifas. */
export function pendientesPorSocio(entrada, fecha) {
  const f = fecha || entrada.hoy || hoyISO();
  const { idxInt, idxAho, idxRifas, idxPrestamos } = indicesASocio(entrada, f);
  const filas = [];
  for (const s of entrada.base) {
    const aho = idxAho.get(s.id);
    const int = idxInt.get(s.id);
    const rif = idxRifas.get(s.id);
    const cuota = num(s.cuota_sostenimiento);
    const saldos = new Map((idxPrestamos.get(s.id) ?? []).map((p) => [p.id, p]));
    const ahorros = (aho?.reporte.detalle ?? [])
      .filter((d) => d.estado === "sin_pagar")
      .map((d) => ({ periodo: d.periodo, fecha_corte: d.fecha_corte, dias_atraso: d.dias_atraso, valor: cuota, mora: d.mora }));
    const intereses = (int?.prestamos ?? []).flatMap((m) => {
      const p = saldos.get(m.prestamo_id);
      const cuotaInt = Math.round((p?.saldo ?? 0) * num(p?.tasa_interes));
      return m.detalle
        .filter((d) => d.estado === "sin_pagar")
        .map((d) => ({
          prestamo_id: m.prestamo_id,
          vencimiento: d.vencimiento,
          dias_atraso: d.dias_atraso,
          valor: cuotaInt,
          mora: d.mora,
        }));
    });
    const rifas = rif?.detalle ?? [];
    const sumar = (xs, k) => xs.reduce((a, x) => a + num(x[k]), 0);
    const fila = {
      socio_id: s.id,
      socio: s.nombre,
      ahorros_atrasados: ahorros.length,
      valor_ahorros: sumar(ahorros, "valor"),
      mora_ahorros: sumar(ahorros, "mora"),
      intereses_atrasados: intereses.length,
      valor_intereses: sumar(intereses, "valor"),
      mora_intereses: sumar(intereses, "mora"),
      boletas_atrasadas: rifas.length,
      valor_rifas: sumar(rifas, "valor"),
      total: 0,
      detalle: { ahorros, intereses, rifas },
    };
    fila.total = fila.valor_ahorros + fila.mora_ahorros + fila.valor_intereses + fila.mora_intereses + fila.valor_rifas;
    if (fila.total > 0) filas.push(fila);
  }
  filas.sort((a, b) => b.total - a.total);
  const tot = (k) => filas.reduce((a, x) => a + x[k], 0);
  return {
    fecha_corte: f,
    totales: {
      socios: filas.length,
      valor_ahorros: tot("valor_ahorros"),
      mora_ahorros: tot("mora_ahorros"),
      valor_intereses: tot("valor_intereses"),
      mora_intereses: tot("mora_intereses"),
      valor_rifas: tot("valor_rifas"),
      total: tot("total"),
    },
    socios: filas,
  };
}

// ---------------- simulador (real y proyectado) ----------------

function simularFilas(entrada, params, fecha, proyeccion) {
  const { idxInt, idxAho, idxRifas, idxPrestamos } = indicesASocio(entrada, fecha);
  const cfgMora = configMora(entrada.mora);
  const descontarRifas = (params.rifas?.modo ?? "descontar") !== "no_descontar";
  let cuotas = [];
  let fHasta = null;
  let diasHasta = 0;
  let rec = 1;
  let idxRifasHasta = idxRifas;
  if (proyeccion) {
    fHasta = aFecha(proyeccion.hasta);
    cuotas = cuotasFuturas(fecha, proyeccion.hasta);
    diasHasta = Math.max(0, diasEntre(aFecha(fecha), fHasta));
    rec = Math.min(1, Math.max(0, num(proyeccion.recuperacion ?? 1)));
    // Las rifas cuyo evento cae antes del cierre también quedan por cobrar.
    idxRifasHasta = indicesASocio(entrada, proyeccion.hasta).idxRifas;
  }

  return entrada.base.map((r) => {
    const int = idxInt.get(r.id);
    const aho = idxAho.get(r.id);
    const cuota = num(r.cuota_sostenimiento);
    let ahorro = num(r.ahorro);
    let intereses = num(r.intereses_pagados);
    let moraAhorro = aho?.mora ?? 0;
    let moraInt = int?.mora ?? 0;
    let ahorroProyectado = 0;
    let interesesProyectados = 0;

    if (proyeccion) {
      // Solo los préstamos propios: los intereses de un referido no son
      // aporte del socio que lo refirió (igual que en la liquidación real).
      const prestamos = (idxPrestamos.get(r.id) ?? []).filter((p) => p.socio_id === r.id);
      const futurasInt = prestamos.reduce(
        (a, p) => a + Math.round(p.saldo * num(p.tasa_interes)) * vencimientosEntre(p.fecha_desembolso, aFecha(fecha), fHasta),
        0,
      );
      const saldos = new Map(prestamos.map((p) => [p.id, p]));
      const interesesAtrasados = (int?.prestamos ?? []).filter((m) => m.socio_id === r.id).reduce((a, m) => {
        const p = saldos.get(m.prestamo_id);
        return a + m.sin_pagar * Math.round((p?.saldo ?? 0) * num(p?.tasa_interes));
      }, 0);
      const interesesRecuperados = Math.round(interesesAtrasados * rec);
      const ahorroRecuperado = Math.round((aho?.cuotas_sin_pagar ?? 0) * cuota * rec);
      ahorroProyectado = cuota * cuotas.length + ahorroRecuperado;
      interesesProyectados = futurasInt + interesesRecuperados;
      ahorro += ahorroProyectado;
      intereses += interesesProyectados;
      // Lo que no se recupera sigue sumando mora hasta el cierre.
      if (cfgMora.habilitada) {
        moraAhorro += Math.round((1 - rec) * (aho?.cuotas_cobrables ?? 0) * diasHasta * cfgMora.porDia);
        moraInt += Math.round((1 - rec) * (int?.cuotas_cobrables ?? 0) * diasHasta * cfgMora.porDia);
      }
    }

    const rifas = (proyeccion ? idxRifasHasta : idxRifas).get(r.id);
    const totalAportes = num(r.total_aportes) + ahorroProyectado + interesesProyectados;
    return {
      id: r.id,
      nombre: r.nombre,
      cuota_sostenimiento: cuota,
      ahorro,
      actividades: num(r.actividades),
      rifa_chance: num(r.rifa_chance),
      intereses_pagados: intereses,
      total_aportes: totalAportes,
      ahorro_proyectado: ahorroProyectado,
      intereses_proyectados: interesesProyectados,
      mora_ahorro_bruta: moraAhorro,
      mora_intereses_bruta: moraInt,
      deducc_prestamo_aplicada: params.prestamos?.modo === "no_descontar" ? 0 : num(r.deducc_prestamo),
      deducc_multas: num(r.deducc_multas),
      deducc_mora_ahorro: aplicarModo(moraAhorro, params.mora_ahorros),
      deducc_mora_intereses: aplicarModo(moraInt, params.mora_intereses),
      boletas_pendientes: rifas?.boletas ?? 0,
      deducc_rifas: descontarRifas ? rifas?.valor ?? 0 : 0,
      participacion_utilidad: 0,
      utilidad_por_ahorro: 0,
      utilidad_por_prestamo: 0,
      proporcion: 0,
      neto_a_recibir: 0,
    };
  });
}

function cerrar(filas, params) {
  const sum = (k) => filas.reduce((a, f) => a + num(f[k]), 0);
  const totalMoraAh = sum("deducc_mora_ahorro");
  const totalMoraInt = sum("deducc_mora_intereses");
  const utilidadTotal = sum("intereses_pagados") + totalMoraAh + totalMoraInt + sum("rifa_chance");

  const cfgUtil = params.utilidad ?? { modo: "toda" };
  let utilidadARepartir = utilidadTotal;
  let reserva = 0;
  if (cfgUtil.modo === "no_repartir") {
    utilidadARepartir = 0;
    reserva = utilidadTotal;
  } else if (cfgUtil.modo === "reserva") {
    reserva = Math.min(utilidadTotal, Math.max(0, Math.round(num(cfgUtil.reserva))));
    utilidadARepartir = utilidadTotal - reserva;
  } else if (cfgUtil.modo === "porcentaje") {
    utilidadARepartir = Math.round(utilidadTotal * num(cfgUtil.porcentaje));
    reserva = utilidadTotal - utilidadARepartir;
  }

  repartir(filas, utilidadARepartir, params.reparto?.modo ?? "proporcional_ahorro", params.reparto?.peso_prestamo);
  for (const f of filas) {
    f.neto_a_recibir =
      f.total_aportes +
      f.participacion_utilidad -
      f.deducc_prestamo_aplicada -
      f.deducc_multas -
      f.deducc_mora_ahorro -
      f.deducc_mora_intereses -
      f.deducc_rifas;
  }

  return {
    total_ahorros: sum("ahorro"),
    total_aportes: sum("total_aportes"),
    utilidad_total: utilidadTotal,
    utilidad_a_repartir: utilidadARepartir,
    utilidad_repartida: sum("participacion_utilidad"),
    reserva,
    total_prestamos: sum("deducc_prestamo_aplicada"),
    total_multas: sum("deducc_multas"),
    total_mora_ahorro_bruta: sum("mora_ahorro_bruta"),
    total_mora_intereses_bruta: sum("mora_intereses_bruta"),
    total_mora_ahorro_cobrada: totalMoraAh,
    total_mora_intereses_cobrada: totalMoraInt,
    total_rifas_descontadas: sum("deducc_rifas"),
    total_ahorro_proyectado: sum("ahorro_proyectado"),
    total_intereses_proyectados: sum("intereses_proyectados"),
    total_neto: sum("neto_a_recibir"),
    socios_negativos: filas.filter((f) => f.neto_a_recibir < 0).length,
    socios_positivos: filas.filter((f) => f.neto_a_recibir > 0).length,
  };
}

/**
 * Simula la liquidación. Con `params.proyeccion` proyecta al cierre
 * (`hasta`) y devuelve también el neto real a hoy para comparar.
 */
export function simularLiquidacion(entrada, params = {}) {
  const hoy = entrada.hoy || hoyISO();
  const fechaCorte = params.fecha_corte || hoy;
  const proyeccion = params.proyeccion?.hasta ? params.proyeccion : null;

  const filas = simularFilas(entrada, params, proyeccion ? hoy : fechaCorte, proyeccion);
  const totales = cerrar(filas, params);

  if (proyeccion) {
    const reales = simularFilas(entrada, params, hoy, null);
    const totReal = cerrar(reales, params);
    const netoReal = new Map(reales.map((f) => [f.id, f.neto_a_recibir]));
    for (const f of filas) {
      f.neto_real = netoReal.get(f.id) ?? 0;
      f.diferencia = f.neto_a_recibir - f.neto_real;
    }
    totales.total_neto_real = totReal.total_neto;
    totales.utilidad_real = totReal.utilidad_total;
    totales.cuotas_futuras = cuotasFuturas(hoy, proyeccion.hasta).length;
  }
  filas.sort((a, b) => b.neto_a_recibir - a.neto_a_recibir);

  return {
    parametros: {
      fecha_corte: proyeccion ? proyeccion.hasta : fechaCorte,
      mora_ahorros: params.mora_ahorros ?? { modo: "cobrar" },
      mora_intereses: params.mora_intereses ?? { modo: "cobrar" },
      prestamos: params.prestamos ?? { modo: "total" },
      utilidad: params.utilidad ?? { modo: "toda" },
      reparto: params.reparto ?? { modo: "proporcional_ahorro" },
      rifas: params.rifas ?? { modo: "descontar" },
      ...(proyeccion ? { proyeccion: { hasta: proyeccion.hasta, recuperacion: proyeccion.recuperacion ?? 1 } } : {}),
    },
    totales,
    socios: filas,
  };
}
