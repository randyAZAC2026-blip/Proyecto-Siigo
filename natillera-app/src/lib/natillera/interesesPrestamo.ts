import type { PrestamoDetallado } from "@/lib/dashboard/api";

/**
 * Intereses de un préstamo según la regla de la natillera:
 *   · Corte cada mes el mismo día del desembolso.
 *   · El interés del primer mes se descuenta al prestar (tasa × monto).
 *   · Desde el segundo mes: tasa × saldo de capital en ese corte (si abonó
 *     antes del corte, el interés de ese mes ya baja).
 * Se causan cortes hasta la fecha de corte indicada, el pago que saldó el
 * capital o hoy (lo que corresponda).
 */
export interface CorteInteres {
  /** 0 = el del desembolso (descontado al prestar). */
  n: number;
  fecha: string;
  /** Saldo de capital sobre el que se cobra. */
  saldo: number;
  interes: number;
}

export interface CalculoIntereses {
  tasa: number;
  /** Hasta cuándo se causan cortes: la indicada, la del pago que saldó el capital, o hoy. */
  hasta: string;
  cortes: CorteInteres[];
  /** Interés del próximo corte con el saldo de hoy (0 si ya pagó el capital). */
  interesMensual: number;
  proximoCorte: string | null;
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

/** Saldo de capital después de los abonos hechos hasta esa fecha (incluida). */
export function saldoAl(p: PrestamoDetallado, fecha: string): number {
  const abonado = p.abonos.filter((a) => a.fecha && a.fecha <= fecha).reduce((t, a) => t + a.capital, 0);
  return Math.max(0, p.monto_prestado - abonado);
}

export function calcularIntereses(
  p: PrestamoDetallado,
  opciones: { tasa?: number | null; hasta?: string | null; tasaPorDefecto?: number | null; hoy?: string } = {},
): CalculoIntereses {
  const hoy = opciones.hoy ?? new Date().toISOString().slice(0, 10);
  const tasa = opciones.tasa ?? p.tasa ?? opciones.tasaPorDefecto ?? 0;
  const hasta = opciones.hasta || fechaSaldado(p) || hoy;
  const capitalAbonado = p.abonos.reduce((t, a) => t + a.capital, 0);
  const saldoCapital = Math.max(0, p.monto_prestado - capitalAbonado);

  const cortes: CorteInteres[] = [];
  if (p.fecha_desembolso && p.monto_prestado > 0) {
    cortes.push({ n: 0, fecha: p.fecha_desembolso, saldo: p.monto_prestado, interes: Math.round(tasa * p.monto_prestado) });
    for (let n = 1; n < 600; n++) {
      const fecha = sumarMeses(p.fecha_desembolso, n);
      if (fecha > hasta) break;
      const saldo = saldoAl(p, fecha);
      if (saldo <= 0) break;
      cortes.push({ n, fecha, saldo, interes: Math.round(tasa * saldo) });
    }
  }

  let proximoCorte: string | null = null;
  if (p.fecha_desembolso && saldoCapital > 0) {
    for (let n = 1; n < 600; n++) {
      const f = sumarMeses(p.fecha_desembolso, n);
      if (f > hoy) {
        proximoCorte = f;
        break;
      }
    }
  }

  const debioPagar = cortes.reduce((t, c) => t + c.interes, 0);
  const pagado = p.abonos.reduce((t, a) => t + a.intereses, 0);
  return {
    tasa,
    hasta,
    cortes,
    interesMensual: Math.round(tasa * saldoCapital),
    proximoCorte,
    debioPagar,
    pagado,
    diferencia: debioPagar - pagado,
    capitalAbonado,
    saldoCapital,
  };
}
