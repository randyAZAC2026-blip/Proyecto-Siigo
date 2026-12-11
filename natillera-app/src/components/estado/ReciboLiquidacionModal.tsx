import { useEffect, useState } from "react";
import { TarjetasUtilidad } from "@/components/dashboard/TarjetasUtilidad";
import { tarjetasUtilidadSocio } from "@/lib/natillera/utilidadesResumen";
import { AlertCircle, Printer } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { api, type RubroLiquidacion } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import { filasPorMes, prestamosRecibo, totalFilas, type FilaReciboMes } from "@/lib/natillera/reciboLiquidacion";
import { actividadesEnLiquidacion, interesesEnLiquidacion, multasEnLiquidacion, rifaEnLiquidacion, resumenUtilidad } from "@/lib/natillera/rifaPolla";
import { deduccionesExtra } from "@/lib/natillera/deduccionesLiquidacion";
import { RenglonRubro } from "@/components/estado/RenglonRubro";
import { Renglon } from "@/components/estado/RenglonLiquidacion";
import { UtilidadesDesde } from "@/components/estado/UtilidadesDesde";

const th = "px-2 py-1.5 text-right text-[11px] font-medium text-[var(--color-muted)]";
const thIzq = "px-2 py-1.5 text-left text-[11px] font-medium text-[var(--color-muted)]";
const td = "px-2 py-1 text-right tabular-nums";
const v = (n: number) => (n ? formatCOP(n) : "—");
const mesBonito = (m: string) => m.charAt(0) + m.slice(1).toLowerCase();

function FilaMes({ f, total }: { f: FilaReciboMes; total?: boolean }) {
  return (
    <tr className={total ? "bg-[var(--color-background)] font-semibold" : "border-t border-[var(--color-border)]"} data-total={total || undefined}>
      <td className="px-2 py-1 text-left">{total ? "Total" : mesBonito(f.mes)}</td>
      <td className={td}>{v(f.ahorro)}</td>
      <td className={td}>{v(f.rifa)}</td>
      <td className={`${td} font-semibold`}>{v(f.ahorroRifa)}</td>
      <td className={td}>{v(f.actividades)}</td>
      <td className={td}>{v(f.prestado)}</td>
      <td className={td}>{v(f.abonos)}</td>
      <td className={td}>{v(f.intereses)}</td>
    </tr>
  );
}

/**
 * Recibo personal de liquidación: por mes, ahorro y rifa fusionados,
 * actividades, préstamos, abonos e intereses; luego cada préstamo con lo que
 * debe hoy, y la liquidación (aportes − deudas = neto). Se puede imprimir o
 * guardar en PDF.
 */
