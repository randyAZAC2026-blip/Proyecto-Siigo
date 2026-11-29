import { api, esRifaPolla, type ActividadResumen } from "@/lib/dashboard/api";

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
 * Actividad propuesta: para Rifa chance, la rifa polla del periodo elegido
 * ("Rifa polla octubre …") o, si no hay, la del mes de la fecha; para
 * Actividades, la del mismo mes de la fecha.
 */
export function actividadPorDefecto(
  concepto: ConceptoConActividad,
  opciones: ActividadResumen[],
  periodoNombre: string | null,
  fecha: string,
): ActividadResumen | undefined {
  const mes = fecha.slice(0, 7);
  if (concepto === "RIFA_CHANCE") {
    const prefijo = periodoNombre ? `rifa polla ${periodoNombre.toLowerCase()}` : null;
    // La del periodo elegido; si no existe, la del mes de la fecha.
    return (
      (prefijo ? opciones.find((a) => a.nombre.toLowerCase().startsWith(prefijo)) : undefined) ??
      opciones.find((a) => (a.fecha_evento ?? "").slice(0, 7) === mes)
    );
  }
  const delMes = opciones.filter((a) => (a.fecha_evento ?? "").slice(0, 7) === mes);
  return delMes.find((a) => a.estado === "activa") ?? delMes[0];
}

/** Selector "¿A qué corresponde?" debajo de una línea de Rifa chance o Actividades. */
export function ActividadDeLinea({
  concepto,
  opciones,
  valor,
  onCambio,
}: {
  concepto: ConceptoConActividad;
  opciones: ActividadResumen[];
  /** Id de la actividad, o "" para "Sin actividad". */
  valor: string;
  onCambio: (id: string) => void;
}) {
  return (
    <div className="ml-1 flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
      <label htmlFor={`act-${concepto}`}>
        ¿A qué {concepto === "RIFA_CHANCE" ? "rifa polla" : "actividad"} corresponde?
      </label>
      <select
        id={`act-${concepto}`}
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
    </div>
  );
}

/**
 * Después de guardar el desglose: crea la boleta de cada aporte en la rifa
 * polla o actividad elegida. Devuelve las que no se pudieron crear (el pago ya
 * quedó guardado; se agregan a mano desde Actividades).
 */
export async function vincularAportes(
  creadas: { id: number; concepto: string; valor: number }[],
  actividadElegida: (concepto: string) => string,
  opcionesDe: (concepto: string) => ActividadResumen[],
  socioId: number,
  fecha: string | null,
): Promise<string[]> {
  const faltaron: string[] = [];
  for (const c of creadas) {
    const actId = actividadElegida(c.concepto);
    if (!actId) continue;
    try {
      await api.vincularAporteActividad({
        actividad_id: Number(actId),
        socio_id: socioId,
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
