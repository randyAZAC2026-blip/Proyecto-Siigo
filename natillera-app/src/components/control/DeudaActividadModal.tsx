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

const mesBonito = (m: string) => m.charAt(0) + m.slice(1).toLowerCase();

/**
 * Lo que un socio quedó debiendo de actividades en un mes (columna "Debe" de
 * Actividades en Control de pagos). Mientras esté pendiente se le descuenta en
 * la liquidación; cuando pague, el pago se registra en la columna Act. y aquí
 * se marca "Ya lo pagó".
 */
export function DeudaActividadModal({
  socio,
  periodo,
  onClose,
  onCambio,
}: {
  socio: { id: number; nombre: string };
  periodo: Periodo;
  onClose: () => void;
  onCambio: () => void;
}) {
  const lista = useApi(() => api.cargosActividadDeCelda(socio.id, periodo.id), [socio.id, periodo.id]);
  const [valor, setValor] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valorN = parseCOP(valor);
  const pendiente = (lista.data ?? []).filter((c) => c.estado === "pendiente").reduce((t, c) => t + c.valor, 0);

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
    if (valorN <= 0) return setError("Escribe cuánto quedó debiendo.");
    void correr(async () => {
      await api.crearCargoActividad({ socio_id: socio.id, periodo_id: periodo.id, valor: valorN, descripcion });
      setValor("");
      setDescripcion("");
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="size-5 text-[var(--color-warning)]" />
            Debe de actividades · {mesBonito(periodo.nombre)}
          </DialogTitle>
          <DialogDescription>
            {socio.nombre}. Lo que debe se le descuenta en la liquidación hasta que lo pague.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-2">
          {(lista.data ?? []).map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] p-2 text-sm"
            >
              <div className="min-w-0">
                <div className={`font-semibold tabular-nums ${c.estado === "pagada" ? "text-[var(--color-muted)] line-through" : ""}`}>
                  {formatCOP(c.valor)}
                </div>
                <div className="text-xs text-[var(--color-muted)]">
                  {c.estado === "pagada"
                    ? `Pagada${c.fecha_pago ? ` el ${formatFechaCorta(c.fecha_pago)}` : ""}`
                    : `Pendiente${c.fecha_cargo ? ` desde ${formatFechaCorta(c.fecha_cargo)}` : ""}`}
                  {c.descripcion ? ` · ${c.descripcion}` : ""}
                </div>
              </div>
              <div className="flex gap-1">
                {c.estado === "pendiente" ? (
                  <Button variant="outline" size="sm" disabled={ocupado} onClick={() => correr(() => api.marcarCargoActividad(c.id, "pagada"))}>
                    <CheckCircle2 className="size-4" /> Ya lo pagó
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" disabled={ocupado} onClick={() => correr(() => api.marcarCargoActividad(c.id, "pendiente"))}>
                    <Undo2 className="size-4" /> Volver a pendiente
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Quitar"
                  title="Quitar (cargado por error)"
                  className="text-[var(--color-destructive)]"
                  disabled={ocupado}
                  onClick={() => confirm(`¿Quitar esta deuda de ${formatCOP(c.valor)}?`) && correr(() => api.borrarCargoActividad(c.id))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </li>
          ))}
          {lista.data?.length === 0 && (
            <li className="text-sm text-[var(--color-muted)]">No debe actividades en este mes.</li>
          )}
        </ul>
        {pendiente > 0 && (
          <p className="text-sm">
            Se le descuentan <strong>{formatCOP(pendiente)}</strong> en la liquidación.
          </p>
        )}

        <form onSubmit={agregar} className="space-y-3 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Cargar deuda de actividad</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="da-valor">Valor</Label>
              <Input
                id="da-valor"
                inputMode="numeric"
                className="tabular-nums"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                placeholder="Ej: 40.000"
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="da-desc">Actividad / nota</Label>
              <Input id="da-desc" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Ej: Bazar de noviembre" />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={ocupado || valorN <= 0}>
              Cargar deuda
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
          Cuando el socio pague, registra el pago en la columna Act. y aquí marca "Ya lo pagó".
        </p>

        <DialogFooter>
          <Button onClick={onClose}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
