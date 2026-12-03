import { useState } from "react";
import { AlertCircle, Landmark, Plus, Shuffle, Ticket, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { api, type LineaReparto, type Periodo, type Socio } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import { mesLargo } from "@/lib/natillera/controlPagos";
import { RepartirPagoForm } from "@/components/control/RepartirPagoForm";

/**
 * Los pagos de una celda de Control de pagos (socio · concepto · mes). En
 * ahorro, rifa y actividades cada pago se puede repartir entre socios o meses,
 * mover a otro socio, corregir su valor o quitar.
 */
export function PagosCeldaModal({
  socio,
  concepto,
  nombreConcepto,
  periodo,
  editable,
  registrable,
  socios,
  periodos,
  onCerrar,
  onCambio,
  onRegistrar,
}: {
  socio: { id: number; nombre: string };
  concepto: string;
  nombreConcepto: string;
  periodo: Periodo;
  editable: boolean;
  registrable: boolean;
  socios: Socio[];
  periodos: Periodo[];
  onCerrar: () => void;
  /** Algo cambió: recargar las tablas. */
  onCambio: () => void;
  onRegistrar: () => void;
}) {
  const pagos = useApi(() => api.pagosDeCelda(socio.id, concepto, periodo.id), [socio.id, concepto, periodo.id]);
  const [editando, setEditando] = useState<number | null>(null);
  const [quitando, setQuitando] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const total = (pagos.data ?? []).reduce((t, p) => t + p.valor, 0);

  async function repartir(id: number, lineas: LineaReparto[]) {
    await api.repartirPago(id, lineas);
    setEditando(null);
    onCambio();
    pagos.reload();
  }

  async function quitar(id: number) {
    setOcupado(true);
    setError(null);
    try {
      await api.repartirPago(id, []);
      setQuitando(null);
      onCambio();
      pagos.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {nombreConcepto} · {mesLargo(periodo.nombre)}
          </DialogTitle>
          <DialogDescription>
            {socio.nombre} · {pagos.data ? `${pagos.data.length} pago(s) por ${formatCOP(total)}` : "Cargando…"}
          </DialogDescription>
        </DialogHeader>

        {pagos.error && <p className="text-sm text-[var(--color-destructive)]">{pagos.error}</p>}

        <ul className="space-y-3">
          {(pagos.data ?? []).map((p) => {
            const unido = p.banco.reduce((t, b) => t + b.valor, 0);
            return (
              <li key={p.id} className="space-y-2 rounded-lg border border-[var(--color-border)] p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold tabular-nums">{formatCOP(p.valor)}</div>
                    <div className="text-xs text-[var(--color-muted)]">
                      Pagado {formatFechaCorta(p.fecha_pago)} · #{p.id}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {unido > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--color-primary)]">
                          <Landmark className="size-3" /> Unido al banco · {formatCOP(unido)}
                        </span>
                      )}
                      {p.boletas > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-warning)]/15 px-2 py-0.5 text-[10px] font-medium text-[#7a5418]">
                          <Ticket className="size-3" /> {p.boletas} boleta(s)
                        </span>
                      )}
                    </div>
                    {p.notas && <p className="mt-1 text-[11px] text-[var(--color-muted)]">{p.notas}</p>}
                  </div>
                  {editable && editando !== p.id && quitando !== p.id && (
                    <div className="flex gap-1">
                      <Button variant="outline" size="sm" onClick={() => setEditando(p.id)}>
                        <Shuffle className="size-4" /> Repartir / mover
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Quitar pago"
                        className="text-[var(--color-destructive)]"
                        onClick={() => setQuitando(p.id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  )}
                </div>

                {quitando === p.id && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[var(--color-destructive)]/5 p-2 text-xs">
                    <span className="text-[var(--color-destructive)]">
                      ¿Quitar este pago de {formatCOP(p.valor)}?
                      {unido > 0 && " El movimiento del banco vuelve a quedar pendiente."}
                      {p.boletas > 0 && " Sus boletas quedan sin pagar."}
                    </span>
                    <span className="flex gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setQuitando(null)} disabled={ocupado}>
                        No
                      </Button>
                      <Button variant="destructive" size="sm" onClick={() => quitar(p.id)} disabled={ocupado}>
                        Sí, quitar
                      </Button>
                    </span>
                  </div>
                )}

                {editando === p.id && (
                  <RepartirPagoForm
                    valorOriginal={p.valor}
                    socioId={socio.id}
                    periodoId={periodo.id}
                    socios={socios}
                    periodos={periodos}
                    mesFijo={p.boletas > 0}
                    totalFijo={unido > 0 || p.boletas > 0}
                    motivoTotalFijo={
                      unido > 0
                        ? `Está unido al banco por ${formatCOP(unido)}: reparte el mismo total, o quítalo del banco primero.`
                        : `Tiene boletas: reparte el mismo total (${formatCOP(p.valor)}).`
                    }
                    onGuardar={(lineas) => repartir(p.id, lineas)}
                    onCancelar={() => setEditando(null)}
                  />
                )}
              </li>
            );
          })}
          {pagos.data?.length === 0 && (
            <li className="py-4 text-center text-sm text-[var(--color-muted)]">Ya no hay pagos en esta celda.</li>
          )}
        </ul>

        {!editable && (
          <p className="flex items-start gap-1.5 text-xs text-[var(--color-muted)]">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            Los pagos de préstamos se corrigen desde Préstamos.
          </p>
        )}
        {error && <p className="text-sm text-[var(--color-destructive)]">{error}</p>}

        <DialogFooter>
          {registrable && (
            <Button variant="outline" onClick={onRegistrar}>
              <Plus className="size-4" /> Registrar otro pago
            </Button>
          )}
          <Button onClick={onCerrar}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
