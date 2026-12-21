import { Fragment, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { DetallePendiente } from "@/components/pendientes/DetallePendiente";
import { formatCOP, formatCOPCompacto, formatFechaCorta } from "@/lib/natillera/format";
import { useApi } from "@/lib/dashboard/useApi";
import { api, type PendientesReporte } from "@/lib/dashboard/api";
import type { HojaExcel } from "@/lib/informes/excel";

const HOY = new Date().toISOString().slice(0, 10);
const num = "text-right tabular-nums text-xs";
const pesos = (v: number) => (v > 0 ? formatCOP(v) : "—");

/** Moras y rifas atrasadas por socio, con el detalle de cada pendiente. */
export function PendientesPage() {
  const [fecha, setFecha] = useState(HOY);
  const [abierto, setAbierto] = useState<number | null>(null);
  const { data, loading, error, reload } = useApi(() => api.pendientes(fecha), [fecha]);
  const t = data?.totales;

  return (
    <InformeLayout
      titulo="Moras y rifas atrasadas"
      descripcion="Lo que cada socio debe a la fecha: cuotas de ahorro, intereses de préstamo y boletas de rifa sin pagar (la mora de $1.000 por día rige desde 2027). Clic en un socio para ver el detalle."
      Icon={AlertTriangle}
      corte={formatFechaCorta(fecha)}
      horizontal
      cargando={loading}
      error={error}
      listo={!!data}
      onActualizar={reload}
      acciones={<Input type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} className="h-8 w-40" />}
      excel={() => hojas(data)}
      resumen={
        t
          ? [
              { label: "Socios con pendientes", valor: String(t.socios), tono: t.socios > 0 ? "alerta" : "bueno" },
              { label: "Ahorros atrasados", valor: formatCOPCompacto(t.valor_ahorros) },
              { label: "Intereses atrasados", valor: formatCOPCompacto(t.valor_intereses) },
              { label: "Mora", valor: formatCOPCompacto(t.mora_ahorros + t.mora_intereses) },
              { label: "Rifas sin pagar", valor: formatCOPCompacto(t.valor_rifas) },
              { label: "Total pendiente", valor: formatCOPCompacto(t.total) },
            ]
          : undefined
      }
    >
      {data && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Socio</TableHead>
              <TableHead className="text-right">Cuotas ahorro</TableHead>
              <TableHead className="text-right">Valor ahorro</TableHead>
              <TableHead className="text-right">Cuotas interés</TableHead>
              <TableHead className="text-right">Valor intereses</TableHead>
              <TableHead className="text-right">Mora</TableHead>
              <TableHead className="text-right">Boletas</TableHead>
              <TableHead className="text-right">Rifas</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.socios.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="py-6 text-center text-sm text-[var(--color-muted)]">
                  Nadie tiene pendientes a esta fecha.
                </TableCell>
              </TableRow>
            )}
            {data.socios.map((p) => {
              const ver = abierto === p.socio_id;
              const Flecha = ver ? ChevronDown : ChevronRight;
              return (
                <Fragment key={p.socio_id}>
                  <TableRow className="cursor-pointer" onClick={() => setAbierto(ver ? null : p.socio_id)}>
                    <TableCell className="text-xs font-medium">
                      <span className="inline-flex items-center gap-1">
                        <Flecha className="size-3.5 text-[var(--color-muted)]" aria-hidden />
                        {p.socio}
                      </span>
                    </TableCell>
                    <TableCell className={num}>{p.ahorros_atrasados || "—"}</TableCell>
                    <TableCell className={num}>{pesos(p.valor_ahorros)}</TableCell>
                    <TableCell className={num}>{p.intereses_atrasados || "—"}</TableCell>
                    <TableCell className={num}>{pesos(p.valor_intereses)}</TableCell>
                    <TableCell className={`${num} text-[var(--color-warning)]`}>{pesos(p.mora_ahorros + p.mora_intereses)}</TableCell>
                    <TableCell className={num}>{p.boletas_atrasadas || "—"}</TableCell>
                    <TableCell className={num}>{pesos(p.valor_rifas)}</TableCell>
                    <TableCell className={`${num} font-semibold text-[var(--color-destructive)]`}>{formatCOP(p.total)}</TableCell>
                  </TableRow>
                  {ver && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={9} className="p-0">
                        <DetallePendiente p={p} fechaCorte={data.fecha_corte} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
            {t && data.socios.length > 0 && (
              <TableRow data-total className="bg-[var(--color-background)] hover:bg-[var(--color-background)]">
                <TableCell className="font-semibold">Total</TableCell>
                <TableCell />
                <TableCell className={`${num} font-semibold`}>{formatCOP(t.valor_ahorros)}</TableCell>
                <TableCell />
                <TableCell className={`${num} font-semibold`}>{formatCOP(t.valor_intereses)}</TableCell>
                <TableCell className={`${num} font-semibold`}>{formatCOP(t.mora_ahorros + t.mora_intereses)}</TableCell>
                <TableCell />
                <TableCell className={`${num} font-semibold`}>{formatCOP(t.valor_rifas)}</TableCell>
                <TableCell className={`${num} font-semibold`}>{formatCOP(t.total)}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </InformeLayout>
  );
}

function hojas(data: PendientesReporte | null): HojaExcel[] {
  const socios = data?.socios ?? [];
  const t = data?.totales;
  return [
    {
      nombre: "Pendientes por socio",
      columnas: [
        { titulo: "Socio", tipo: "texto", ancho: 30 },
        { titulo: "Cuotas ahorro", tipo: "numero" },
        { titulo: "Valor ahorro", tipo: "moneda" },
        { titulo: "Mora ahorro", tipo: "moneda" },
        { titulo: "Cuotas interés", tipo: "numero" },
        { titulo: "Valor intereses", tipo: "moneda" },
        { titulo: "Mora intereses", tipo: "moneda" },
        { titulo: "Boletas", tipo: "numero" },
        { titulo: "Rifas", tipo: "moneda" },
        { titulo: "Total", tipo: "moneda" },
      ],
      filas: socios.map((p) => [
        p.socio,
        p.ahorros_atrasados,
        p.valor_ahorros,
        p.mora_ahorros,
        p.intereses_atrasados,
        p.valor_intereses,
        p.mora_intereses,
        p.boletas_atrasadas,
        p.valor_rifas,
        p.total,
      ]),
      totales: t
        ? ["TOTAL", null, t.valor_ahorros, t.mora_ahorros, null, t.valor_intereses, t.mora_intereses, null, t.valor_rifas, t.total]
        : undefined,
    },
    {
      nombre: "Detalle",
      columnas: [
        { titulo: "Socio", tipo: "texto", ancho: 30 },
        { titulo: "Tipo", tipo: "texto", ancho: 12 },
        { titulo: "Concepto", tipo: "texto", ancho: 36 },
        { titulo: "Vencía", tipo: "fecha" },
        { titulo: "Días de atraso", tipo: "numero" },
        { titulo: "Valor", tipo: "moneda" },
        { titulo: "Mora", tipo: "moneda" },
      ],
      filas: socios.flatMap((p) => [
        ...p.detalle.ahorros.map((a) => [p.socio, "Ahorro", a.periodo, a.fecha_corte, a.dias_atraso, a.valor, a.mora]),
        ...p.detalle.intereses.map((i) => [p.socio, "Intereses", `Préstamo #${i.prestamo_id}`, i.vencimiento, i.dias_atraso, i.valor, i.mora]),
        ...p.detalle.rifas.map((r) => [p.socio, "Rifa", `${r.actividad} · boleta ${r.numero}`, r.fecha_evento, r.dias_atraso, r.valor, 0]),
      ]),
    },
  ];
}
