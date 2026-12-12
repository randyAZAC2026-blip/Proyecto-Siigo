import { useState } from "react";
import { api, type Liquidacion, type RubroAjustable, type RubroLiquidacion } from "@/lib/dashboard/api";

/**
 * Cambios que se hacen desde el recibo de liquidación: quitar o volver a poner
 * un rubro, utilidades desde un mes y ajustar a mano una utilidad. Después de
 * cada cambio recarga el recibo y avisa a la liquidación.
 */
export function useCambiosRecibo(socioId: number | null, liq: Liquidacion | undefined, recargar: () => void, onCambio?: () => void) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sin = liq?.liquida_sin ?? null;
  const quitado = (r: RubroLiquidacion) => sin?.includes(r) ?? false;

  async function hacer(fn: () => Promise<unknown>) {
    if (socioId == null) return;
    setOcupado(true);
    setError(null);
    try {
      await fn();
      recargar();
      onCambio?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return {
    ocupado,
    error,
    sin,
    quitado,
    cambiarRubro: (r: RubroLiquidacion) =>
      sin && socioId != null
        ? hacer(() => api.rubrosLiquidacion(socioId, quitado(r) ? sin.filter((x) => x !== r) : [...sin, r]))
        : Promise.resolve(),
    cambiarDesde: (periodoId: number | null) => (socioId != null ? hacer(() => api.liquidaDesde(socioId, periodoId)) : Promise.resolve()),
    /** Ajusta la utilidad (null = vuelve a lo calculado). */
    ajustar: (r: RubroAjustable, valor: number | null, motivo?: string) =>
      socioId != null ? hacer(() => api.ajustarUtilidad(socioId, r, valor, motivo)) : Promise.resolve(),
    /** Ajuste guardado de un rubro, si lo tiene. */
    ajuste: (r: RubroAjustable): { valor: number; motivo?: string } | null => {
      const a = liq?.ajuste_utilidades;
      if (!a || a[r] == null) return null;
      const m = a[`motivo_${r}`];
      return { valor: Number(a[r]), motivo: typeof m === "string" ? m : undefined };
    },
  };
}
