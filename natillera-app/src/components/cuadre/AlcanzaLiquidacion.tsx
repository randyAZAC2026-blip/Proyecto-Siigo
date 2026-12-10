import { useState, type ReactNode } from "react";
import { Wallet } from "lucide-react";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP } from "@/lib/natillera/format";
import { cuadreLiquidacion } from "@/lib/natillera/cuadreLiquidacion";
import { CampoCaja } from "@/components/cuadre/CampoCaja";

function Fila({ signo, etiqueta, valor, nota, fuerte, children }: {
  signo?: string;
  etiqueta: ReactNode;
  valor?: number;
  nota?: ReactNode;
  fuerte?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`flex items-start justify-between gap-3 py-1.5 ${fuerte ? "mt-1 border-t border-[var(--color-text)] pt-2 font-semibold" : ""}`}>
      <div className="min-w-0">
        {signo && <span className="mr-1.5 inline-block w-3 text-[var(--color-muted)]">{signo}</span>}
        {etiqueta}
        {nota && <div className="pl-[1.125rem] text-[11px] font-normal text-[var(--color-muted)]">{nota}</div>}
      </div>
      {children ?? <span className="shrink-0 tabular-nums">{formatCOP(valor ?? 0)}</span>}
    </div>
  );
}

function Resultado({ etiqueta, valor }: { etiqueta: string; valor: number }) {
  const sobra = valor >= 0;
  return (
    <div className={`mt-2 flex justify-between gap-4 rounded-md px-2 py-2 font-bold ${sobra ? "bg-[var(--color-success)]/10 text-[var(--color-success)]" : "bg-[var(--color-warning)]/10 text-[var(--color-warning)]"}`}>
      <span>{etiqueta}: {sobra ? "sobran" : "faltan"}</span>
      <span className="tabular-nums">{formatCOP(Math.abs(valor))}</span>
    </div>
  );
}

/**
 * ¿Alcanza para pagar la liquidación? Banco y efectivo contados (se guardan),
 * más lo que deben los socios que quedan en negativo, contra lo que falta por
 * pagar a los socios y lo que recibe el contador.
 */
