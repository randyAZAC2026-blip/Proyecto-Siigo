import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LineaReparto, Periodo, Socio } from "@/lib/dashboard/api";
import { formatCOP, parseCOP } from "@/lib/natillera/format";
import { mesLargo, partirMonto } from "@/lib/natillera/controlPagos";

interface Linea {
  key: number;
  socioId: string;
  periodoId: string;
  valor: string;
}

const miles = (v: number) => (v > 0 ? v.toLocaleString("es-CO") : "");

/**
 * Reparte un pago entre varios socios o meses, o lo cambia de socio, mes o
 * valor. La primera línea se queda con el pago original.
 */
export function RepartirPagoForm({
  valorOriginal,
  socioId,
  periodoId,
  socios,
  periodos,
  mesFijo,
  totalFijo,
  motivoTotalFijo,
  onGuardar,
  onCancelar,
}: {
  valorOriginal: number;
  socioId: number;
  periodoId: number | null;
  socios: Socio[];
  periodos: Periodo[];
  /** Pagos con boletas: no se les cambia el mes. */
  mesFijo: boolean;
  /** Unido al banco o con boletas: se reparte el mismo total. */
  totalFijo: boolean;
  motivoTotalFijo: string;
  onGuardar: (lineas: LineaReparto[]) => Promise<void>;
  onCancelar: () => void;
}) {
  const [lineas, setLineas] = useState<Linea[]>([
    { key: 1, socioId: String(socioId), periodoId: periodoId != null ? String(periodoId) : "", valor: miles(valorOriginal) },
  ]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = lineas.reduce((t, l) => t + parseCOP(l.valor), 0);
  const faltaSocio = lineas.some((l) => !l.socioId);
  const enCero = lineas.some((l) => parseCOP(l.valor) <= 0);
  const totalMal = totalFijo && total !== valorOriginal;
  const sinCambios =
    lineas.length === 1 &&
    lineas[0].socioId === String(socioId) &&
    lineas[0].periodoId === (periodoId != null ? String(periodoId) : "") &&
    parseCOP(lineas[0].valor) === valorOriginal;

  const cambiar = (key: number, cambio: Partial<Linea>) =>
    setLineas((ls) => ls.map((l) => (l.key === key ? { ...l, ...cambio } : l)));

  function agregar() {
    setLineas((ls) => {
      const restante = valorOriginal - ls.reduce((t, l) => t + parseCOP(l.valor), 0);
      let base = ls;
      let valor = restante;
      // Sin saldo por repartir: la línea más grande se parte por la mitad.
      if (valor <= 0) {
        const mayor = ls.reduce((m, l) => (parseCOP(l.valor) > parseCOP(m.valor) ? l : m), ls[0]);
        const partes = partirMonto(parseCOP(mayor.valor));
        valor = partes.nuevo;
        base = ls.map((l) => (l.key === mayor.key ? { ...l, valor: miles(partes.queda) } : l));
      }
      const key = Math.max(...ls.map((l) => l.key)) + 1;
      return [...base, { key, socioId: "", periodoId: ls[0].periodoId, valor: miles(valor) }];
    });
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      await onGuardar(
        lineas.map((l) => ({
          socio_id: Number(l.socioId),
          periodo_id: l.periodoId ? Number(l.periodoId) : null,
          valor: parseCOP(l.valor),
        })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setGuardando(false);
    }
  }

  return (
    <div className="space-y-2 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] p-3">
      {lineas.map((l, i) => (
        <div key={l.key} className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Socio"
            value={l.socioId}
            onChange={(e) => cambiar(l.key, { socioId: e.target.value })}
            className="h-9 min-w-0 flex-1 basis-40 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-sm"
          >
            <option value="">— ¿De quién? —</option>
            {socios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
          <select
            aria-label="Mes"
            value={l.periodoId}
            disabled={mesFijo}
            onChange={(e) => cambiar(l.key, { periodoId: e.target.value })}
            className="h-9 w-32 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-sm disabled:opacity-60"
          >
            {periodos.map((p) => (
              <option key={p.id} value={p.id}>
                {mesLargo(p.nombre)}
              </option>
            ))}
          </select>
          <Input
            inputMode="numeric"
            aria-label="Valor"
            value={l.valor}
            onChange={(e) => cambiar(l.key, { valor: miles(parseCOP(e.target.value)) })}
            className="h-9 w-28 tabular-nums"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Quitar línea"
            disabled={i === 0}
            onClick={() => setLineas((ls) => ls.filter((x) => x.key !== l.key))}
          >
            <X className="size-4" />
          </Button>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={agregar}>
          <Plus className="size-4" /> Agregar socio
        </Button>
        <span className={`text-xs tabular-nums ${totalMal ? "text-[var(--color-destructive)]" : "text-[var(--color-muted)]"}`}>
          Total {formatCOP(total)}
          {totalFijo ? ` de ${formatCOP(valorOriginal)}` : valorOriginal !== total ? ` (antes ${formatCOP(valorOriginal)})` : ""}
        </span>
      </div>
      {totalMal && <p className="text-xs text-[var(--color-destructive)]">{motivoTotalFijo}</p>}
      {error && <p className="text-xs text-[var(--color-destructive)]">{error}</p>}

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" size="sm" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={guardar}
          disabled={guardando || faltaSocio || enCero || totalMal || sinCambios}
        >
          {guardando ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </div>
  );
}
