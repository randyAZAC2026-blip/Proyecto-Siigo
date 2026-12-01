import type { PrestamoDetallado } from "@/lib/dashboard/api";

/**
 * Intereses de un préstamo según la regla de la natillera: cada mes se cobra
 * la tasa sobre el MONTO PRESTADO (fijo, aunque haya abonado capital).
 * Se cuenta un mes por cada aniversario mensual desde el desembolso que cae
 * antes de la fecha de corte; el mes en curso cuenta completo.
 */
export interface CalculoIntereses {
  tasa: number;
  /** Fecha de corte: la indicada, la del pago que saldó el capital, o hoy. */
  hasta: string;
  meses: number;
  interesMensual: number;
  debioPagar: number;
  pagado: number;
  /** debioPagar − pagado: positivo = debe; negativo = pagó de más. */
  diferencia: number;
  capitalAbonado: number;
  saldoCapital: number;
}

const dosDigitos = (n: number) => String(n).padStart(2, "0");

/** Suma meses a una fecha ISO; si el día no existe (31-feb), usa el último del mes. */
export function sumarMeses(fecha: string, n: number): string {
  const [a, m, d] = fecha.slice(0, 10).split("-").map(Number);
  const total = m - 1 + n;
  const anio = a + Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return `${anio}-${dosDigitos(mes + 1)}-${dosDigitos(Math.min(d, ultimo))}`;
}

/** Meses de interés entre el desembolso y la fecha de corte (mínimo 1). */
export function mesesDeInteres(desde: string, hasta: string): number {
  let n = 0;
  while (n < 600 && sumarMeses(desde, n) < hasta) n++;
  return Math.max(1, n);
}

/** Fecha del abono con el que el capital quedó en cero, o null si aún debe. */
export function fechaSaldado(p: PrestamoDetallado): string | null {
  let acumulado = 0;
  const abonos = p.abonos
    .filter((a) => a.capital > 0 && a.fecha)
    .sort((x, y) => x.fecha!.localeCompare(y.fecha!));
  for (const a of abonos) {
    acumulado += a.capital;
    if (acumulado >= p.monto_prestado) return a.fecha;
  }
  return null;
}

export function calcularIntereses(
  p: PrestamoDetallado,
  opciones: { tasa?: number | null; hasta?: string | null; tasaPorDefecto?: number | null; hoy?: string } = {},
): CalculoIntereses {
  const hoy = opciones.hoy ?? new Date().toISOString().slice(0, 10);
  const tasa = opciones.tasa ?? p.tasa ?? opciones.tasaPorDefecto ?? 0;
  const hasta = opciones.hasta || fechaSaldado(p) || hoy;
  const meses = p.fecha_desembolso ? mesesDeInteres(p.fecha_desembolso, hasta) : 0;
  const interesMensual = Math.round(tasa * p.monto_prestado);
  const debioPagar = meses * interesMensual;
  const pagado = p.abonos.reduce((t, a) => t + a.intereses, 0);
  const capitalAbonado = p.abonos.reduce((t, a) => t + a.capital, 0);
  return {
    tasa,
    hasta,
    meses,
    interesMensual,
    debioPagar,
    pagado,
    diferencia: debioPagar - pagado,
    capitalAbonado,
    saldoCapital: Math.max(0, p.monto_prestado - capitalAbonado),
  };
}