export function ReciboLiquidacionModal({
  socioId,
  onClose,
  onCambio,
}: {
  socioId: number | null;
  onClose: () => void;
  /** Se quitó o volvió a poner un rubro: la liquidación cambió. */
  onCambio?: () => void;
}) {
  const datos = useApi(
    () =>
      socioId == null
        ? Promise.resolve(null)
        : Promise.all([api.socioById(socioId), api.detalladoPrestamos(socioId), api.liquidacion(), api.periodos()]),
    [socioId],
  );

  const [ocupado, setOcupado] = useState(false);
  const [errorRubro, setErrorRubro] = useState<string | null>(null);

  // Al imprimir, solo sale el recibo (no la página de atrás).
  useEffect(() => {
    const quitar = () => document.documentElement.classList.remove("imprimir-recibo");
    window.addEventListener("afterprint", quitar);
    return () => {
      window.removeEventListener("afterprint", quitar);
      quitar();
    };
  }, []);
  const imprimir = () => {
    document.documentElement.classList.add("imprimir-recibo");
    window.print();
  };

  if (socioId == null) return null;
  const [detalle, prestamos, liquidacion, periodos] = datos.data ?? [];
  const socio = detalle?.socio;
  const filas = detalle ? filasPorMes(detalle.historial, (periodos ?? []).map((p) => p.nombre)) : [];
  const tot = totalFilas(filas);
  const prest = prestamosRecibo(prestamos ?? []);
  const liq = liquidacion?.find((l) => l.id === socioId);
  // Lo mismo que Liquidación; si el socio no sale ahí, se calcula con lo de arriba.
  const aportes = liq?.total_aportes ?? tot.ahorroRifa + tot.actividades + tot.intereses;
  const deudaPrestamos = liq?.deducc_prestamo ?? prest.reduce((t, p) => t + p.debe, 0);
  const deReferidos = liq?.deducc_prestamo_referidos ?? 0;
  const multas = liq?.deducc_multas ?? 0;
  const extras = liq ? deduccionesExtra([liq]).filter((d) => d.valor(liq) > 0) : [];
  const neto = liq?.neto_a_recibir ?? aportes - deudaPrestamos - multas;
  const rifa = liq ? rifaEnLiquidacion(liq) : null;
  const utilMultas = liq ? multasEnLiquidacion(liq) : null;
  const notaUtilidad = rifa?.esUtilidad && liquidacion ? resumenUtilidad(liquidacion) : null;
  const hoy = new Date().toISOString().slice(0, 10);
  // Rubros que no le cuentan (supabase-rubros-liquidacion.sql); sin ese SQL no se pueden quitar.
  const sin = liq?.liquida_sin ?? null;
  const quitado = (r: RubroLiquidacion) => sin?.includes(r) ?? false;
  async function cambiarRubro(r: RubroLiquidacion) {
    if (socioId == null || !sin) return;
    setOcupado(true);
    setErrorRubro(null);
    try {
      await api.rubrosLiquidacion(socioId, quitado(r) ? sin.filter((x) => x !== r) : [...sin, r]);
      datos.reload();
      onCambio?.();
    } catch (e) {
      setErrorRubro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  async function cambiarDesde(periodoId: number | null) {
    if (socioId == null) return;
    setOcupado(true);
    setErrorRubro(null);
    try {
      await api.liquidaDesde(socioId, periodoId);
      datos.reload();
      onCambio?.();
    } catch (e) {
      setErrorRubro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  const rubro = (r: RubroLiquidacion, etiqueta: string, valor: number, bruto: number | undefined) => (
    <RenglonRubro
      etiqueta={etiqueta}
      valor={quitado(r) ? (bruto ?? valor) : valor}
      quitado={quitado(r)}
      ocupado={ocupado}
      onCambiar={sin ? () => void cambiarRubro(r) : undefined}
    />
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-recibo className="max-h-[94svh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <p className="text-[10px] uppercase tracking-widest text-[var(--color-primary)]">Natillera · Recibo de liquidación</p>
          <DialogTitle className="text-xl">{socio?.nombre ?? "Cargando…"}</DialogTitle>
          <DialogDescription>
            {socio ? `Socio #${socio.id} · ` : ""}Corte al {formatFechaCorta(hoy)}
          </DialogDescription>
        </DialogHeader>

        {datos.loading && !datos.data && <p className="text-sm text-[var(--color-muted)]">Cargando…</p>}
        {datos.error && <p className="text-sm text-[var(--color-destructive)]">{datos.error}</p>}

        {socio && (
          <div className="space-y-5 text-sm">
            {liq && tarjetasUtilidadSocio(liq).length > 0 && <TarjetasUtilidad titulo="Sus utilidades" items={tarjetasUtilidadSocio(liq)} />}
            <section>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Movimientos por mes</h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-border)]">
                      <th className={thIzq}>Mes</th>
                      <th className={th}>Ahorro</th>
                      <th className={th}>Rifa</th>
                      <th className={th}>Ahorro + rifa</th>
                      <th className={th}>Actividades</th>
                      <th className={th}>Préstamo</th>
                      <th className={th}>Abonos</th>
                      <th className={th}>Intereses</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((f) => (
                      <FilaMes key={f.mes} f={f} />
                    ))}
                    {filas.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-3 text-center text-[var(--color-muted)]">Sin movimientos.</td>
                      </tr>
                    )}
                    <FilaMes f={tot} total />
                  </tbody>
                </table>
              </div>
            </section>

            {prest.length > 0 && (
              <section>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Préstamos</h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-xs">
                    <thead>
                      <tr className="border-b border-[var(--color-border)]">
                        <th className={thIzq}>Préstamo</th>
                        <th className={th}>Prestado</th>
                        <th className={th}>Abonado</th>
                        <th className={th}>Debe hoy</th>
                        <th className={th}>Intereses pagados</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prest.map((p) => (
                        <tr key={p.id} className="border-t border-[var(--color-border)]">
                          <td className="px-2 py-1">
                            #{p.id} · {p.fecha ? formatFechaCorta(p.fecha) : "sin fecha"}
                          </td>
                          <td className={td}>{formatCOP(p.monto)}</td>
                          <td className={td}>{formatCOP(p.abonado)}</td>
                          <td className={`${td} font-semibold`}>{p.debe ? formatCOP(p.debe) : "Pagado"}</td>
                          <td className={td}>{formatCOP(p.intereses)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section className="ml-auto max-w-sm rounded-[var(--radius-card)] border border-[var(--color-border)] p-3">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Liquidación</h3>
              {liq && liq.liquida_desde_periodo_id !== undefined && (
                <UtilidadesDesde
                  valor={liq.liquida_desde_periodo_id}
                  periodos={periodos ?? []}
                  ocupado={ocupado}
                  onCambiar={(id) => void cambiarDesde(id)}
                />
              )}
              {rifa?.esUtilidad ? (
                <>
                  <Renglon etiqueta="Ahorro" valor={liq?.ahorro ?? tot.ahorro} signo="+" />
                  {rubro("rifa", rifa.etiqueta, rifa.valor, liq?.utilidad_rifa_bruta)}
                  {utilMultas && rubro("multas", utilMultas.etiqueta, utilMultas.valor, liq?.utilidad_multas_bruta)}
                </>
              ) : (
                <Renglon etiqueta="Ahorro + rifa" valor={tot.ahorroRifa} signo="+" />
              )}
              {liq
                ? rubro("actividades", actividadesEnLiquidacion(liq).etiqueta, actividadesEnLiquidacion(liq).valor, actividadesEnLiquidacion(liq).bruto)
                : rubro("actividades", "Actividades", tot.actividades, undefined)}
              {liq
                ? rubro("intereses", interesesEnLiquidacion(liq).etiqueta, interesesEnLiquidacion(liq).valor, interesesEnLiquidacion(liq).bruto)
                : rubro("intereses", "Intereses pagados", tot.intereses, undefined)}
              <Renglon etiqueta="Total aportes" valor={aportes} fuerte />
              <Renglon
                etiqueta={deReferidos > 0 ? `Debe en préstamos (incl. ${formatCOP(deReferidos)} de referidos)` : "Debe en préstamos"}
                valor={deudaPrestamos}
                signo="−"
              />
              {multas > 0 && <Renglon etiqueta="Multas" valor={multas} signo="−" />}
              {liq &&
                extras.map((d) => <Renglon key={d.clave} etiqueta={d.largo} valor={d.valor(liq)} signo="−" />)}
              <div
                className={`mt-1 flex justify-between gap-4 rounded-md px-2 py-2 text-base font-bold ${
                  neto < 0 ? "bg-[var(--color-destructive)]/10 text-[var(--color-destructive)]" : "bg-[var(--color-primary)]/10 text-[var(--color-primary)]"
                }`}
              >
                <span>{neto < 0 ? "Queda debiendo" : "Neto a recibir"}</span>
                <span className="tabular-nums">{formatCOP(Math.abs(neto))}</span>
              </div>
              {(liq?.para_la_casa ?? 0) > 0 && (
                <p className="mt-1 text-right text-xs text-[var(--color-muted)]">
                  Queda para el contador: <span className="tabular-nums">{formatCOP(liq?.para_la_casa ?? 0)}</span>
                </p>
              )}
              {sin && (
                <p className="mt-1 text-[10px] text-[var(--color-muted)]" data-print="hide">
                  Con la ✕ quitas un rubro al que el socio no tiene derecho; con el + lo vuelves a sumar.
                </p>
              )}
              {errorRubro && (
                <p className="mt-1 flex items-start gap-1 text-xs text-[var(--color-destructive)]" data-print="hide">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  {errorRubro}
                </p>
              )}
            </section>

            <div className="grid grid-cols-2 gap-8 pt-6 text-xs text-[var(--color-muted)]">
              <div className="border-t border-[var(--color-text)] pt-1">Tesorería</div>
              <div className="border-t border-[var(--color-text)] pt-1">Recibí conforme · {socio.nombre}</div>
            </div>
            <p className="text-[10px] text-[var(--color-muted)]">
              Si la natillera se liquidara hoy. El ahorro bloqueado no suma. De los intereses pendientes solo se descuentan los registrados en Control de pagos (columna IP).
              {notaUtilidad && ` ${notaUtilidad} La rifa que pagó (${formatCOP(tot.rifa)}) no se devuelve: entra a la utilidad.`}
            </p>

            <div className="flex justify-end gap-2" data-print="hide">
              <Button variant="outline" onClick={onClose}>
                Cerrar
              </Button>
              <Button onClick={imprimir}>
                <Printer className="size-4" /> Imprimir / PDF
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
