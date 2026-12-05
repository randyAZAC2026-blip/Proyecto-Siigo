import { useState } from "react";
import { CheckCircle2, WandSparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SugerenciaIAFila } from "@/components/dashboard/SugerenciaIAFila";
import { api, type ResultadoSugerencias, type SinSugerenciaIA, type SugerenciaIA } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";

const LOTE = 20;

/**
 * Para los movimientos pendientes del banco, la IA propone socio y desglose.
 * Nada se guarda solo: ninguna propuesta viene marcada, la búsqueda (que tiene
 * costo) se lanza con un botón, y lo aprobado se guarda con la misma función
 * que usa el registro manual.
 */
export function SugerenciasIAModal({
  open,
  onClose,
  onGuardadas,
  onEditar,
  resueltos,
}: {
  open: boolean;
  onClose: () => void;
  /** Se guardó al menos un desglose: hay que refrescar Banco. */
  onGuardadas: () => void;
  /** Abre el registro de pago con la propuesta cargada, para corregirla. */
  onEditar: (s: SugerenciaIA, periodoId: number | null) => void;
  /** Movimientos que ya se guardaron desde Editar: salen de la lista. */
  resueltos: ReadonlySet<number>;
}) {
  const periodos = useApi(() => api.periodos(), []);
  const [lista, setLista] = useState<SugerenciaIA[] | null>(null);
  const [sinSugerencia, setSinSugerencia] = useState<SinSugerenciaIA[]>([]);
  const [vistos, setVistos] = useState<number[]>([]);
  const [restantes, setRestantes] = useState(0);
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());
  const [periodoDe, setPeriodoDe] = useState<Record<number, string>>({});
  const [buscando, setBuscando] = useState(false);
  const [progreso, setProgreso] = useState<{ hechas: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoSugerencias | null>(null);

  const ocupado = buscando || progreso !== null;
  const visibles = (lista ?? []).filter((s) => !resueltos.has(s.extracto_id));
  const aprobables = visibles.filter((s) => s.lineas.length > 0);
  const seleccion = aprobables.filter((s) => marcadas.has(s.extracto_id));
  const totalSel = seleccion.reduce((t, s) => t + Math.abs(s.monto), 0);
  const altas = aprobables.filter((s) => s.confianza === "alta");
  const todasMarcadas = aprobables.length > 0 && seleccion.length === aprobables.length;

  // El periodo se propone por el mes del movimiento (orden 1 = diciembre).
  const periodoDeFila = (s: SugerenciaIA): string => {
    const elegido = periodoDe[s.extracto_id];
    if (elegido !== undefined) return elegido;
    const orden = (Number(s.fecha.slice(5, 7)) % 12) + 1;
    const p = periodos.data?.find((x) => x.orden === orden);
    return p ? String(p.id) : "";
  };

  async function buscar() {
    setBuscando(true);
    setError(null);
    setResultado(null);
    try {
      const r = await api.sugerirDesgloseIA({ limite: LOTE, excluir_ids: vistos });
      setLista((prev) => [...(prev ?? []), ...r.sugerencias]);
      setSinSugerencia((prev) => [...prev, ...r.sin_sugerencia]);
      setVistos((prev) => [...prev, ...r.sugerencias.map((s) => s.extracto_id), ...r.sin_sugerencia.map((s) => s.extracto_id)]);
      setRestantes(r.restantes);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBuscando(false);
    }
  }

  async function aprobar() {
    const porGuardar = seleccion;
    if (porGuardar.length === 0) return;
    setError(null);
    setResultado(null);
    setProgreso({ hechas: 0, total: porGuardar.length });
    const guardadas = new Set<number>();
    const omitidas: ResultadoSugerencias["omitidas"] = [];
    // Una por una: cada desglose se guarda completo o no se guarda.
    for (const [i, s] of porGuardar.entries()) {
      const periodo = periodoDeFila(s);
      try {
        await api.crearDesglose({
          socio_id: s.socio_id,
          fecha_pago: s.fecha,
          periodo_id: periodo ? Number(periodo) : null,
          notas: s.descripcion ?? undefined,
          extracto_id: s.extracto_id,
          lineas: s.lineas,
        });
        guardadas.add(s.extracto_id);
      } catch (e) {
        omitidas.push({ extracto_id: s.extracto_id, motivo: e instanceof Error ? e.message : String(e) });
      }
      setProgreso({ hechas: i + 1, total: porGuardar.length });
    }
    setLista((prev) => (prev ?? []).filter((s) => !guardadas.has(s.extracto_id)));
    setMarcadas((prev) => new Set([...prev].filter((id) => !guardadas.has(id))));
    setResultado({ aceptadas: guardadas.size, omitidas });
    setProgreso(null);
    if (guardadas.size > 0) onGuardadas();
  }

  const alternar = (id: number) =>
    setMarcadas((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !ocupado && onClose()}>
      <DialogContent className="flex max-h-[90svh] flex-col sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <WandSparkles className="size-5 text-[var(--color-primary)]" />
            Sugerir con IA
          </DialogTitle>
          <DialogDescription>
            Para cada movimiento pendiente, la IA propone el socio y el desglose, y dice en qué se basó. Nada se
            guarda hasta que marques y apruebes. Los números de cuenta no se envían a la IA.
          </DialogDescription>
        </DialogHeader>

        {resultado && (
          <div className="rounded-md border border-[var(--color-border)] p-3 text-xs">
            <p className="flex items-center gap-2 text-sm font-medium text-[var(--color-text)]">
              <CheckCircle2 className="size-4 text-[var(--status-good)]" />
              {resultado.aceptadas} {resultado.aceptadas === 1 ? "movimiento conciliado" : "movimientos conciliados"}.
            </p>
            {resultado.omitidas.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[var(--color-destructive)]">
                {resultado.omitidas.map((o) => (
                  <li key={o.extracto_id}>
                    Movimiento #{o.extracto_id} no se guardó: {o.motivo}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto rounded-md border border-[var(--color-border)]">
          {lista === null ? (
            <div className="space-y-3 p-8 text-center text-sm text-[var(--color-muted)]">
              <p>
                Se analizan los {LOTE} movimientos pendientes más recientes de Bancolombia. Cada búsqueda consulta la
                API de Claude y tiene costo.
              </p>
              <Button onClick={buscar} disabled={buscando}>
                <WandSparkles className="size-4" />
                {buscando ? "Analizando… puede tardar un minuto" : "Buscar sugerencias"}
              </Button>
            </div>
          ) : visibles.length === 0 ? (
            <p className="p-6 text-center text-sm text-[var(--color-muted)]">
              {vistos.length === 0
                ? "No hay movimientos pendientes por conciliar."
                : "No quedan propuestas en esta lista."}
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[var(--color-surface)] shadow-[0_1px_0_var(--color-border)]">
                <tr className="text-left text-[var(--color-muted)]">
                  <th className="w-8 p-2">
                    <input
                      type="checkbox"
                      aria-label="Marcar todas las propuestas"
                      checked={todasMarcadas}
                      disabled={aprobables.length === 0 || ocupado}
                      onChange={() =>
                        setMarcadas(todasMarcadas ? new Set() : new Set(aprobables.map((s) => s.extracto_id)))
                      }
                      className="accent-[var(--color-primary)]"
                    />
                  </th>
                  <th className="p-2 font-medium">Banco</th>
                  <th className="p-2 text-right font-medium">Monto</th>
                  <th className="p-2 font-medium">Socio y desglose propuestos</th>
                  <th className="p-2 font-medium">Periodo</th>
                  <th className="p-2 font-medium">En qué se basó</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {visibles.map((s) => (
                  <SugerenciaIAFila
                    key={s.extracto_id}
                    sugerencia={s}
                    marcada={marcadas.has(s.extracto_id)}
                    onAlternar={() => alternar(s.extracto_id)}
                    periodos={periodos.data ?? []}
                    periodoId={periodoDeFila(s)}
                    onPeriodo={(id) => setPeriodoDe((prev) => ({ ...prev, [s.extracto_id]: id }))}
                    onEditar={() => {
                      const periodo = periodoDeFila(s);
                      onEditar(s, periodo ? Number(periodo) : null);
                    }}
                    ocupado={ocupado}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>

        {sinSugerencia.length > 0 && (
          <details className="text-xs text-[var(--color-muted)]">
            <summary className="cursor-pointer">
              {sinSugerencia.length} {sinSugerencia.length === 1 ? "movimiento" : "movimientos"} sin propuesta: se
              registran a mano desde el monto
            </summary>
            <ul className="mt-1 max-h-28 space-y-0.5 overflow-auto pl-4">
              {sinSugerencia.map((m) => (
                <li key={m.extracto_id}>
                  {formatFechaCorta(m.fecha)} · {formatCOP(m.monto)} · {m.descripcion ?? "—"} — {m.motivo}
                </li>
              ))}
            </ul>
          </details>
        )}

        {error && <p className="text-sm text-[var(--color-destructive)]">{error}</p>}

        {lista !== null && (
          <DialogFooter className="items-center gap-3 sm:justify-between">
            <span className="text-xs text-[var(--color-muted)]">
              {seleccion.length} marcadas · {formatCOP(totalSel)}
            </span>
            <div className="flex flex-wrap justify-end gap-2">
              {altas.length > 0 && (
                <Button
                  variant="outline"
                  disabled={ocupado}
                  onClick={() => setMarcadas((prev) => new Set([...prev, ...altas.map((s) => s.extracto_id)]))}
                >
                  Marcar las de confianza alta ({altas.length})
                </Button>
              )}
              {restantes > 0 && (
                <Button variant="outline" onClick={buscar} disabled={ocupado}>
                  {buscando ? "Analizando…" : `Cargar más (quedan ${restantes})`}
                </Button>
              )}
              <Button variant="ghost" onClick={onClose} disabled={ocupado}>
                Cerrar
              </Button>
              <Button onClick={aprobar} disabled={ocupado || seleccion.length === 0}>
                <CheckCircle2 className="size-4" />
                {progreso ? `Guardando ${progreso.hechas} de ${progreso.total}…` : `Aprobar ${seleccion.length}`}
              </Button>
            </div>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
