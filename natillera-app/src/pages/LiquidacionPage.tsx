import { useMemo, useState } from "react";
import { Wallet } from "lucide-react";
import { api, type Socio } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOPCompacto } from "@/lib/natillera/format";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { LiquidacionCard } from "@/components/dashboard/LiquidacionCard";
import { RetiradosOcultos } from "@/components/dashboard/RetiradosOcultos";
import { QuitarSocioModal } from "@/components/dashboard/QuitarSocioModal";
import { ContadorAdministracion } from "@/components/dashboard/ContadorAdministracion";
import { TarjetasUtilidad } from "@/components/dashboard/TarjetasUtilidad";
import { tarjetasUtilidadAnio } from "@/lib/natillera/utilidadesResumen";
import { ReciboLiquidacionModal } from "@/components/estado/ReciboLiquidacionModal";
import { multasEnLiquidacion, rifaEnLiquidacion } from "@/lib/natillera/rifaPolla";
import { deduccionesExtra } from "@/lib/natillera/deduccionesLiquidacion";
import { simularPagoDeudas } from "@/lib/natillera/simulacionPagoDeudas";
import { CONTADOR_DONA_MULTAS_Y_SIN_DERECHO as DONA, repartirAdministracion } from "@/lib/natillera/repartoAdministracion";

