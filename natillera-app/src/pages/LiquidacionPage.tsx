import { useMemo, useState } from "react";
import { Wallet } from "lucide-react";
import { api, type Socio } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOPCompacto } from "@/lib/natillera/format";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { LiquidacionCard } from "@/components/dashboard/LiquidacionCard";
import { RetiradosOcultos } from "@/components/dashboard/RetiradosOcultos";
import { QuitarSocioModal } from "@/components/dashboard/QuitarSocioModal";

export function LiquidacionPage({ onVolver: _onVolver }: { onVolver: () => void }) {
  const { data, loading, error, reload } = useApi(() => api.liquidacion(), []);
  const socios = useApi(() => api.socios(), []);
  const [verRetirados, setVerRetirados] = useState(false);
  const [aQuitar, setAQuitar] = useState<Socio | null>(null);
  const retirados = useMemo(
    () => new Set((socios.data ?? []).filter((x) => x.estado === "inactivo").map((x) => x.id)),
    [socios.data],
  );

  // Mismo filtro que la tabla: solo socios con aportes o deudas.
  const moraDe = (f: { deducc_mora_ahorro: number; deducc_mora_intereses: number }) =>
    (f.deducc_mora_ahorro ?? 0) + (f.deducc_mora_intereses ?? 0);
  const conAlgo = (data ?? []).filter(
    (f) => f.total_aportes > 0 || f.deducc_prestamo > 0 || f.deducc_multas > 0 || moraDe(f) > 0 || (f.deducc_rifas ?? 0) > 0,
  );
  // Los retirados se ocultan (y salen de los totales) salvo que se pidan.
  const ocultos = verRetirados ? [] : conAlgo.filter((f) => retirados.has(f.id));
  const visibles = (data ?? []).filter((f) => verRetirados || !retirados.has(f.id));
  const filas = conAlgo.filter((f) => verRetirados || !retirados.has(f.id));
  const s = (fn: (f: (typeof filas)[number]) => number) => filas.reduce((t, f) => t + fn(f), 0);
  const aportes = s((f) => f.total_aportes);
  const deducciones = s(
    (f) => f.deducc_prestamo + f.deducc_multas + moraDe(f) + (f.deducc_rifas ?? 0),
  );
  const neto = s((f) => f.neto_a_recibir);
  const enNegativo = filas.filter((f) => f.neto_a_recibir < 0).length;

  return (
    <InformeLayout
      titulo="Liquidación"
      descripcion="Si el ciclo se cerrara hoy: cada socio recibe lo que aportó (ahorro, actividades, rifa e intereses pagados) menos lo que debe (saldo de préstamo, multas, mora de $1.000 por día y boletas de rifa sin pagar)."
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
            { titulo: "Actividades", tipo: "moneda" },
            { titulo: "Rifa", tipo: "moneda" },
            { titulo: "Intereses pagados", tipo: "moneda" },
            { titulo: "Total aportes", tipo: "moneda" },
            { titulo: "Saldo préstamo", tipo: "moneda" },
            { titulo: "Multas", tipo: "moneda" },
            { titulo: "Mora", tipo: "moneda" },
            { titulo: "Rifas sin pagar", tipo: "moneda" },
            { titulo: "Neto a recibir", tipo: "moneda" },
          ],
          filas: filas.map((f) => [
            f.nombre,
            f.ahorro,
            f.actividades,
            f.rifa_chance,
            f.intereses_pagados,
            f.total_aportes,
            -f.deducc_prestamo,
            -f.deducc_multas,
            -moraDe(f),
            -(f.deducc_rifas ?? 0),
            f.neto_a_recibir,
          ]),
          totales: [
            "TOTAL",
            s((f) => f.ahorro),
            s((f) => f.actividades),
            s((f) => f.rifa_chance),
            s((f) => f.intereses_pagados),
            aportes,
            -s((f) => f.deducc_prestamo),
            -s((f) => f.deducc_multas),
            -s(moraDe),
            -s((f) => f.deducc_rifas ?? 0),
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
          <LiquidacionCard filas={visibles} onQuitar={(id) => setAQuitar(socios.data?.find((x) => x.id === id) ?? null)} />
        )}
      </div>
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
