import type { PrestamoDetallado, TasasPrestamo } from "@/lib/dashboard/api";
import { calcularIntereses } from "@/lib/natillera/interesesPrestamo";

/** Un préstamo en la liquidación de préstamos. */
export interface LineaPrestamo {
  prestamo_id: number;
  fecha: string | null;
  tasa: number;
  prestado: number;
  abonado: number;
  /** Capital que debe hoy. */
  saldo: number;
  /** Intereses que se causaron según la regla (corte mensual sobre el saldo). */
  causados: number;
  pagados: number;
  /** Causados − pagados: positivo = debe intereses; negativo = pagó de más. */
  diferencia: number;
  proximoCorte: string | null;
  interesMensual: number;
}

/** Un socio (o referido) con todos sus préstamos. */
export interface LiquidacionPrestamosSocio {
  socio_id: number;
  socio: string;
  /** Socio que lo recomendó, si es un referido. */
  responsable: string | null;
  prestamos: LineaPrestamo[];
  prestado: number;
  abonado: number;
  saldo: number;
  causados: number;
  pagados: number;
  /** Intereses que debe (0 si va al día o pagó de más). */
  interesesDebe: number;
  /** Intereses pagados de más (0 si no). */
  interesesAFavor: number;
  /** Intereses pendientes registrados en Control de pagos (los que descuenta la liquidación). */
  registrados: number;
  /** Capital + intereses que debe. */
  totalDebe: number;
}

/** Tasa de un préstamo: la guardada; si no tiene, la de socios o la de referidos. */
function tasaDe(p: PrestamoDetallado, tasas: TasasPrestamo | null): number | null {
  const esReferido = p.responsable != null && p.responsable !== p.socio;
  return esReferido ? (tasas?.referidos ?? tasas?.socios ?? null) : (tasas?.socios ?? null);
}

/**
 * Agrupa los préstamos por deudor y calcula, con la regla de intereses de la
 * natillera, cuánto debe cada uno de capital y de intereses.
 */
export function liquidarPrestamos(
  prestamos: PrestamoDetallado[],
  tasas: TasasPrestamo | null,
  registrados: Map<number, number> = new Map(),
  hoy?: string,
): LiquidacionPrestamosSocio[] {
  const porSocio = new Map<number, LiquidacionPrestamosSocio>();
  for (const p of prestamos) {
    if (p.monto_prestado <= 0) continue;
    const c = calcularIntereses(p, { tasaPorDefecto: tasaDe(p, tasas), hoy });
    const linea: LineaPrestamo = {
      prestamo_id: p.prestamo_id,
      fecha: p.fecha_desembolso,
      tasa: c.tasa,
      prestado: p.monto_prestado,
      abonado: c.capitalAbonado,
      saldo: c.saldoCapital,
      causados: c.debioPagar,
      pagados: c.pagado,
      diferencia: c.diferencia,
      proximoCorte: c.proximoCorte,
      interesMensual: c.interesMensual,
    };
    const s =
      porSocio.get(p.socio_id) ??
      ({
        socio_id: p.socio_id,
        socio: p.socio,
        responsable: p.responsable != null && p.responsable !== p.socio ? p.responsable : null,
        prestamos: [],
        prestado: 0,
        abonado: 0,
        saldo: 0,
        causados: 0,
        pagados: 0,
        interesesDebe: 0,
        interesesAFavor: 0,
        registrados: registrados.get(p.socio_id) ?? 0,
        totalDebe: 0,
      } satisfies LiquidacionPrestamosSocio);
    s.prestamos.push(linea);
    s.prestado += linea.prestado;
    s.abonado += linea.abonado;
    s.saldo += linea.saldo;
    s.causados += linea.causados;
    s.pagados += linea.pagados;
    porSocio.set(p.socio_id, s);
  }
  for (const s of porSocio.values()) {
    const dif = s.causados - s.pagados;
    s.interesesDebe = Math.max(0, dif);
    s.interesesAFavor = Math.max(0, -dif);
    s.totalDebe = s.saldo + s.interesesDebe;
    s.prestamos.sort((a, b) => (a.fecha ?? "").localeCompare(b.fecha ?? "") || a.prestamo_id - b.prestamo_id);
  }
  return [...porSocio.values()].sort((a, b) => b.totalDebe - a.totalDebe || a.socio.localeCompare(b.socio));
}

/** Totales de una lista de socios. */
export function totalesLiquidacionPrestamos(filas: LiquidacionPrestamosSocio[]) {
  return filas.reduce(
    (t, f) => ({
      prestamos: t.prestamos + f.prestamos.length,
      prestado: t.prestado + f.prestado,
      abonado: t.abonado + f.abonado,
      saldo: t.saldo + f.saldo,
      causados: t.causados + f.causados,
      pagados: t.pagados + f.pagados,
      interesesDebe: t.interesesDebe + f.interesesDebe,
      interesesAFavor: t.interesesAFavor + f.interesesAFavor,
      registrados: t.registrados + f.registrados,
      totalDebe: t.totalDebe + f.totalDebe,
    }),
    { prestamos: 0, prestado: 0, abonado: 0, saldo: 0, causados: 0, pagados: 0, interesesDebe: 0, interesesAFavor: 0, registrados: 0, totalDebe: 0 },
  );
}
