import type { ActividadResumen, Periodo } from "@/lib/dashboard/api";

const MESES = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
];

/**
 * Periodo al que corresponde un pago hecho en `fecha`: el primero cuyo corte
 * de ahorro no ha pasado (un pago del 1-sep cuenta para AGOSTO, que corta el
 * 5-sep). Así se llevaba en el Excel.
 */
export function periodoPorCorte(fecha: string, periodos: Periodo[]): Periodo | undefined {
  const conCorte = periodos
    .filter((p) => p.fecha_corte_ahorro)
    .sort((a, b) => a.fecha_corte_ahorro!.localeCompare(b.fecha_corte_ahorro!));
  return conCorte.find((p) => p.fecha_corte_ahorro! >= fecha) ?? conCorte[conCorte.length - 1];
}

/** Periodo (mes) de una actividad: el de su fecha, no el del día en que se paga. */
export function periodoDeActividad(
  actividad: Pick<ActividadResumen, "fecha_evento"> | undefined,
  periodos: Periodo[],
): Periodo | undefined {
  if (!actividad?.fecha_evento) return undefined;
  const mes = MESES[Number(actividad.fecha_evento.slice(5, 7)) - 1];
  return periodos.find((p) => p.nombre.toUpperCase() === mes);
}
