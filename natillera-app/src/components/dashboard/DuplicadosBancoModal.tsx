import { useEffect, useMemo, useState } from "react";
import { CircleCheck, CopyX, Link2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import { buscarDuplicados } from "@/lib/natillera/duplicadosBanco";

/**
 * Movimientos del banco cargados dos veces (misma fecha, monto, descripción,
 * cuenta y saldo). Las copias sin unir a pagos vienen marcadas; el original se
 * queda siempre. Se borran solo las marcadas.
 */
export function DuplicadosBancoModal({ onClose, onBorrados }: { onClose: () => void; onBorrados: () => void }) {
  const movs = useApi(() => api.movimientosParaDuplicados(), []);
  const grupos = useMemo(() => buscarDuplicados(movs.data ?? []), [movs.data]);
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [confirmar, setConfirmar] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ borrados: number[]; omitidos: { id: number; motivo: string }[] } | null>(
    null,
  );

  // Copias sin unir a pagos: marcadas de entrada.
  useEffect(() => {
    setMarcados(new Set(grupos.flatMap((g) => g.filas.filter((f) => f.copiaDe != null && !f.unido).map((f) => f.id))));
  }, [grupos]);

  const alternar = (id: number) =>
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function borrar() {
    setBorrando(true);
    setError(null);
    try {
      const r = await api.borrarDuplicadosBanco([...marcados]);
      setResultado(r);
      setConfirmar(false);
      onBorrados();
      movs.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBorrando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CopyX className="size-5 text-[var(--color-primary)]" /> Revisar duplicados
          </DialogTitle>
          <DialogDescription>
            Movimientos cargados dos veces: misma fecha, monto, descripción y cuenta de origen (y mismo saldo, si lo
            trae). Pagos iguales desde cuentas distintas no aparecen aquí. El primero siempre se queda.
          </DialogDescription>
        </DialogHeader>

        {resultado && (
          <div className="flex items-start gap-2 rounded-md bg-[var(--color-success)]/10 p-3 text-sm">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-[var(--color-success)]" />
            <div>
              Borrados {resultado.borrados.length} movimiento(s).
              {resultado.omitidos.map((o) => (
                <div key={o.id} className="text-xs text-[var(--color-muted)]">
                  #{o.id} no se borró: {o.motivo}.
                </div>
              ))}
            </div>
          </div>
        )}
        {movs.error && <p className="text-sm text-[var(--color-destructive)]">{movs.error}</p>}
        {movs.loading && !movs.data && <p className="text-sm text-[var(--color-muted)]">Buscando…</p>}
        {movs.data && grupos.length === 0 && (
          <p className="py-6 text-center text-sm text-[var(--color-muted)]">No hay movimientos duplicados. 🎉</p>
        )}

        <ul className="space-y-3">
          {grupos.map((g) => (
            <li key={g.clave} className="rounded-lg border border-[var(--color-border)] p-3">
              <div className="mb-2 text-sm font-medium">
                {formatFechaCorta(g.fecha)} · <span className="tabular-nums">{formatCOP(g.monto)}</span> ·{" "}
                <span className="text-[var(--color-muted)]">{g.descripcion ?? "sin descripción"}</span> ·{" "}
                {g.filas.length} veces
              </div>
              <ul className="space-y-1">
                {g.filas.map((f) => {
                  const puede = f.copiaDe != null && !f.unido;
                  return (
                    <li key={f.id} className="flex flex-wrap items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        aria-label={`Borrar #${f.id}`}
                        disabled={!puede}
                        checked={marcados.has(f.id)}
                        onChange={() => alternar(f.id)}
                        className="size-4 accent-[var(--color-destructive)] disabled:opacity-30"
                      />
                      <span className="font-medium tabular-nums">#{f.id}</span>
                      <span className="text-[var(--color-muted)]">
                        {f.cargado ? `cargado ${f.cargado}` : "carga inicial"}
                        {f.dependencia ? ` · cuenta ${f.dependencia}` : ""}
                        {f.saldo != null ? ` · saldo ${formatCOP(f.saldo)}` : ""}
                      </span>
                      {f.copiaDe == null && (
                        <span className="rounded-full bg-[var(--color-primary)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--color-primary)]">
                          Original · se queda
                        </span>
                      )}
                      {f.copiaDe != null && !f.unido && (
                        <span className="rounded-full bg-[var(--color-destructive)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--color-destructive)]">
                          Copia de #{f.copiaDe}
                        </span>
                      )}
                      {f.unido && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-muted)]/15 px-2 py-0.5 text-[10px] font-medium">
                          <Link2 className="size-3" /> Unido a un pago
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>

        {error && <p className="text-sm text-[var(--color-destructive)]">{error}</p>}

        <DialogFooter className="gap-2">
          {confirmar ? (
            <>
              <span className="mr-auto self-center text-sm text-[var(--color-destructive)]">
                ¿Borrar {marcados.size} movimiento(s)? No se puede deshacer.
              </span>
              <Button variant="ghost" onClick={() => setConfirmar(false)} disabled={borrando}>
                No
              </Button>
              <Button variant="destructive" onClick={borrar} disabled={borrando}>
                {borrando ? "Borrando…" : "Sí, borrar"}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={onClose}>
                Cerrar
              </Button>
              <Button variant="destructive" disabled={marcados.size === 0} onClick={() => setConfirmar(true)}>
                Borrar {marcados.size} marcado(s)
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
