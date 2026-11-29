import { useEffect, useMemo, useState } from "react";
import { HandCoins, Landmark, Wallet } from "lucide-react";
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
import { api, type ActividadBoleta, type ActividadResumen } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatFechaCorta, parseCOP } from "@/lib/natillera/format";

type Forma = "banco" | "efectivo";

/**
 * Registra el pago del premio de una boleta ganadora. Si salió del banco, se
 * elige la salida pendiente y queda conciliada (verde); si fue en efectivo,
 * se registra sin movimiento del banco.
 */
export function PagarPremioModal({
  boleta,
  actividad,
  onClose,
  onPagado,
}: {
  boleta: ActividadBoleta;
  actividad: ActividadResumen;
  onClose: () => void;
  onPagado: () => void;
}) {
  const premios = actividad.premios as Record<string, unknown>;
  const propuesto = boleta.premio_tipo ? premios[boleta.premio_tipo] : undefined;
  const [valor, setValor] = useState(typeof propuesto === "number" ? String(propuesto) : "");
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [forma, setForma] = useState<Forma>("banco");
  const [extractoId, setExtractoId] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const egresos = useApi(() => api.egresosPendientes(), []);
  const valorNum = parseCOP(valor);
  const ganador = boleta.socio_nombre ?? boleta.nombre_externo ?? "—";
  const esExterno = boleta.socio_id == null;

  // Primero las salidas que valen exactamente el premio; luego las más recientes.
  const salidas = useMemo(
    () =>
      [...(egresos.data ?? [])].sort(
        (a, b) =>
          Number(Math.abs(b.monto) === valorNum) - Number(Math.abs(a.monto) === valorNum) ||
          (b.fecha ?? "").localeCompare(a.fecha ?? ""),
      ),
    [egresos.data, valorNum],
  );
  const salida = salidas.find((s) => String(s.id) === extractoId);

  // Al elegir la salida, la fecha del pago es la del banco.
  useEffect(() => {
    if (salida?.fecha) setFecha(salida.fecha);
  }, [salida?.fecha]);

  const pendienteSalida = salida ? Math.abs(salida.monto) - valorNum : 0;
  const motivoBloqueo = esExterno
    ? `${ganador} no es socio: el premio no se puede registrar a su nombre.`
    : valorNum <= 0
      ? "Escribe el valor del premio."
      : forma === "banco" && !salida
        ? "Elige la salida del banco con que se pagó."
        : forma === "banco" && pendienteSalida < 0
          ? `El premio supera la salida del banco por ${formatCOP(-pendienteSalida)}.`
          : null;

  async function pagar() {
    if (motivoBloqueo) return;
    setEnviando(true);
    setError(null);
    try {
      await api.pagarPremio({
        boleta_id: boleta.id,
        valor: valorNum,
        fecha,
        extracto_id: forma === "banco" && salida ? salida.id : null,
      });
      onPagado();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !enviando && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <HandCoins className="size-5 text-[var(--color-primary)]" />
            Pagar premio
          </DialogTitle>
          <DialogDescription>
            {actividad.nombre} · boleta {boleta.numero} · {boleta.premio_tipo === "segundo" ? "segundo premio" : "premio mayor"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-md border border-[var(--color-border)] p-3 text-sm">
            <div className="text-[11px] uppercase tracking-wide text-[var(--color-muted)]">Ganador</div>
            <div className="font-semibold">{ganador}</div>
            <div className="mt-1 text-xs text-[var(--color-muted)]">
              Recaudado en la actividad: {formatCOP(actividad.recaudado)}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="premio-valor">Valor del premio</Label>
              <Input
                id="premio-valor"
                inputMode="numeric"
                value={valor ? formatCOP(valorNum) : ""}
                onChange={(e) => {
                  const n = parseCOP(e.target.value);
                  setValor(n > 0 ? String(n) : "");
                }}
                placeholder="$100.000"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="premio-fecha">Fecha del pago</Label>
              <Input id="premio-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label>¿Cómo se pagó?</Label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { f: "banco", icono: Landmark, texto: "Salida del banco" },
                  { f: "efectivo", icono: Wallet, texto: "Efectivo" },
                ] as const
              ).map(({ f, icono: Icono, texto }) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setForma(f)}
                  className={`flex items-center justify-center gap-2 rounded-[10px] border px-3 py-2 text-sm transition-colors ${
                    forma === f
                      ? "border-[var(--color-primary)] bg-[var(--color-primary)]/10 font-medium text-[var(--color-primary)]"
                      : "border-[var(--color-border)] text-[var(--color-muted)] hover:text-[var(--color-text)]"
                  }`}
                >
                  <Icono className="size-4" />
                  {texto}
                </button>
              ))}
            </div>

            {forma === "banco" && (
              <div className="space-y-1">
                <select
                  aria-label="Salida del banco"
                  value={extractoId}
                  onChange={(e) => setExtractoId(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-sm"
                >
                  <option value="">
                    {egresos.loading ? "Cargando salidas pendientes…" : "Elige la salida pendiente…"}
                  </option>
                  {salidas.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatFechaCorta(s.fecha)} · {formatCOP(Math.abs(s.monto))} · {s.descripcion ?? "—"}
                      {s.socio_nombre ? ` · ${s.socio_nombre}` : ""}
                    </option>
                  ))}
                </select>
                {egresos.error && <p className="text-xs text-[var(--color-destructive)]">{egresos.error}</p>}
                {salida && pendienteSalida > 0 && (
                  <p className="text-xs text-[var(--color-muted)]">
                    La salida queda en parcial: faltan {formatCOP(pendienteSalida)} por desglosar en Banco.
                  </p>
                )}
                {!egresos.loading && salidas.length === 0 && (
                  <p className="text-xs text-[var(--color-muted)]">No hay salidas pendientes en Bancolombia.</p>
                )}
              </div>
            )}
            {forma === "efectivo" && (
              <p className="text-xs text-[var(--color-muted)]">
                Se registra como salida de la natillera sin movimiento del banco.
              </p>
            )}
          </div>

          {(error ?? motivoBloqueo) && (
            <p className={`text-sm ${error ? "text-[var(--color-destructive)]" : "text-[var(--color-muted)]"}`}>
              {error ?? motivoBloqueo}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={enviando}>
            Cancelar
          </Button>
          <Button onClick={pagar} disabled={enviando || motivoBloqueo !== null}>
            <HandCoins className="size-4" />
            {enviando ? "Registrando…" : `Pagar ${valorNum > 0 ? formatCOP(valorNum) : ""}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
