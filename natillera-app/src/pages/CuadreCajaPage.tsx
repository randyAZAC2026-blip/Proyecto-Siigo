import { useState, type ReactNode } from "react";
import { Scale } from "lucide-react";
import { Input } from "@/components/ui/input";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { api, type CuadreCaja } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatCOPCompacto, formatFechaCorta, parseCOP } from "@/lib/natillera/format";
import { AlcanzaLiquidacion } from "@/components/cuadre/AlcanzaLiquidacion";

type Signo = "+" | "−" | "=";

function Linea({ etiqueta, valor, signo, nota, fuerte }: { etiqueta: ReactNode; valor: number; signo?: Signo; nota?: string; fuerte?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-4 py-1.5 ${fuerte ? "mt-1 border-t border-[var(--color-text)] pt-2 font-semibold" : ""}`}>
      <div className="min-w-0">
        <span>
          {signo && <span className="mr-1.5 inline-block w-3 text-[var(--color-muted)]">{signo}</span>}
          {etiqueta}
        </span>
        {nota && <div className="pl-[1.125rem] text-[11px] text-[var(--color-muted)]">{nota}</div>}
      </div>
      <span className="shrink-0 tabular-nums">{formatCOP(valor)}</span>
    </div>
  );
}

function Bloque({ titulo, descripcion, children }: { titulo: string; descripcion: string; children: ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]">
      <h2 className="text-sm font-semibold">{titulo}</h2>
      <p className="mb-2 text-xs text-[var(--color-muted)]">{descripcion}</p>
      <div className="text-sm">{children}</div>
    </section>
  );
}

function Diferencia({ etiqueta, valor }: { etiqueta: string; valor: number }) {
  const cuadra = Math.abs(valor) < 1000;
  return (
    <div
      className={`mt-2 flex justify-between gap-4 rounded-md px-2 py-2 font-bold ${
        cuadra ? "bg-[var(--color-success)]/10 text-[var(--color-success)]" : "bg-[var(--color-warning)]/10 text-[var(--color-warning)]"
      }`}
    >
      <span>{cuadra ? `${etiqueta}: cuadra` : `${etiqueta}: ${valor > 0 ? "sobran" : "faltan"}`}</span>
      <span className="tabular-nums">{formatCOP(Math.abs(valor))}</span>
    </div>
  );
}

/** Totales del cuadre (también para el resumen y el Excel). */
function calcular(c: CuadreCaja) {
  const f = c.fuentes;
  const total =
    f.ahorro + f.ahorro_bloqueado + f.rifa - f.premios + f.actividades + f.intereses + f.multas + f.rendimientos_banco - f.gastos_banco;
  // Lo que no encaje en préstamo, banco o efectivo (no debería haber).
  const otros = total - (c.prestado + c.en_banco + c.en_efectivo);
  const b = c.banco;
  const natilleraEnBanco = b.saldo == null ? null : b.saldo - (b.saldo_inicial ?? 0) - b.personal - b.sin_registrar;
  return { total, otros, natilleraEnBanco, difBanco: natilleraEnBanco == null ? null : natilleraEnBanco - c.en_banco };
}

/**
 * Cuadre de caja: cuánto dinero debe tener la natillera (ahorros, rifa,
 * actividades, intereses, multas), dónde debe estar (prestado, banco,
 * efectivo) y si el banco y el efectivo cuadran.
 */
export function CuadreCajaPage() {
  const datos = useApi(() => api.cuadreCaja(), []);
  const [efectivoContado, setEfectivoContado] = useState("");
  const c = datos.data;
  const r = c ? calcular(c) : null;
  const contado = efectivoContado.trim() ? parseCOP(efectivoContado) : null;

  return (
    <InformeLayout
      titulo="Cuadre de caja"
      descripcion="Cuánto dinero debe tener la natillera entre ahorros, rifa, actividades, intereses de préstamos y multas; cuánto de eso está prestado y cuánto debe estar en el banco o en efectivo, comparado con el banco."
      Icon={Scale}
      cargando={datos.loading}
      error={datos.error}
      listo={!!c}
      onActualizar={datos.reload}
      resumen={
        c && r
          ? [
              { label: "Total que debe haber", valor: formatCOPCompacto(r.total) },
              { label: "Prestado (por cobrar)", valor: formatCOPCompacto(c.prestado) },
              { label: "Debe estar en el banco", valor: formatCOPCompacto(c.en_banco) },
              { label: "Debe estar en efectivo", valor: formatCOPCompacto(c.en_efectivo) },
              ...(r.difBanco != null
                ? [
                    {
                      label: "Banco vs. registros",
                      valor: formatCOPCompacto(r.difBanco),
                      detalle: Math.abs(r.difBanco) < 1000 ? "Cuadra" : r.difBanco > 0 ? "Sobra en el banco" : "Falta en el banco",
                      tono: (Math.abs(r.difBanco) < 1000 ? "bueno" : "alerta") as "bueno" | "alerta",
                    },
                  ]
                : []),
            ]
          : undefined
      }
      excel={
        c && r
          ? () => [
              {
                nombre: "Cuadre de caja",
                columnas: [
                  { titulo: "Concepto", tipo: "texto", ancho: 52 },
                  { titulo: "Valor", tipo: "moneda" },
                ],
                filas: [
                  ["LO QUE DEBE HABER", null],
                  ["Ahorros", c.fuentes.ahorro],
                  ["Ahorro bloqueado", c.fuentes.ahorro_bloqueado],
                  ["Rifa recaudada", c.fuentes.rifa],
                  ["Premios pagados (rifa polla y actividades)", -c.fuentes.premios],
                  ["Actividades vendidas", c.fuentes.actividades],
                  ["Intereses de préstamos", c.fuentes.intereses],
                  ["Multas pagadas", c.fuentes.multas],
                  ["Rendimientos del banco", c.fuentes.rendimientos_banco],
                  ["Gastos del banco", -c.fuentes.gastos_banco],
                  ["Total que debe haber", r.total],
                  ["DÓNDE DEBE ESTAR", null],
                  ["Prestado a socios (por cobrar)", c.prestado],
                  ["En el banco", c.en_banco],
                  ["En efectivo", c.en_efectivo],
                  ...(r.otros ? [["Otros", r.otros] as [string, number]] : []),
                  ["CONTRA EL BANCO", null],
                  ["Saldo de la cuenta", c.banco.saldo],
                  ["Saldo que ya tenía la cuenta al empezar", -(c.banco.saldo_inicial ?? 0)],
                  ["Plata personal en la cuenta (neto)", -c.banco.personal],
                  ["Movimientos del banco sin registrar (neto)", -c.banco.sin_registrar],
                  ["Natillera en el banco según el extracto", r.natilleraEnBanco],
                  ["Diferencia con lo registrado", r.difBanco],
                ],
              },
            ]
          : undefined
      }
    >
      <div className="mb-4">
        <AlcanzaLiquidacion />
      </div>
      {c && r && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Bloque titulo="1. ¿Cuánto dinero debe haber?" descripcion="Todo lo que ha entrado a la natillera, menos lo que ya salió en premios y gastos del banco.">
            <Linea signo="+" etiqueta="Ahorros" valor={c.fuentes.ahorro} />
            {c.fuentes.ahorro_bloqueado > 0 && (
              <Linea signo="+" etiqueta="Ahorro bloqueado" valor={c.fuentes.ahorro_bloqueado} nota="No se reparte, pero la plata está." />
            )}
            <Linea signo="+" etiqueta="Rifa recaudada" valor={c.fuentes.rifa} />
            <Linea signo="+" etiqueta="Actividades vendidas" valor={c.fuentes.actividades} />
            <Linea signo="−" etiqueta="Premios pagados" valor={c.fuentes.premios} nota="De la rifa polla y de las actividades." />
            <Linea signo="+" etiqueta="Utilidad de intereses de préstamos" valor={c.fuentes.intereses} />
            <Linea signo="+" etiqueta="Multas pagadas" valor={c.fuentes.multas} />
            <Linea signo="+" etiqueta="Rendimientos del banco" valor={c.fuentes.rendimientos_banco} />
            <Linea signo="−" etiqueta="Gastos del banco" valor={c.fuentes.gastos_banco} />
            <Linea signo="=" etiqueta="Total que debe haber" valor={r.total} fuerte />
          </Bloque>

          <Bloque titulo="2. ¿Dónde debe estar?" descripcion="Lo prestado está en manos de los socios; el resto, en el banco o en efectivo según cómo se registró cada pago.">
            <Linea etiqueta="Prestado a socios (por cobrar)" valor={c.prestado} nota="Préstamos entregados menos abonos a capital." />
            <Linea etiqueta="En el banco" valor={c.en_banco} nota="Pagos y préstamos unidos a un movimiento del banco, más rendimientos y menos gastos." />
            <Linea etiqueta="En efectivo" valor={c.en_efectivo} nota="Pagos y préstamos registrados sin banco." />
            {r.otros !== 0 && <Linea etiqueta="Otros" valor={r.otros} />}
            <Linea signo="=" etiqueta="Total" valor={r.total} fuerte />
            <div className="mt-3 space-y-1">
              <label htmlFor="cc-efectivo" className="text-xs text-[var(--color-muted)]">
                Efectivo que tiene hoy la tesorería (para comparar; no se guarda)
              </label>
              <Input
                id="cc-efectivo"
                inputMode="numeric"
                className="h-9 tabular-nums"
                placeholder={formatCOP(c.en_efectivo)}
                value={efectivoContado}
                onChange={(e) => setEfectivoContado(e.target.value)}
              />
              {contado != null && <Diferencia etiqueta="Efectivo" valor={contado - c.en_efectivo} />}
            </div>
          </Bloque>

          <Bloque
            titulo="3. ¿Cuadra con el banco?"
            descripcion="Saldo de la cuenta menos lo que no es de la natillera o aún no se ha registrado, contra lo que debe estar en el banco."
          >
            {c.banco.saldo == null ? (
              <p className="text-[var(--color-muted)]">No hay extractos con saldo cargados.</p>
            ) : (
              <>
                <Linea
                  etiqueta={`Saldo de la cuenta al ${formatFechaCorta(c.banco.fecha)}`}
                  valor={c.banco.saldo}
                  nota={
                    c.banco.fecha_ultimo_saldo && c.banco.fecha_ultimo_saldo !== c.banco.fecha
                      ? `Último saldo del extracto (${formatFechaCorta(c.banco.fecha_ultimo_saldo)}): ${formatCOP(c.banco.ultimo_saldo_extracto ?? 0)}, más los movimientos cargados después.`
                      : undefined
                  }
                />
                {(c.banco.saldo_inicial ?? 0) !== 0 && (
                  <Linea
                    signo="−"
                    etiqueta={`Saldo que ya tenía la cuenta al ${formatFechaCorta(c.banco.fecha_inicial)}`}
                    valor={c.banco.saldo_inicial ?? 0}
                    nota="Antes del primer movimiento cargado."
                  />
                )}
                <Linea signo="−" etiqueta="Plata personal en la cuenta (neto)" valor={c.banco.personal} />
                <Linea
                  signo="−"
                  etiqueta="Movimientos sin registrar en la natillera (neto)"
                  valor={c.banco.sin_registrar}
                  nota={`${c.banco.n_sin_registrar} movimientos pendientes o sin desglosar del todo en Banco.`}
                />
                <Linea signo="=" etiqueta="Natillera en el banco según el extracto" valor={r.natilleraEnBanco ?? 0} fuerte />
                <Linea etiqueta="Debe estar en el banco (registros)" valor={c.en_banco} />
                <Diferencia etiqueta="Banco" valor={r.difBanco ?? 0} />
                <p className="mt-2 text-[11px] text-[var(--color-muted)]">
                  Si no cuadra: revisa en Banco los movimientos pendientes, los desgloses cuyo valor no coincide con el movimiento y los
                  extractos que falten por cargar.
                </p>
              </>
            )}
          </Bloque>
        </div>
      )}
    </InformeLayout>
  );
}