export function AlcanzaLiquidacion() {
  const liq = useApi(() => api.liquidacion(), []);
  const socios = useApi(() => api.socios(), []);
  const caja = useApi(() => api.cajaContada(), []);
  const pagadasQ = useApi(() => api.liquidacionesPagadas(), []);
  const [pagadas, setPagadas] = useState<Set<number> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quien, setQuien] = useState<string | null>(null);
  const pag = pagadas ?? pagadasQ.data ?? null;

  if (!liq.data || !socios.data || !caja.data) return null;
  const r = cuadreLiquidacion(liq.data, socios.data, pag);
  const banco = caja.data.banco ?? 0;
  const efectivo = caja.data.efectivo ?? 0;
  const disponible = banco + efectivo;
  const tendria = disponible + r.porCobrarTotal;
  const pagos = r.aPagarTotal + r.contador.total;
  const quienEf = quien ?? caja.data.efectivoQuien ?? "";
  const nPagados = r.aPagar.filter((x) => x.pagada).length;

  async function guardar(clave: "caja_banco" | "caja_efectivo", v: number, descripcion?: string) {
    setError(null);
    try {
      await api.guardarCaja(clave, v, descripcion);
      caja.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    }
  }
  async function marcar(id: number, pagada: boolean) {
    const antes = pag;
    const nuevo = new Set(antes ?? []);
    if (pagada) nuevo.add(id);
    else nuevo.delete(id);
    setPagadas(nuevo);
    setError(null);
    try {
      await api.marcarLiquidacionPagada(id, pagada);
    } catch (e) {
      setPagadas(antes);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section data-alcanza className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Wallet className="size-4 text-[var(--color-primary)]" /> ¿Alcanza para pagar la liquidación?
      </h2>
      <p className="mb-2 text-xs text-[var(--color-muted)]">
        Lo que hay hoy en el banco y en efectivo, más lo que deben los socios que quedan debiendo, contra lo que falta por pagar a los socios y al contador.
      </p>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="text-sm">
          <Fila signo="+" etiqueta={<label htmlFor="caja-banco">Saldo en el banco</label>}>
            <CampoCaja id="caja-banco" valor={caja.data.banco} onGuardar={(v) => guardar("caja_banco", v)} />
          </Fila>
          <Fila
            signo="+"
            etiqueta={<label htmlFor="caja-efectivo">Efectivo</label>}
            nota={
              <span className="inline-flex items-center gap-1">
                lo tiene
                <Input
                  aria-label="Quién tiene el efectivo"
                  className="h-6 w-28 px-1.5 text-[11px]"
                  value={quienEf}
                  onChange={(e) => setQuien(e.target.value)}
                  onBlur={() => quien != null && void guardar("caja_efectivo", efectivo, quien).catch(() => {})}
                />
              </span>
            }
          >
            <CampoCaja id="caja-efectivo" valor={caja.data.efectivo} onGuardar={(v) => guardar("caja_efectivo", v, quienEf)} />
          </Fila>
          <Fila signo="=" etiqueta="Disponible hoy" valor={disponible} fuerte />
          <Fila signo="+" etiqueta="Cuentas por cobrar" valor={r.porCobrarTotal} nota={`${r.porCobrar.length} ${r.porCobrar.length === 1 ? "socio que queda" : "socios que quedan"} debiendo en la liquidación`} />
          <Fila signo="=" etiqueta="Tendría que haber" valor={tendria} fuerte />
          <Fila
            signo="−"
            etiqueta="Falta por pagar a los socios"
            valor={r.aPagarTotal}
            nota={`${r.aPagar.length - nPagados} con saldo a favor${nPagados ? ` (${nPagados} ya pagados no cuentan)` : ""}`}
          />
          <Fila
            signo="−"
            etiqueta="Contador"
            valor={r.contador.total}
            nota={`Administración ${formatCOP(r.contador.administracion)} + multas ${formatCOP(r.contador.multas)} + utilidades sin derecho ${formatCOP(r.contador.sinDerecho)}`}
          />
          <Resultado etiqueta="Si los que deben pagan" valor={tendria - pagos} />
          <Resultado etiqueta="Con la plata de hoy" valor={disponible - pagos} />
          {(r.retirados.porPagar > 0 || r.retirados.porCobrar > 0) && (
            <p className="mt-2 text-[11px] text-[var(--color-muted)]">
              Retirados (aparte, no entran en la cuenta): por pagarles {formatCOP(r.retirados.porPagar)} · deben {formatCOP(r.retirados.porCobrar)}.
            </p>
          )}
          {error && <p className="mt-2 text-xs text-[var(--color-destructive)]">{error}</p>}
        </div>
        <div className="space-y-4 text-sm">
          <div>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Cuentas por cobrar</h3>
            {r.porCobrar.length === 0 && <p className="text-xs text-[var(--color-muted)]">Nadie queda debiendo.</p>}
            {r.porCobrar.map((x) => (
              <div key={x.id} className="flex justify-between gap-3 border-b border-[var(--color-border)] py-1">
                <span>{x.nombre}</span>
                <span className="tabular-nums text-[var(--color-destructive)]">{formatCOP(x.valor)}</span>
              </div>
            ))}
          </div>
          <details>
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
              Socios por pagar ({r.aPagar.length - nPagados} de {r.aPagar.length}) · marca los que ya se les pagó
            </summary>
            <div className="mt-1 max-h-80 overflow-y-auto">
              {r.aPagar.map((x) => (
                <label key={x.id} className={`flex cursor-pointer items-center justify-between gap-3 border-b border-[var(--color-border)] py-1 ${x.pagada ? "text-[var(--color-muted)] line-through" : ""}`}>
                  <span className="flex items-center gap-2">
                    <input type="checkbox" checked={x.pagada} disabled={pag == null} onChange={(e) => void marcar(x.id, e.target.checked)} aria-label={`Ya se le pagó a ${x.nombre}`} />
                    {x.nombre}
                  </span>
                  <span className="tabular-nums">{formatCOP(x.valor)}</span>
                </label>
              ))}
            </div>
            {pag == null && <p className="mt-1 text-[11px] text-[var(--color-muted)]">Para marcar pagados, corre supabase-cuadre-liquidacion.sql.</p>}
          </details>
        </div>
      </div>
    </section>
  );
}
