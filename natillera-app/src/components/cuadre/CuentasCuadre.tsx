import type { ReactNode } from "react";
import { Wallet } from "lucide-react";
import { Input } from "@/components/ui/input";
import { formatCOP } from "@/lib/natillera/format";
import type { CuadreLiquidacion } from "@/lib/natillera/cuadreLiquidacion";
import { CampoCaja } from "@/components/cuadre/CampoCaja";
import { PCT_CONTADOR, PCT_DIGITADOR } from "@/lib/natillera/repartoAdministracion";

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

/** Banco y efectivo contados, cuentas por cobrar, lo que falta por pagar y el contador. */
export function CuentasCuadre({
  r,
  banco,
  efectivo,
  quien,
  onQuien,
  onGuardar,
  error,
}: {
  r: CuadreLiquidacion & { disponible: number; tendria: number; pagos: number };
  banco: number | null;
  efectivo: number | null;
  quien: string;
  onQuien: (v: string, guardar: boolean) => void;
  onGuardar: (clave: "caja_banco" | "caja_efectivo", v: number) => Promise<void>;
  error: string | null;
}) {
  const nPagados = r.aPagar.filter((x) => x.pagada).length;
  return (
    <section data-alcanza className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Wallet className="size-4 text-[var(--color-primary)]" /> ¿Alcanza para pagar la liquidación?
      </h2>
      <p className="mb-2 text-xs text-[var(--color-muted)]">
        Lo que hay en el banco y en efectivo, más lo que deben los socios que quedan debiendo, contra lo que falta por pagar a los socios, al contador y al digitador.
      </p>
      <div className="text-sm">
        <Fila signo="+" etiqueta={<label htmlFor="caja-banco">Saldo en el banco</label>}>
          <CampoCaja id="caja-banco" valor={banco} onGuardar={(v) => onGuardar("caja_banco", v)} />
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
                value={quien}
                onChange={(e) => onQuien(e.target.value, false)}
                onBlur={(e) => onQuien(e.target.value, true)}
              />
            </span>
          }
        >
          <CampoCaja id="caja-efectivo" valor={efectivo} onGuardar={(v) => onGuardar("caja_efectivo", v)} />
        </Fila>
        <Fila signo="=" etiqueta="Disponible hoy" valor={r.disponible} fuerte />
        <Fila
          signo="+"
          etiqueta="Cuentas por cobrar"
          valor={r.porCobrarTotal}
          nota={`${r.porCobrar.length} ${r.porCobrar.length === 1 ? "socio que queda" : "socios que quedan"} debiendo en la liquidación`}
        />
        <Fila signo="=" etiqueta="Tendría que haber" valor={r.tendria} fuerte />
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
          nota={
            r.contador.donado > 0
              ? `${PCT_CONTADOR} de la administración. Dona a la natillera las multas (${formatCOP(r.contador.multas)}) y las utilidades sin derecho (${formatCOP(r.contador.sinDerecho)}): ${formatCOP(r.contador.donado)} que quedan como disponible.`
              : `${PCT_CONTADOR} de la administración ${formatCOP(r.contador.administracion)} + multas ${formatCOP(r.contador.multas)} + utilidades sin derecho ${formatCOP(r.contador.sinDerecho)}`
          }
        />
        <Fila
          signo="−"
          etiqueta="Digitador"
          valor={r.digitador}
          nota={`${PCT_DIGITADOR} de la administración (${formatCOP(r.administracionTotal)})`}
        />
        <Resultado etiqueta="Si los que deben pagan" valor={r.tendria - r.pagos} />
        <Resultado etiqueta="Con la plata de hoy" valor={r.disponible - r.pagos} />
        {(r.retirados.porPagar > 0 || r.retirados.porCobrar > 0) && (
          <p className="mt-2 text-[11px] text-[var(--color-muted)]">
            Retirados (aparte, no entran en la cuenta): por pagarles {formatCOP(r.retirados.porPagar)} · deben {formatCOP(r.retirados.porCobrar)}.
          </p>
        )}
        {error && <p className="mt-2 text-xs text-[var(--color-destructive)]">{error}</p>}
      </div>
      <h3 className="mb-1 mt-5 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Cuentas por cobrar</h3>
      {r.porCobrar.length === 0 && <p className="text-xs text-[var(--color-muted)]">Nadie queda debiendo.</p>}
      <div className="text-sm">
        {r.porCobrar.map((x) => (
          <div key={x.id} className="flex justify-between gap-3 border-b border-[var(--color-border)] py-1">
            <span>{x.nombre}</span>
            <span className="tabular-nums text-[var(--color-destructive)]">{formatCOP(x.valor)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