export function LiquidacionPage({ onVolver: _onVolver }: { onVolver: () => void }) {
  const { data, loading, error, reload } = useApi(() => api.liquidacion(), []);
  const socios = useApi(() => api.socios(), []);
  const [verRetirados, setVerRetirados] = useState(false);
  const [aQuitar, setAQuitar] = useState<Socio | null>(null);
  const [recibo, setRecibo] = useState<number | null>(null);
  // Socios que ya aceptaron su liquidación (fila en verde). null: falta el SQL.
  const aceptadasQ = useApi(() => api.liquidacionesAceptadas(), []);
  const [aceptadasLocal, setAceptadasLocal] = useState<Map<number, string> | null>(null);
  const [errorAceptada, setErrorAceptada] = useState<string | null>(null);
  const [ocultarAceptadas, setOcultarAceptadas] = useState(false);
  const aceptadas = aceptadasLocal ?? aceptadasQ.data ?? null;
  async function marcarAceptada(socioId: number, aceptada: boolean) {
    const antes = aceptadas;
    const nuevo = new Map(antes ?? []);
    if (aceptada) nuevo.set(socioId, new Date().toISOString());
    else nuevo.delete(socioId);
    setAceptadasLocal(nuevo);
    setErrorAceptada(null);
    try {
      await api.marcarLiquidacionAceptada(socioId, aceptada);
    } catch (e) {
      setAceptadasLocal(antes);
      setErrorAceptada(e instanceof Error ? e.message : String(e));
    }
  }
  // Socios a los que ya se les pagó la liquidación: su neto queda en cero. null: falta el SQL.
  const pagadasQ = useApi(() => api.liquidacionesPagadas(), []);
  const [pagadasLocal, setPagadasLocal] = useState<Set<number> | null>(null);
  const pagadas = pagadasLocal ?? pagadasQ.data ?? null;
  async function marcarPagada(socioId: number, pagada: boolean) {
    const antes = pagadas;
    const nuevo = new Set(antes ?? []);
    if (pagada) nuevo.add(socioId);
    else nuevo.delete(socioId);
    setPagadasLocal(nuevo);
    setErrorAceptada(null);
    try {
      await api.marcarLiquidacionPagada(socioId, pagada);
    } catch (e) {
      setPagadasLocal(antes);
      setErrorAceptada(e instanceof Error ? e.message : String(e));
    }
  }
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
  // Neto pendiente de pago: a los que ya se les pagó les queda en cero.
  const pendiente = (f: (typeof filas)[number]) => (pagadas?.has(f.id) ? 0 : f.neto_a_recibir);
  const neto = s(pendiente);
  const yaPagado = s((f) => (pagadas?.has(f.id) ? f.neto_a_recibir : 0));
  const nPagadas = pagadas ? filas.filter((f) => pagadas.has(f.id)).length : 0;
  const enNegativo = filas.filter((f) => f.neto_a_recibir < 0).length;
  const conMultas = filas.some((f) => f.utilidad_multas != null);
  const nAceptadas = aceptadas ? filas.filter((f) => aceptadas.has(f.id)).length : 0;
  // La administración que se descuenta a cada socio es para el contador.
  const conAdmin = filas.filter((f) => Number(f.deducc_administracion ?? 0) > 0);
  const administracion = s((f) => Number(f.deducc_administracion ?? 0));
  const cuotas = new Set(conAdmin.map((f) => Number(f.deducc_administracion)));
  const aFavor = s((f) => Math.max(0, pendiente(f)));
  // También son del contador: las multas pagadas y las utilidades que no les tocan a algunos socios.
  const multasContador = Math.max(0, ...(data ?? []).map((f) => Number(f.multas_pagadas_total ?? 0)));
  const sinDerecho = (data ?? []).reduce((t, f) => t + Number(f.para_la_casa ?? 0), 0);
  // La administración se divide: 20 % digitador, 80 % contador.
  const adm = repartirAdministracion(administracion);
  // El contador dona las multas y las utilidades sin derecho: quedan en la natillera.
  const contador = adm.contador + (DONA ? 0 : multasContador + sinDerecho);
  // Columna "Si los que deben pagan": se calcula con todos los socios (también retirados).
  const simulacion = useMemo(() => (data ? simularPagoDeudas(data) : null), [data]);

  return (
    <InformeLayout
      titulo="Liquidación"
      descripcion="Si el ciclo se cerrara hoy: cada socio recibe su ahorro, la utilidad de actividades (vendido menos premios, por cada boleta que vendió) y su parte de las utilidades (rifa polla e intereses de préstamos que pagaron todos, según su ahorro; las multas pagadas son para el contador), menos lo que debe (saldo de préstamo, multas, intereses pendientes, administración y su parte de los gastos del banco). En el recibo de cada socio se le pueden quitar los rubros a los que no tiene derecho (quedan para el contador). La administración se divide: 20 % digitador y 80 % contador."
      Icon={Wallet}
      horizontal
      cargando={loading}
      error={error}
      listo={!!data}
      onActualizar={reload}
      resumen={[
        aceptadas
          ? {
              label: "Socios a liquidar",
              valor: String(filas.length),
              detalle: `${nAceptadas} ya aceptaron su liquidación`,
              tono: nAceptadas === filas.length && filas.length > 0 ? "bueno" : undefined,
            }
          : { label: "Socios a liquidar", valor: String(filas.length) },
        { label: "Aportes", valor: formatCOPCompacto(aportes) },
        { label: "Deducciones", valor: formatCOPCompacto(-deducciones) },
        {
          label: "Neto a pagar",
          valor: formatCOPCompacto(neto),
          detalle:
            (nPagadas > 0 ? `${nPagadas} ya pagados (${formatCOPCompacto(yaPagado)}) · ` : "") +
            (enNegativo > 0 ? `${enNegativo} socios quedan debiendo` : "Ningún socio queda debiendo"),
          tono: enNegativo > 0 ? "alerta" : "bueno",
        },
        ...(contador > 0
          ? [{ label: "Contador", valor: formatCOPCompacto(contador), detalle: DONA ? "80 % de la administración" : "80 % administración, multas y utilidades sin derecho" }]
          : []),
        ...(adm.digitador > 0 ? [{ label: "Digitador", valor: formatCOPCompacto(adm.digitador), detalle: "20 % de la administración" }] : []),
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
            { titulo: "Ya pagado", tipo: "moneda" },
            { titulo: "Si los que deben pagan", tipo: "moneda" },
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
            pendiente(f),
            pagadas?.has(f.id) ? f.neto_a_recibir : 0,
            pagadas?.has(f.id) ? 0 : (simulacion?.porSocio.get(f.id)?.neto ?? f.neto_a_recibir),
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
            yaPagado,
            s((f) => (pagadas?.has(f.id) ? 0 : (simulacion?.porSocio.get(f.id)?.neto ?? f.neto_a_recibir))),
          ],
        },
        ...(contador > 0
          ? [
              {
                nombre: "Contador y digitador",
                columnas: [
                  { titulo: "Concepto", tipo: "texto" as const, ancho: 40 },
                  { titulo: "Socios", tipo: "numero" as const },
                  { titulo: "Valor", tipo: "moneda" as const },
                ],
                filas: [
                  ["A los socios con saldo a favor", filas.filter((f) => f.neto_a_recibir > 0).length, aFavor],
                  ["Contador: 80 % de la administración", conAdmin.length, adm.contador],
                  [DONA ? "Multas pagadas (donadas por el contador: quedan en la natillera)" : "Contador: multas pagadas", "", DONA ? 0 : multasContador],
                  [DONA ? "Utilidades sin derecho (donadas por el contador: quedan en la natillera)" : "Contador: utilidades que no les tocan a algunos socios", "", DONA ? 0 : sinDerecho],
                  ["Digitador: 20 % de la administración", conAdmin.length, adm.digitador],
                ],
                totales: ["TOTAL A PAGAR", "", aFavor + contador + adm.digitador],
              },
            ]
          : []),
      ]}
    >
      <div className="space-y-3">
        {data && <TarjetasUtilidad titulo="Utilidades del año" items={tarjetasUtilidadAnio(data, filas)} />}
        <RetiradosOcultos
          n={conAlgo.filter((f) => retirados.has(f.id)).length}
          ver={verRetirados}
          onCambio={setVerRetirados}
          porCobrar={ocultos.reduce((t, f) => t + f.deducc_prestamo, 0)}
          porDevolver={ocultos.reduce((t, f) => t + Math.max(0, f.neto_a_recibir), 0)}
        />
        {aceptadas && (
          <label className="flex w-fit items-center gap-2 text-xs text-[var(--color-muted)]" data-print="hide">
            <input type="checkbox" checked={ocultarAceptadas} onChange={(e) => setOcultarAceptadas(e.target.checked)} />
            Ocultar los que ya aceptaron ({nAceptadas} de {filas.length})
          </label>
        )}
        {errorAceptada && <p className="text-xs text-[var(--color-destructive)]">{errorAceptada}</p>}
        <ContadorAdministracion
          administracion={administracion}
          socios={conAdmin.length}
          cuota={cuotas.size === 1 ? [...cuotas][0] : null}
          multas={multasContador}
          sinDerecho={sinDerecho}
          aSocios={aFavor}
        />
        {data && (
          <LiquidacionCard
            filas={ocultarAceptadas && aceptadas ? visibles.filter((f) => !aceptadas.has(f.id)) : visibles}
            aceptadas={aceptadas}
            onAceptada={aceptadas ? (id, a) => void marcarAceptada(id, a) : undefined}
            simulacion={simulacion?.porSocio}
            pagadas={pagadas}
            onPagada={pagadas ? (id, p) => void marcarPagada(id, p) : undefined}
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
