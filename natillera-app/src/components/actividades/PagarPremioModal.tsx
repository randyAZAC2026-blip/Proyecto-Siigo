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
import { AbonosPremio, DESTINOS } from "@/components/actividades/AbonosPremio";
import { api, type ActividadBoleta, type ActividadResumen, type ConceptoAbonoPremio } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatFechaCorta, parseCOP } from "@/lib/natillera/format";

type Forma = "banco" | "efectivo";

/**
 * Registra el pago del premio de una boleta ganadora. El ganador decide si lo
 * recibe o lo abona a su ahorro o a su préstamo; lo que se entrega sale por
 * una salida pendiente del banco (queda en verde) o en efectivo.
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
  const [valor, setValor] = useState(typeof propuesto === "number" ? propuesto : 0);
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [abonos, setAbonos] = useState<Record<ConceptoAbonoPremio, number>>({
    AHORRO: 0,
    ABONO_PRESTAMO: 0,
    INTERESES_PRESTAMO: 0,
  });
  const [periodoId, setPeriodoId] = useState<string | null>(null);
  const [forma, setForma] = useState<Forma>("banco");
  const [extractoId, setExtractoId] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const egresos = useApi(() => api.egresosPendientes(), []);
  const socios = useApi(() => api.socios(), []);
  const periodos = useApi(() => api.periodos(), []);

  const ganador = boleta.socio_nombre ?? boleta.nombre_externo ?? "—";
  const esExterno = boleta.socio_id == null;
  const socio = socios.data?.find((s) => s.id === boleta.socio_id);
  const aplicado = DESTINOS.reduce((t, d) => t + abonos[d.concepto], 0);
  const entrega = valor - aplicado;

  // Periodo de los abonos: el del mes de la fecha (orden 1 = diciembre), hasta que se elija otro.
  const ordenMes = (Number(fecha.slice(5, 7)) % 12) + 1;
  const periodoPorFecha = periodos.data?.find((p) => p.orden === ordenMes);
  const periodo = periodoId ?? (periodoPorFecha ? String(periodoPorFecha.id) : "");

  // Primero las salidas que valen exactamente lo que se entrega; luego las más recientes.
  const salidas = useMemo(
    () =>
      [...(egresos.data ?? [])].sort(
        (a, b) =>
          Number(Math.abs(b.monto) === entrega) - Number(Math.abs(a.monto) === entrega) ||
          (b.fecha ?? "").localeCompare(a.fecha ?? ""),
      ),
    [egresos.data, entrega],
  );
  const salida = forma === "banco" ? salidas.find((s) => String(s.id) === extractoId) : undefined;

  // Al elegir la salida, la fecha del pago es la del banco.
  useEffect(() => {
    if (salida?.fecha) setFecha(salida.fecha);
  }, [salida?.fecha]);

  const pendienteSalida = salida ? Math.abs(salida.monto) - entrega : 0;
  const motivoBloqueo = esExterno
    ? `${ganador} no es socio: el premio no se puede registrar a su nombre.`
    : valor <= 0
      ? "Escribe el valor del premio."
      : entrega < 0
        ? `Lo abonado supera el premio por ${formatCOP(-entrega)}.`
        : entrega > 0 && forma === "banco" && !salida
          ? "Elige la salida del banco con que se entregó."
          : salida && pendienteSalida < 0
            ? `Lo entregado supera la salida del banco por ${formatCOP(-pendienteSalida)}.`
            : null;

  async function pagar() {
    if (motivoBloqueo) return;
    setEnviando(true);
    setError(null);
    try {
      await api.pagarPremio({
        boleta_id: boleta.id,
        valor,
        fecha,
        extracto_id: entrega > 0 && salida ? salida.id : null,
        aplicar: DESTINOS.filter((d) => abonos[d.concepto] > 0).map((d) => ({
          concepto: d.concepto,
          valor: abonos[d.concepto],
        })),
        periodo_id: periodo ? Number(periodo) : null,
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
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-xl">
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
                value={valor > 0 ? formatCOP(valor) : ""}
                onChange={(e) => setValor(parseCOP(e.target.value))}
                placeholder="$100.000"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="premio-fecha">Fecha</Label>
              <Input id="premio-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
          </div>

          {!esExterno && (
            <AbonosPremio
              valores={abonos}
              onCambio={(c, v) => setAbonos((prev) => ({ ...prev, [c]: v }))}
              saldoPrestamos={socio ? socio.saldo_prestamos : null}
              periodos={periodos.data ?? []}
              periodoId={periodo}
              onPeriodo={setPeriodoId}
            />
          )}

          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <Label>Se le entrega</Label>
              <span className="text-base font-semibold tabular-nums">{formatCOP(Math.max(entrega, 0))}</span>
            </div>

            {entrega > 0 && (
              <>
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

                {forma === "banco" ? (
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
                ) : (
                  <p className="text-xs text-[var(--color-muted)]">Se registra sin movimiento del banco.</p>
                )}
              </>
            )}
            {entrega === 0 && aplicado > 0 && (
              <p className="text-xs text-[var(--color-muted)]">
                Todo el premio se abona: no sale dinero de la natillera.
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
            {enviando ? "Registrando…" : `Registrar premio de ${formatCOP(valor)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
