import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Clock, Trash2, Undo2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type Periodo } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatFechaCorta, parseCOP } from "@/lib/natillera/format";

const SELECT = "w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1.5 text-sm";
const mesBonito = (m: string) => m.charAt(0) + m.slice(1).toLowerCase();

/**
 * Intereses pendientes de pago de un socio en un mes (columna IP de Control
 * de pagos). Mientras estén pendientes se descuentan en su liquidación. Se
 * marcan "pagado" cuando el socio los paga (el pago se registra en la columna I).
 */
export function InteresPendienteModal({
  socio,
  periodo,
  tasa,
  onClose,
  onCambio,
}: {
  socio: { id: number; nombre: string };
  periodo: Periodo;
  /** Tasa mensual de los socios (0.05 = 5%), para sugerir el valor. */
  tasa: number | null;
  onClose: () => void;
  onCambio: () => void;
}) {
  const lista = useApi(() => api.interesesPendientesDeCelda(socio.id, periodo.id), [socio.id, periodo.id]);
  const prestamos = useApi(() => api.prestamosActivos([socio.id]), [socio.id]);
  const [prestamoId, setPrestamoId] = useState("");
  const [valor, setValor] = useState<string | null>(null);
  const [notas, setNotas] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activos = prestamos.data ?? [];
  const elegido = activos.find((p) => String(p.id) === prestamoId);
  // Sugerido: la tasa sobre el saldo del préstamo elegido (o de todos sus préstamos activos).
  const base = elegido ? elegido.saldo : activos.reduce((t, p) => t + Math.max(0, p.saldo), 0);
  const sugerido = tasa != null ? Math.round(tasa * base) : 0;
  const valorN = valor == null ? sugerido : parseCOP(valor);
  const pendientes = (lista.data ?? []).filter((i) => i.estado === "pendiente");
  const totalPendiente = pendientes.reduce((t, i) => t + i.valor, 0);

  async function correr(accion: () => Promise<unknown>) {
    setOcupado(true);
    setError(null);
    try {
      await accion();
      lista.reload();
      onCambio();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  function agregar(e: FormEvent) {
    e.preventDefault();
    if (valorN <= 0) return setError("Escribe el valor del interés pendiente.");
    void correr(async () => {
      await api.crearInteresPendiente({
        socio_id: socio.id,
        periodo_id: periodo.id,
        valor: valorN,
        prestamo_id: elegido?.id ?? null,
        notas,
      });
      setValor(null);
      setNotas("");
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="size-5 text-[var(--color-warning)]" />
            Intereses pendientes · {mesBonito(periodo.nombre)}
          </DialogTitle>
          <DialogDescription>
            {socio.nombre}. Lo pendiente se le descuenta en la liquidación hasta que lo pague.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-2">
          {(lista.data ?? []).map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] p-2 text-sm"
            >
              <div className="min-w-0">
                <div className={`font-semibold tabular-nums ${i.estado === "pagado" ? "text-[var(--color-muted)] line-through" : ""}`}>
                  {formatCOP(i.valor)}
                </div>
                <div className="text-xs text-[var(--color-muted)]">
                  {i.prestamo_id ? `Préstamo #${i.prestamo_id} · ` : ""}
                  {i.estado === "pagado"
                    ? `Pagado${i.pagado_en ? ` el ${formatFechaCorta(i.pagado_en)}` : ""}`
                    : `Pendiente desde ${formatFechaCorta(i.fecha)}`}
                  {i.notas ? ` · ${i.notas}` : ""}
                </div>
              </div>
              <div className="flex gap-1">
                {i.estado === "pendiente" ? (
                  <Button variant="outline" size="sm" disabled={ocupado} onClick={() => correr(() => api.marcarInteresPendiente(i.id, "pagado"))}>
                    <CheckCircle2 className="size-4" /> Ya lo pagó
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" disabled={ocupado} onClick={() => correr(() => api.marcarInteresPendiente(i.id, "pendiente"))}>
                    <Undo2 className="size-4" /> Volver a pendiente
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Quitar"
                  title="Quitar (registrado por error)"
                  className="text-[var(--color-destructive)]"
                  disabled={ocupado}
                  onClick={() => confirm(`¿Quitar este interés pendiente de ${formatCOP(i.valor)}?`) && correr(() => api.borrarInteresPendiente(i.id))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </li>
          ))}
          {lista.data?.length === 0 && (
            <li className="text-sm text-[var(--color-muted)]">No tiene intereses pendientes en este mes.</li>
          )}
        </ul>
        {totalPendiente > 0 && (
          <p className="text-sm">
            Se le descuentan <strong>{formatCOP(totalPendiente)}</strong> en la liquidación.
          </p>
        )}

        <form onSubmit={agregar} className="space-y-3 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Agregar interés pendiente</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ip-prestamo">Préstamo</Label>
              <select id="ip-prestamo" className={SELECT} value={prestamoId} onChange={(e) => setPrestamoId(e.target.value)}>
                <option value="">{activos.length ? "Todos sus préstamos activos" : "Sin préstamo activo"}</option>
                {activos.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    #{p.id} · saldo {formatCOP(p.saldo)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ip-valor">Valor</Label>
              <Input
                id="ip-valor"
                inputMode="numeric"
                className="tabular-nums"
                value={valor ?? (sugerido ? String(sugerido) : "")}
                onChange={(e) => setValor(e.target.value)}
                placeholder="Ej: 25.000"
              />
              {tasa != null && base > 0 && (
                <p className="text-[11px] text-[var(--color-muted)]">
                  Sugerido: {(tasa * 100).toLocaleString("es-CO")}% de {formatCOP(base)} de saldo.
                </p>
              )}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ip-notas">Notas</Label>
            <Input id="ip-notas" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Opcional" />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={ocupado || valorN <= 0}>
              Registrar pendiente
            </Button>
          </div>
        </form>

        {error && (
          <p className="flex items-start gap-1.5 text-sm text-[var(--color-destructive)]">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}
        <p className="text-[11px] text-[var(--color-muted)]">
          Cuando el socio pague, registra el pago en la columna I y aquí marca "Ya lo pagó".
        </p>

        <DialogFooter>
          <Button onClick={onClose}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
