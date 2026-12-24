import { useState } from "react";
import { Scale } from "lucide-react";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { CuentasCuadre } from "@/components/cuadre/CuentasCuadre";
import { SociosPorPagar } from "@/components/cuadre/SociosPorPagar";
import { api } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOPCompacto } from "@/lib/natillera/format";
import { cuadreLiquidacion } from "@/lib/natillera/cuadreLiquidacion";

/**
 * Cuadre de caja para pagar la liquidación: banco y efectivo contados, lo que
 * deben los socios que quedan debiendo, lo que falta por pagar a los socios
 * (se marca a quién ya se le pagó) y lo que recibe el contador.
 */
export function CuadreCajaPage() {
  const liq = useApi(() => api.liquidacion(), []);
  const socios = useApi(() => api.socios(), []);
  const caja = useApi(() => api.cajaContada(), []);
  const pagadasQ = useApi(() => api.liquidacionesPagadas(), []);
  const [pagadasLocal, setPagadasLocal] = useState<Set<number> | null>(null);
  const [quienLocal, setQuienLocal] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pagadas = pagadasLocal ?? pagadasQ.data ?? null;

  const listo = !!liq.data && !!socios.data && !!caja.data;
  const base =
    liq.data && socios.data && caja.data
      ? cuadreLiquidacion(liq.data, socios.data, pagadas)
      : null;
  const disponible = (caja.data?.banco ?? 0) + (caja.data?.efectivo ?? 0);
  const r = base
    ? {
        ...base,
        disponible,
        tendria: disponible + base.porCobrarTotal,
        pagos: base.aPagarTotal + base.contador.total + base.digitador,
      }
    : null;
  const quien = quienLocal ?? caja.data?.efectivoQuien ?? "";

  function recargar() {
    setPagadasLocal(null);
    liq.reload();
    socios.reload();
    caja.reload();
    pagadasQ.reload();
  }

  async function guardar(
    clave: "caja_banco" | "caja_efectivo",
    v: number,
    descripcion?: string,
  ) {
    setError(null);
    try {
      await api.guardarCaja(
        clave,
        v,
        clave === "caja_efectivo" ? (descripcion ?? quien) : descripcion,
      );
      caja.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    }
  }

  async function marcar(id: number, pagada: boolean) {
    const antes = pagadas;
    const nuevo = new Set(antes ?? []);
    if (pagada) nuevo.add(id);
    else nuevo.delete(id);
    setPagadasLocal(nuevo);
    setError(null);
    try {
      await api.marcarLiquidacionPagada(id, pagada);
    } catch (e) {
      setPagadasLocal(antes);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <InformeLayout
      titulo="Cuadre de caja"
      descripcion="¿Alcanza para pagar la liquidación? Banco y efectivo contados, lo que deben los socios que quedan debiendo, lo que falta por pagar a los socios y lo que reciben el contador y el digitador."
      Icon={Scale}
      cargando={liq.loading || socios.loading || caja.loading}
      error={liq.error ?? socios.error ?? caja.error}
      listo={listo}
      onActualizar={recargar}
      resumen={
        r
          ? [
              {
                label: "Disponible hoy",
                valor: formatCOPCompacto(r.disponible),
                detalle: "Banco + efectivo",
              },
              {
                label: "Cuentas por cobrar",
                valor: formatCOPCompacto(r.porCobrarTotal),
                detalle: `${r.porCobrar.length} ${r.porCobrar.length === 1 ? "socio" : "socios"}`,
              },
              {
                label: "Falta por pagar",
                valor: formatCOPCompacto(r.pagos),
                detalle: "Socios + contador + digitador",
              },
              {
                label: "Si los que deben pagan",
                valor: formatCOPCompacto(Math.abs(r.tendria - r.pagos)),
                detalle: r.tendria - r.pagos >= 0 ? "Sobran" : "Faltan",
                tono: r.tendria - r.pagos >= 0 ? "bueno" : "alerta",
              },
            ]
          : undefined
      }
      excel={
        r
          ? () => [
              {
                nombre: "Cuadre",
                columnas: [
                  { titulo: "Concepto", tipo: "texto", ancho: 52 },
                  { titulo: "Valor", tipo: "moneda" },
                ],
                filas: [
                  ["Saldo en el banco", caja.data?.banco ?? 0],
                  [
                    `Efectivo${quien ? ` (lo tiene ${quien})` : ""}`,
                    caja.data?.efectivo ?? 0,
                  ],
                  ["Disponible hoy", r.disponible],
                  ["Cuentas por cobrar", r.porCobrarTotal],
                  ["Tendría que haber", r.tendria],
                  ["Falta por pagar a los socios", -r.aPagarTotal],
                  ["Digitador: 20 % de la administración", -r.digitador],
                  [
                    "Contador: 80 % de la administración",
                    -r.contador.administracion,
                  ],
                  ...(r.contador.donado > 0
                    ? [
                        [
                          "Donado por el contador (multas + utilidades sin derecho): queda en la natillera",
                          r.contador.donado,
                        ] as [string, number],
                      ]
                    : [
                        ["Contador: multas pagadas", -r.contador.multas] as [
                          string,
                          number,
                        ],
                        [
                          "Contador: utilidades sin derecho",
                          -r.contador.sinDerecho,
                        ] as [string, number],
                      ]),
                  [
                    "Si los que deben pagan (sobra / falta)",
                    r.tendria - r.pagos,
                  ],
                  [
                    "Con la plata de hoy (sobra / falta)",
                    r.disponible - r.pagos,
                  ],
                ],
              },
              {
                nombre: "Cuentas por cobrar",
                columnas: [
                  { titulo: "Socio", tipo: "texto", ancho: 32 },
                  { titulo: "Debe", tipo: "moneda" },
                ],
                filas: r.porCobrar.map((x) => [x.nombre, x.valor]),
                totales: ["TOTAL", r.porCobrarTotal],
              },
              {
                nombre: "Socios por pagar",
                columnas: [
                  { titulo: "Socio", tipo: "texto", ancho: 32 },
                  { titulo: "Neto a recibir", tipo: "moneda" },
                  { titulo: "Ya pagado", tipo: "texto" },
                ],
                filas: r.aPagar.map((x) => [
                  x.nombre,
                  x.valor,
                  x.pagada ? "Sí" : "",
                ]),
                totales: ["FALTA POR PAGAR", r.aPagarTotal, ""],
              },
            ]
          : undefined
      }
    >
      {r && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <CuentasCuadre
            r={r}
            banco={caja.data?.banco ?? null}
            efectivo={caja.data?.efectivo ?? null}
            quien={quien}
            onQuien={(v, guardarYa) => {
              setQuienLocal(v);
              if (guardarYa && caja.data?.efectivo != null)
                void guardar("caja_efectivo", caja.data.efectivo, v).catch(
                  () => {},
                );
            }}
            onGuardar={(clave, v) => guardar(clave, v)}
            error={error}
          />
          <SociosPorPagar
            filas={r.aPagar}
            puedeMarcar={pagadas != null}
            onMarcar={(id, p) => void marcar(id, p)}
          />
        </div>
      )}
    </InformeLayout>
  );
}
