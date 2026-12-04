import { useState, type FormEvent } from "react";
import { AlertCircle, CircleCheck, Wallet } from "lucide-react";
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
import { formatCOP, parseCOP } from "@/lib/natillera/format";

const MESES = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
];
const hoy = () => new Date().toISOString().slice(0, 10);

/** Fecha sugerida: hoy si el mes es el actual; si no, la fecha de corte del mes. */
function fechaSugerida(periodo: Periodo): string {
  const h = hoy();
  if (MESES[Number(h.slice(5, 7)) - 1] === periodo.nombre.toUpperCase()) return h;
  return periodo.fecha_corte_ahorro ?? h;
}

/**
 * Préstamo entregado en efectivo a un socio, desde una celda del Control de
 * pagos. Se descuenta el interés del primer mes (tasa × monto, editable) y
 * queda en el mes de la celda.
 */
export function PrestamoEfectivoModal({
  socio,
  periodo,
  tasa,
  onClose,
  onGuardado,
}: {
  socio: { id: number; nombre: string };
  periodo: Periodo;
  /** Tasa mensual de los socios (0.05 = 5%). */
  tasa: number | null;
  onClose: () => void;
  onGuardado: () => void;
}) {
  const [fecha, setFecha] = useState(() => fechaSugerida(periodo));
  const [monto, setMonto] = useState("");
  const [intereses, setIntereses] = useState<string | null>(null);
  const [notas, setNotas] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const montoN = parseCOP(monto);
  const sugeridos = tasa != null ? Math.round(tasa * montoN) : 0;
  const interesesN = intereses == null ? sugeridos : parseCOP(intereses);
  const entregado = montoN - interesesN;
  const mesFecha = fecha ? MESES[Number(fecha.slice(5, 7)) - 1] : "";
  const otroMes = mesFecha && mesFecha !== periodo.nombre.toUpperCase();

  const motivo =
    montoN <= 0
      ? "Escribe el monto del préstamo."
      : interesesN >= montoN
        ? "Los intereses descontados no pueden ser iguales o mayores al préstamo."
        : !fecha
          ? "Escribe la fecha en que se entregó."
          : null;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (motivo) return setError(motivo);
    setEnviando(true);
    setError(null);
    try {
      const r = await api.crearPrestamo({
        socio_id: socio.id,
        monto: montoN,
        fecha,
        intereses_descontados: interesesN,
        notas: notas.trim() ? notas.trim() : "Entregado en efectivo",
        periodo_id: periodo.id,
      });
      setOk(`Préstamo #${r.prestamo_id} registrado: ${formatCOP(montoN)} · entregado ${formatCOP(r.entregado)}.`);
      onGuardado();
      setTimeout(onClose, 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wallet className="size-5 text-[var(--color-primary)]" />
            Préstamo en efectivo
          </DialogTitle>
          <DialogDescription>
            {socio.nombre} · {periodo.nombre.charAt(0) + periodo.nombre.slice(1).toLowerCase()}. Sin movimiento del banco: se
            registra el préstamo y los intereses del primer mes que se le descontaron.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={guardar} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pe-monto">Monto prestado *</Label>
              <Input
                id="pe-monto"
                inputMode="numeric"
                autoFocus
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                placeholder="Ej: 500.000"
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pe-fecha">Fecha de entrega *</Label>
              <Input id="pe-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
          </div>
          {otroMes && (
            <p className="text-xs text-[var(--color-warning)]">
              La fecha es de {mesFecha.toLowerCase()}, pero quedará en la columna de {periodo.nombre.toLowerCase()}.
            </p>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="pe-int">
              Intereses descontados (primer mes{tasa != null ? `, ${(tasa * 100).toLocaleString("es-CO")}%` : ""})
            </Label>
            <Input
              id="pe-int"
              inputMode="numeric"
              value={intereses ?? (sugeridos ? String(sugeridos) : "")}
              onChange={(e) => setIntereses(e.target.value)}
              placeholder="0"
              className="tabular-nums"
            />
            <p className="text-[11px] text-[var(--color-muted)]">Pon 0 si no se le descontaron.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pe-notas">Notas</Label>
            <Input id="pe-notas" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Entregado en efectivo" />
          </div>

          {montoN > 0 && (
            <div className="flex justify-between rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm">
              <span>Efectivo entregado</span>
              <span className="font-semibold tabular-nums">{formatCOP(Math.max(0, entregado))}</span>
            </div>
          )}

          {error && (
            <p className="flex items-start gap-1.5 text-sm text-[var(--color-destructive)]">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          )}
          {ok && (
            <p className="flex items-start gap-1.5 text-sm text-[var(--color-success)]">
              <CircleCheck className="mt-0.5 size-4 shrink-0" />
              {ok}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={enviando || !!ok}>
              {enviando ? "Guardando…" : "Registrar préstamo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
