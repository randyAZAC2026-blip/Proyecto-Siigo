import { api, esRifaPolla, type ActividadResumen, type Periodo } from "@/lib/dashboard/api";
import { periodoDeActividad } from "@/lib/dashboard/periodos";

/** Conceptos de entrada que se unen como boleta a una rifa polla o actividad. */
export const CONCEPTOS_CON_ACTIVIDAD = ["RIFA_CHANCE", "ACTIVIDADES"] as const;
export type ConceptoConActividad = (typeof CONCEPTOS_CON_ACTIVIDAD)[number];

export const esConceptoConActividad = (c: string): c is ConceptoConActividad =>
  (CONCEPTOS_CON_ACTIVIDAD as readonly string[]).includes(c);

/** Rifa chance va a la rifa polla; Actividades, a las demás actividades. */
export function actividadesDelConcepto(concepto: ConceptoConActividad, todas: ActividadResumen[]) {
  return todas
    .filter((a) => a.estado !== "cancelada" && esRifaPolla(a) === (concepto === "RIFA_CHANCE"))
    .sort((a, b) => (b.fecha_evento ?? "").localeCompare(a.fecha_evento ?? ""));
}

/**
 * Actividad propuesta: la del periodo (mes) elegido, no la del día del pago:
 * quien paga el 1-sep las boletas de agosto va a la de agosto. Para
 * Actividades, si ese mes no tiene, la activa más reciente (p. ej. una rifa
 * que se sigue pagando después de su fecha). La rifa polla no se adivina: si
 * el mes no tiene la suya, queda sin rifa polla.
 */
export function actividadPorDefecto(
  concepto: ConceptoConActividad,
  opciones: ActividadResumen[],
  periodo: Periodo | undefined,
  periodos: Periodo[],
): ActividadResumen | undefined {
  const delMes = periodo ? opciones.filter((a) => periodoDeActividad(a, periodos)?.id === periodo.id) : [];
  const propuesta = delMes.find((a) => a.estado === "activa") ?? delMes[0];
  if (propuesta || concepto === "RIFA_CHANCE") return propuesta;
  return opciones.find((a) => a.estado === "activa");
}

/** Selector "¿A qué corresponde?" debajo de una línea de Rifa chance o Actividades. */
export function ActividadDeLinea({
  idSelector,
  concepto,
  opciones,
  valor,
  mes,
  onCambio,
}: {
  /** Id único del selector (puede haber varias líneas del mismo concepto). */
  idSelector: string;
  concepto: ConceptoConActividad;
  opciones: ActividadResumen[];
  /** Id de la actividad, o "" para "Sin actividad". */
  valor: string;
  /** Periodo de la actividad elegida: el mes en que queda el pago. */
  mes?: string;
  onCambio: (id: string) => void;
}) {
  return (
    <div className="ml-1 flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
      <label htmlFor={idSelector}>
        ¿A qué {concepto === "RIFA_CHANCE" ? "rifa polla" : "actividad"} corresponde?
      </label>
      <select
        id={idSelector}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        className="h-7 min-w-[14rem] rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-xs text-[var(--color-text)]"
      >
        <option value="">Sin {concepto === "RIFA_CHANCE" ? "rifa polla" : "actividad"}</option>
        {opciones.map((a) => (
          <option key={a.id} value={a.id}>
            {a.nombre}
          </option>
        ))}
      </select>
      {mes && <span>Se registra en el mes de {mes}.</span>}
    </div>
  );
}

/**
 * Después de guardar el desglose: crea la boleta de cada aporte en la rifa
 * polla o actividad elegida, a nombre del socio de ese aporte (un mismo pago
 * puede ser de varios socios). Devuelve las que no se pudieron crear (el pago
 * ya quedó guardado; se agregan a mano desde Actividades).
 */
export async function vincularAportes(
  creadas: { id: number; concepto: string; valor: number; socio_id: number; indice?: number }[],
  actividadElegida: (c: { concepto: string; socio_id: number; indice?: number }) => string,
  opcionesDe: (concepto: string) => ActividadResumen[],
  fecha: string | null,
): Promise<string[]> {
  const faltaron: string[] = [];
  for (const c of creadas) {
    const actId = actividadElegida(c);
    if (!actId) continue;
    try {
      await api.vincularAporteActividad({
        actividad_id: Number(actId),
        socio_id: c.socio_id,
        transaccion_id: c.id,
        valor: c.valor,
        fecha,
      });
    } catch (err) {
      const nombre = opcionesDe(c.concepto).find((a) => String(a.id) === actId)?.nombre ?? actId;
      faltaron.push(`${nombre}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return faltaron;
}
