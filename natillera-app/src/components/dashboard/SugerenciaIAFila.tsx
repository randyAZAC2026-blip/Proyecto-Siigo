import { AlertCircle, CheckCircle2, CircleHelp, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Periodo, SugerenciaIA } from "@/lib/dashboard/api";
import { formatCOP, formatFechaCorta, nombreConcepto } from "@/lib/natillera/format";

const ESTILO_CONFIANZA: Record<SugerenciaIA["confianza"], { clase: string; texto: string }> = {
  alta: { clase: "bg-[var(--status-good)]/10 text-[#0a6e0a]", texto: "Confianza alta" },
  media: { clase: "bg-[var(--status-warning)]/15 text-[#8a5d00]", texto: "Confianza media" },
  baja: { clase: "bg-[var(--color-border)] text-[var(--color-muted)]", texto: "Confianza baja" },
};

/** Una propuesta de la IA: movimiento del banco, socio y desglose sugeridos, y por qué. */
export function SugerenciaIAFila({
  sugerencia: s,
  marcada,
  onAlternar,
  periodos,
  periodoId,
  onPeriodo,
  onEditar,
  ocupado,
}: {
  sugerencia: SugerenciaIA;
  marcada: boolean;
  onAlternar: () => void;
  periodos: Periodo[];
  periodoId: string;
  onPeriodo: (id: string) => void;
  onEditar: () => void;
  ocupado: boolean;
}) {
  const aprobable = s.lineas.length > 0;
  const esSalida = s.monto < 0;
  const confianza = ESTILO_CONFIANZA[s.confianza];
  const Icono = s.confianza === "alta" ? CheckCircle2 : s.confianza === "media" ? AlertCircle : CircleHelp;

  return (
    <tr className="border-t border-[var(--color-border)] align-top hover:bg-[var(--color-primary)]/[0.03]">
      <td className="p-2">
        <input
          type="checkbox"
          aria-label={`Aprobar la propuesta del movimiento del ${s.fecha}`}
          checked={marcada && aprobable}
          disabled={!aprobable || ocupado}
          onChange={onAlternar}
          className="accent-[var(--color-primary)] disabled:opacity-40"
        />
      </td>
      <td className="max-w-[14rem] p-2">
        <div className="tabular-nums text-[var(--color-muted)]">{formatFechaCorta(s.fecha)}</div>
        <div className="truncate" title={s.descripcion ?? ""}>
          {s.descripcion ?? "—"}
        </div>
        {s.dependencia && <div className="tabular-nums text-[var(--color-muted)]">Cuenta {s.dependencia}</div>}
      </td>
      <td
        className={`whitespace-nowrap p-2 text-right font-semibold tabular-nums ${
          esSalida ? "text-[var(--color-destructive)]" : "text-[var(--color-text)]"
        }`}
      >
        {esSalida ? "−" : ""}
        {formatCOP(Math.abs(s.monto))}
      </td>
      <td className="p-2">
        <div className="font-medium">{s.socio_nombre}</div>
        {aprobable ? (
          <ul className="mt-0.5 space-y-0.5 text-[var(--color-muted)]">
            {s.lineas.map((l) => {
              // En una salida, lo que no es préstamo se descontó: resta.
              const resta = (l.concepto === "PRESTAMO") !== esSalida;
              return (
                <li key={l.concepto} className="flex justify-between gap-3">
                  <span>{nombreConcepto(l.concepto)}</span>
                  <span className="tabular-nums text-[var(--color-text)]">
                    {resta ? "−" : ""}
                    {formatCOP(l.valor)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-0.5 text-[var(--color-muted)]">Solo identificó al socio. Reparte el valor con Editar.</div>
        )}
      </td>
      <td className="p-2">
        <select
          aria-label="Periodo del pago"
          value={periodoId}
          onChange={(e) => onPeriodo(e.target.value)}
          disabled={!aprobable || ocupado}
          className="h-7 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-1.5 text-xs disabled:opacity-40"
        >
          <option value="">Sin periodo</option>
          {periodos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </select>
      </td>
      <td className="max-w-[16rem] p-2">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${confianza.clase}`}
        >
          <Icono className="size-3" aria-hidden />
          {confianza.texto}
        </span>
        <div className="mt-1 text-[var(--color-muted)]">{s.razon}</div>
      </td>
      <td className="p-2 text-right">
        <Button variant="ghost" size="xs" onClick={onEditar} disabled={ocupado}>
          <Pencil />
          Editar
        </Button>
      </td>
    </tr>
  );
}
