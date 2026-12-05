import type { HistorialSocio, PrestamoDetallado } from "@/lib/dashboard/api";

/** Una fila del recibo: lo que el socio movió en un mes. */
export interface FilaReciboMes {
  mes: string;
  ahorro: number;
  rifa: number;
  /** Ahorro + rifa chance (fusionados). */
  ahorroRifa: number;
  actividades: number;
  prestado: number;
  abonos: number;
  intereses: number;
}

export interface PrestamoRecibo {
  id: number;
  fecha: string | null;
  monto: number;
  abonado: number;
  debe: number;
  intereses: number;
}

const vacia = (mes: string): FilaReciboMes => ({
  mes,
  ahorro: 0,
  rifa: 0,
  ahorroRifa: 0,
  actividades: 0,
  prestado: 0,
  abonos: 0,
  intereses: 0,
});

/**
 * Agrupa los pagos del socio por mes, en el orden de los periodos. El ahorro
 * bloqueado no suma (igual que en el resto de la app). Los meses sin nada se omiten.
 */
export function filasPorMes(historial: HistorialSocio["historial"], ordenMeses: string[]): FilaReciboMes[] {
  const porMes = new Map<string, FilaReciboMes>();
  for (const t of historial) {
    if (t.bloqueado) continue;
    const mes = t.periodo ?? "SIN MES";
    const f = porMes.get(mes) ?? vacia(mes);
    if (t.concepto === "AHORRO") f.ahorro += t.valor;
    else if (t.concepto === "RIFA_CHANCE") f.rifa += t.valor;
    else if (t.concepto === "ACTIVIDADES") f.actividades += t.valor;
    else if (t.concepto === "PRESTAMO") f.prestado += t.valor;
    else if (t.concepto === "ABONO_PRESTAMO") f.abonos += t.valor;
    else if (t.concepto === "INTERESES_PRESTAMO") f.intereses += t.valor;
    else continue;
    f.ahorroRifa = f.ahorro + f.rifa;
    porMes.set(mes, f);
  }
  const posicion = (m: string) => {
    const i = ordenMeses.indexOf(m);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...porMes.values()].sort((a, b) => posicion(a.mes) - posicion(b.mes));
}

/** Suma de cada columna. */
export function totalFilas(filas: FilaReciboMes[]): FilaReciboMes {
  return filas.reduce(
    (t, f) => ({
      mes: "TOTAL",
      ahorro: t.ahorro + f.ahorro,
      rifa: t.rifa + f.rifa,
      ahorroRifa: t.ahorroRifa + f.ahorroRifa,
      actividades: t.actividades + f.actividades,
      prestado: t.prestado + f.prestado,
      abonos: t.abonos + f.abonos,
      intereses: t.intereses + f.intereses,
    }),
    vacia("TOTAL"),
  );
}

/** Préstamos del socio con lo abonado y lo que debe hoy. */
export function prestamosRecibo(prestamos: PrestamoDetallado[]): PrestamoRecibo[] {
  return prestamos
    .filter((p) => p.monto_prestado > 0)
    .map((p) => {
      const abonado = p.abonos.reduce((t, a) => t + a.capital, 0);
      return {
        id: p.prestamo_id,
        fecha: p.fecha_desembolso,
        monto: p.monto_prestado,
        abonado,
        debe: Math.max(0, p.monto_prestado - abonado),
        intereses: p.abonos.reduce((t, a) => t + a.intereses, 0),
      };
    });
}
