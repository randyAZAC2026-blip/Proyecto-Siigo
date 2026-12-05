import { CheckCircle2, Circle, HandCoins, Medal, Trophy } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { formatCOP, formatFechaCorta, nombreConcepto } from "@/lib/natillera/format";
import type { ActividadBoleta } from "@/lib/dashboard/api";

/**
 * Boletas de una actividad: pagada, número, persona, ganadora y premio.
 * Una boleta con el premio pagado no deja cambiar su trofeo: primero se
 * anula el pago (efectivo) o se deshace el desglose en Banco.
 */
export function TablaBoletas({
  boletas,
  onToggle,
  onGanadora,
  onPagarPremio,
  onAnularPremio,
  puedePagarPremios,
}: {
  boletas: ActividadBoleta[];
  onToggle: (b: ActividadBoleta) => void;
  onGanadora: (b: ActividadBoleta, premio: "mayor" | "segundo" | null) => void;
  onPagarPremio: (b: ActividadBoleta) => void;
  onAnularPremio: (b: ActividadBoleta) => void;
  /** Pagar premios solo existe con la base en la nube. */
  puedePagarPremios: boolean;
}) {
  if (boletas.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-[var(--color-muted)]">
        No hay boletas que coincidan con el filtro.
      </div>
    );
  }
  // Las rifas con número de 4 cifras ganan por las 2 primeras o las 2 últimas.
  const conCifras = boletas.some((b) => b.numero.length === 4);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-14 text-center">Pagada</TableHead>
          <TableHead>Número</TableHead>
          <TableHead>Persona</TableHead>
          {conCifras && <TableHead className="text-center">Cifras</TableHead>}
          <TableHead className="text-center">Fecha pago</TableHead>
          <TableHead className="text-center">Ganadora</TableHead>
          {puedePagarPremios && <TableHead className="text-center">Premio</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {boletas.map((b) => {
          const nombre = b.socio_nombre ?? b.nombre_externo ?? "—";
          const pagado = b.premio_transaccion_id != null;
          return (
            <TableRow key={b.id} className={b.es_ganadora ? "bg-[var(--color-primary)]/5" : ""}>
              <TableCell className="text-center p-1">
                <button
                  onClick={() => onToggle(b)}
                  className="rounded-md p-1 hover:bg-[var(--color-primary)]/10 transition-colors"
                  title={b.pagada ? "Marcar como pendiente" : "Marcar como pagada"}
                >
                  {b.pagada ? (
                    <CheckCircle2 className="size-5 text-[var(--color-success)]" />
                  ) : (
                    <Circle className="size-5 text-[var(--color-muted)]" />
                  )}
                </button>
              </TableCell>
              <TableCell className="font-mono font-bold text-sm">{b.numero}</TableCell>
              <TableCell className="text-xs">
                <div>{nombre}</div>
                {b.notas && <div className="text-[11px] text-[var(--color-muted)]">{b.notas}</div>}
              </TableCell>
              {conCifras && (
                <TableCell className="text-center text-[11px] text-[var(--color-muted)] tabular-nums">
                  {b.numero.slice(0, 2)} · {b.numero.slice(2)}
                </TableCell>
              )}
              <TableCell className="text-center text-[11px] text-[var(--color-muted)]">
                {b.fecha_pago ?? "—"}
              </TableCell>
              <TableCell className="text-center">
                <div className="flex items-center justify-center gap-1">
                  <button
                    onClick={() => onGanadora(b, b.premio_tipo === "mayor" ? null : "mayor")}
                    disabled={pagado}
                    className={`rounded p-1 transition-colors disabled:cursor-not-allowed ${
                      b.premio_tipo === "mayor"
                        ? "bg-[var(--color-primary)] text-[var(--color-surface)]"
                        : "text-[var(--color-muted)] hover:text-[var(--color-primary)] disabled:opacity-40"
                    }`}
                    title={pagado ? "El premio ya se pagó" : "Premio mayor"}
                  >
                    <Trophy className="size-4" />
                  </button>
                  <button
                    onClick={() => onGanadora(b, b.premio_tipo === "segundo" ? null : "segundo")}
                    disabled={pagado}
                    className={`rounded p-1 transition-colors disabled:cursor-not-allowed ${
                      b.premio_tipo === "segundo"
                        ? "bg-[var(--color-muted)] text-[var(--color-surface)]"
                        : "text-[var(--color-muted)] hover:text-[var(--color-text)] disabled:opacity-40"
                    }`}
                    title={pagado ? "El premio ya se pagó" : "Segundo premio"}
                  >
                    <Medal className="size-4" />
                  </button>
                </div>
              </TableCell>
              {puedePagarPremios && (
                <TableCell className="text-center text-xs">
                  {!b.es_ganadora ? (
                    <span className="text-[var(--color-muted)]">—</span>
                  ) : pagado ? (
                    <div className="space-y-0.5">
                      <div className="font-semibold tabular-nums text-[var(--color-success)]">
                        Pagado {formatCOP(b.premio_valor ?? 0)}
                      </div>
                      <div className="text-[11px] text-[var(--color-muted)]">{formatFechaCorta(b.premio_fecha)}</div>
                      <RepartoPremio boleta={b} />
                      <button
                        onClick={() => onAnularPremio(b)}
                        className="text-[11px] text-[var(--color-destructive)] underline-offset-2 hover:underline"
                      >
                        Anular
                      </button>
                    </div>
                  ) : (
                    <Button size="xs" onClick={() => onPagarPremio(b)}>
                      <HandCoins />
                      Pagar premio
                    </Button>
                  )}
                </TableCell>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** Cómo quedó el premio: lo entregado y lo que el ganador abonó. */
function RepartoPremio({ boleta }: { boleta: ActividadBoleta }) {
  const abonos = boleta.premio_abonos ?? [];
  if (abonos.length === 0) return null;
  const entregado = (boleta.premio_valor ?? 0) - abonos.reduce((t, a) => t + a.valor, 0);
  return (
    <ul className="text-[11px] text-[var(--color-muted)] tabular-nums">
      {entregado > 0 && <li>Entregado {formatCOP(entregado)}</li>}
      {abonos.map((a) => (
        <li key={a.concepto}>
          {nombreConcepto(a.concepto)} {formatCOP(a.valor)}
        </li>
      ))}
    </ul>
  );
}
