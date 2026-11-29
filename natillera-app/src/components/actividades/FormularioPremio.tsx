import { useEffect, useMemo, useState } from "react";
import { HandCoins, Landmark, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AbonosPremio, DESTINOS } from "@/components/actividades/AbonosPremio";
import { api, type ActividadBoleta, type ActividadResumen, type ConceptoAbonoPremio } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatFechaCorta, parseCOP } from "@/lib/natillera/format";

type Forma = "banco" | "efectivo";

/** Salida del banco ya elegida (cuando el premio se registra desde Banco). */
export interface SalidaFija {
  id: number;
  monto: number;
  fecha: string | null;
}

/**
 * Formulario del pago de un premio. El ganador decide si lo recibe o lo abona
 * a su ahorro o a su préstamo; lo que se entrega sale por una salida del banco
 * (queda en verde) o en efectivo. Con `salidaFija` la salida ya está decidida.
 */
export function FormularioPremio({
  boleta,
  actividad,
  salidaFija,
  antesDePagar,
  onPagado,
  onCancelar,
}: {
  boleta: ActividadBoleta;
  actividad: ActividadResumen;
  salidaFija?: SalidaFija;
  /** Paso previo al pago (p. ej. marcar la boleta como ganadora). */
  antesDePagar?: () => Promise<void>;
  onPagado: () => void;
  onCancelar: () => void;
}) {
  const premios = actividad.premios as Record<string, unknown>;
  const propuesto = premios[boleta.premio_tipo ?? "mayor"];
  const [valor, setValor] = useState(typeof propuesto === "number" ? propuesto : 0);
  const [fecha, setFecha] = useState(salidaFija?.fecha ?? new Date().toISOString().slice(0, 10));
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

  // Con la salida fija no hace falta la lista de salidas pendientes.
  const egresos = useApi(() => (salidaFija ? Promise.resolve([]) : api.egresosPendientes()), []);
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
  const elegida = forma === "banco" ? salidas.find((s) => String(s.id) === extractoId) : undefined;
  const salida: SalidaFija | undefined =
    salidaFija ?? (elegida ? { id: elegida.id, monto: elegida.monto, fecha: elegida.fecha } : undefined);

  // Al elegir la salida, la fecha del pago es la del banco.
  useEffect(() => {
    if (!salidaFija && elegida?.fecha) setFecha(elegida.fecha);
  }, [salidaFija, elegida?.fecha]);

  const pendienteSalida = salida ? Math.abs(salida.monto) - entrega : 0;
  const motivoBloqueo = esExterno
    ? `${ganador} no es socio: el premio no se puede registrar a su nombre.`
    : valor <= 0
      ? "Escribe el valor del premio."
      : entrega < 0
        ? `Lo abonado supera el premio por ${formatCOP(-entrega)}.`
        : salidaFija && entrega === 0
          ? "Todo el premio se abona: no corresponde a esta salida del banco."
          : entrega > 0 && forma === "banco" && !salida
            ? "Elige la salida del banco con que se entregó."
            : salida && entrega > 0 && pendienteSalida < 0
              ? `Lo entregado supera la salida del banco por ${formatCOP(-pendienteSalida)}.`
              : null;

  async function pagar() {
    if (motivoBloqueo) return;
    setEnviando(true);
    setError(null);
    try {
      await antesDePagar?.();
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
    <div className="space-y-4">
      <div className="rounded-md border border-[var(--color-border)] p-3 text-sm">
        <div className="text-[11px] uppercase tracking-wide text-[var(--color-muted)]">Ganador</div>
        <div className="font-semibold">{ganador}</div>
        <div className="mt-1 text-xs text-[var(--color-muted)]">
          {actividad.nombre} · boleta {boleta.numero} · recaudado {formatCOP(actividad.recaudado)}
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

        {salidaFija ? (
          <p className="text-xs text-[var(--color-muted)]">
            Sale por este movimiento del banco: {formatFechaCorta(salidaFija.fecha)} ·{" "}
            {formatCOP(Math.abs(salidaFija.monto))}
            {pendienteSalida > 0 && entrega > 0 && ` (quedan ${formatCOP(pendienteSalida)} por desglosar)`}.
          </p>
        ) : (
          entrega > 0 && (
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
          )
        )}
        {!salidaFija && entrega === 0 && aplicado > 0 && (
          <p className="text-xs text-[var(--color-muted)]">Todo el premio se abona: no sale dinero de la natillera.</p>
        )}
      </div>

      {(error ?? motivoBloqueo) && (
        <p className={`text-sm ${error ? "text-[var(--color-destructive)]" : "text-[var(--color-muted)]"}`}>
          {error ?? motivoBloqueo}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </Button>
        <Button type="button" onClick={pagar} disabled={enviando || motivoBloqueo !== null}>
          <HandCoins className="size-4" />
          {enviando ? "Registrando…" : `Registrar premio de ${formatCOP(valor)}`}
        </Button>
      </div>
    </div>
  );
}
