import { useMemo, useState } from "react";
import { Wallet } from "lucide-react";
import { api, type Socio } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOPCompacto } from "@/lib/natillera/format";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { LiquidacionCard } from "@/components/dashboard/LiquidacionCard";
import { RetiradosOcultos } from "@/components/dashboard/RetiradosOcultos";
import { QuitarSocioModal } from "@/components/dashboard/QuitarSocioModal";
import { ReciboLiquidacionModal } from "@/components/estado/ReciboLiquidacionModal";
import { multasEnLiquidacion, rifaEnLiquidacion } from "@/lib/natillera/rifaPolla";
import { deduccionesExtra } from "@/lib/natillera/deduccionesLiquidacion";

export function LiquidacionPage({ onVolver: _onVolver }: { onVolver: () => void }) {
  const { data, loading, error, reload } = useApi(() => api.liquidacion(), []);
  const socios = useApi(() => api.socios(), []);
  const [verRetirados, setVerRetirados] = useState(false);
  const [aQuitar, setAQuitar] = useState<Socio | null>(null);
  const [recibo, setRecibo] = useState<number | null>(null);
  const retirados = useMemo(
    () => new Set((socios.data ?? []).filter((x) => x.estado === "inactivo").map((x) => x.id)),
    [socios.data],
  );

  // Mismo filtro que la tabla: solo socios con aportes o deudas.
  const extras = deduccionesExtra(data ?? []);
  const conAlgo = (data ?? []).filter(
    (f) => f.total_aportes > 0 || f.deducc_prestamo > 0 || f.deducc_multas > 0 || extras.some((d) => d.valor(f) > 0),
  );
  // Los retirados se ocultan (y salen de los totales) salvo que se pidan.
  const ocultos = verRetirados ? [] : conAlgo.filter((f) => retirados.has(f.id));
  const visibles = (data ?? []).filter((f) => verRetirados || !retirados.has(f.id));
  const filas = conAlgo.filter((f) => verRetirados || !retirados.has(f.id));
  const s = (fn: (f: (typeof filas)[number]) => number) => filas.reduce((t, f) => t + fn(f), 0);
  const aportes = s((f) => f.total_aportes);
  const deducciones = s(
    (f) => f.deducc_prestamo + f.deducc_multas + extras.reduce((t, d) => t + d.valor(f), 0),
  );
  const neto = s((f) => f.neto_a_recibir);
  const enNegativo = filas.filter((f) => f.neto_a_recibir < 0).length;
  const conMultas = filas.some((f) => f.utilidad_multas != null);

  return (
    <InformeLayout
      titulo="Liquidación"
      descripcion="Si el ciclo se cerrara hoy: cada socio recibe su ahorro, la utilidad de actividades (vendido menos premios, por cada boleta que vendió) y su parte de las utilidades (rifa polla, multas e intereses de préstamos que pagaron todos, según su ahorro), menos lo que debe (saldo de préstamo, multas, intereses pendientes, administración y su parte de los gastos del banco). En el recibo de cada socio se le pueden quitar los rubros a los que no tiene derecho."
      Icon={Wallet}
      horizontal
      cargando={loading}
      error={error}
      listo={!!data}
      onActualizar={reload}
      resumen={[
        { label: "Socios a liquidar", valor: String(filas.length) },
        { label: "Aportes", valor: formatCOPCompacto(aportes) },
        { label: "Deducciones", valor: formatCOPCompacto(-deducciones) },
        {
          label: "Neto a pagar",
          valor: formatCOPCompacto(neto),
          detalle: enNegativo > 0 ? `${enNegativo} socios quedan debiendo` : "Ningún socio queda debiendo",
          tono: enNegativo > 0 ? "alerta" : "bueno",
        },
      ]}
      excel={() => [
        {
          nombre: "Liquidación",
          columnas: [
            { titulo: "Socio", tipo: "texto", ancho: 30 },
            { titulo: "Ahorro", tipo: "moneda" },
            { titulo: filas[0]?.utilidad_actividades != null ? "Utilidad actividades" : "Actividades", tipo: "moneda" },
            { titulo: filas.some((f) => f.utilidad_rifa_polla != null) ? "Utilidad rifa polla" : "Rifa", tipo: "moneda" },
            ...(conMultas ? [{ titulo: "Utilidad multas", tipo: "moneda" as const }] : []),
            { titulo: filas[0]?.utilidad_intereses != null ? "Utilidad intereses" : "Intereses pagados", tipo: "moneda" },
            { titulo: "Total aportes", tipo: "moneda" },
            { titulo: "Saldo préstamo", tipo: "moneda" },
            { titulo: "Multas", tipo: "moneda" },
            ...extras.map((d) => ({ titulo: d.largo, tipo: "moneda" as const })),
            { titulo: "Neto a recibir", tipo: "moneda" },
          ],
          filas: filas.map((f) => [
            f.nombre,
            f.ahorro,
            f.actividades,
            rifaEnLiquidacion(f).valor,
            ...(conMultas ? [multasEnLiquidacion(f)?.valor ?? 0] : []),
            f.intereses_pagados,
            f.total_aportes,
            -f.deducc_prestamo,
            -f.deducc_multas,
            ...extras.map((d) => -d.valor(f)),
            f.neto_a_recibir,
          ]),
          totales: [
            "TOTAL",
            s((f) => f.ahorro),
            s((f) => f.actividades),
            s((f) => rifaEnLiquidacion(f).valor),
            ...(conMultas ? [s((f) => multasEnLiquidacion(f)?.valor ?? 0)] : []),
            s((f) => f.intereses_pagados),
            aportes,
            -s((f) => f.deducc_prestamo),
            -s((f) => f.deducc_multas),
            ...extras.map((d) => -s((f) => d.valor(f))),
            neto,
          ],
        },
      ]}
    >
      <div className="space-y-3">
        <RetiradosOcultos
          n={conAlgo.filter((f) => retirados.has(f.id)).length}
          ver={verRetirados}
          onCambio={setVerRetirados}
          porCobrar={ocultos.reduce((t, f) => t + f.deducc_prestamo, 0)}
          porDevolver={ocultos.reduce((t, f) => t + Math.max(0, f.neto_a_recibir), 0)}
        />
        {data && (
          <LiquidacionCard
            filas={visibles}
            onQuitar={(id) => setAQuitar(socios.data?.find((x) => x.id === id) ?? null)}
            onRecibo={setRecibo}
          />
        )}
      </div>
      {recibo != null && <ReciboLiquidacionModal socioId={recibo} onClose={() => setRecibo(null)} onCambio={reload} />}
      <QuitarSocioModal
        conservarAhorro
        socio={aQuitar}
        onClose={() => setAQuitar(null)}
        onHecho={() => {
          socios.reload();
          reload();
        }}
      />
    </InformeLayout>
  );
}
