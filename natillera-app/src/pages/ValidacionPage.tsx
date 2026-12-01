import { useMemo, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { api, CONCEPTOS_VALIDACION, type ConceptoValidacion } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatCOPCompacto } from "@/lib/natillera/format";

const COLUMNAS: Record<ConceptoValidacion, string> = {
  AHORRO: "Ahorro",
  RIFA_CHANCE: "Rifa",
  INTERESES_PRESTAMO: "Intereses",
  PRESTAMO: "Préstamos",
  ACTIVIDADES: "Actividades",
  ABONO_PRESTAMO: "Abono préstamo",
};

const mesLargo = (n: string) => n.charAt(0) + n.slice(1).toLowerCase();

/**
 * Validación mes a mes: por columna ahorro, rifa, intereses, préstamos,
 * actividades y abonos; por fila los meses del ciclo. Lo que no tiene valor
 * queda en blanco, para cotejar contra el cuaderno o el Excel.
 */
export function ValidacionPage() {
  const socios = useApi(() => api.socios(), []);
  const [socioId, setSocioId] = useState<string>("");
  const datos = useApi(() => api.validacionMensual(socioId ? Number(socioId) : null), [socioId]);

  const lista = useMemo(
    () =>
      (socios.data ?? [])
        .filter((s) => s.tipo === "persona" || s.tipo === "referido")
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [socios.data],
  );
  const socio = lista.find((s) => String(s.id) === socioId);
  const meses = datos.data?.meses ?? [];
  const totales = Object.fromEntries(
    CONCEPTOS_VALIDACION.map((c) => [c, meses.reduce((t, m) => t + (m.valores[c] ?? 0), 0)]),
  ) as Record<ConceptoValidacion, number>;
  const conMovimiento = meses.filter((m) => CONCEPTOS_VALIDACION.some((c) => m.valores[c])).length;
  const celda = (v: number | undefined) => (v ? formatCOP(v) : "");

  return (
    <InformeLayout
      titulo="Validación por mes"
      descripcion="Lo registrado en cada mes del ciclo por concepto, para cotejar contra el cuaderno o el Excel. Los meses sin valor quedan en blanco."
      Icon={ClipboardCheck}
      horizontal
      cargando={socios.loading || datos.loading}
      error={socios.error ?? datos.error}
      listo={!!datos.data}
      onActualizar={() => {
        socios.reload();
        datos.reload();
      }}
      detalleImpresion={socio ? `Socio: ${socio.nombre}` : "Todos los socios"}
      acciones={
        <select
          aria-label="Socio"
          value={socioId}
          onChange={(e) => setSocioId(e.target.value)}
          className="h-9 min-w-[14rem] rounded-[var(--radius-default)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
        >
          <option value="">Todos los socios</option>
          {lista.map((s) => (
            <option key={s.id} value={s.id}>
              #{s.id} · {s.nombre}
              {s.tipo === "referido" ? " (referido)" : ""}
            </option>
          ))}
        </select>
      }
      resumen={[
        { label: "Ahorro", valor: formatCOPCompacto(totales.AHORRO) },
        { label: "Préstamos entregados", valor: formatCOPCompacto(totales.PRESTAMO) },
        { label: "Abonos a préstamo", valor: formatCOPCompacto(totales.ABONO_PRESTAMO) },
        { label: "Meses con movimiento", valor: String(conMovimiento), detalle: `de ${meses.length}` },
      ]}
      excel={() => [
        {
          nombre: socio ? socio.nombre.slice(0, 28) : "Todos los socios",
          columnas: [
            { titulo: "Mes", tipo: "texto", ancho: 14 },
            ...CONCEPTOS_VALIDACION.map((c) => ({ titulo: COLUMNAS[c], tipo: "moneda" as const, ancho: 14 })),
          ],
          filas: meses.map((m) => [mesLargo(m.nombre), ...CONCEPTOS_VALIDACION.map((c) => m.valores[c] || null)]),
          totales: ["TOTAL", ...CONCEPTOS_VALIDACION.map((c) => totales[c] || null)],
        },
      ]}
    >
      <Card className="rounded-[var(--radius-card)] border-[var(--color-border)] shadow-[var(--shadow-card)]">
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="sticky left-0 bg-[var(--color-surface)]">Mes</TableHead>
                {CONCEPTOS_VALIDACION.map((c) => (
                  <TableHead key={c} className="text-right">
                    {COLUMNAS[c]}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {meses.map((m) => (
                <TableRow key={m.nombre}>
                  <TableCell className="sticky left-0 bg-[var(--color-surface)] font-medium">{mesLargo(m.nombre)}</TableCell>
                  {CONCEPTOS_VALIDACION.map((c) => (
                    <TableCell key={c} className="text-right tabular-nums">
                      {celda(m.valores[c])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              {meses.length > 0 && (
                <TableRow data-total className="bg-[var(--color-background)] font-semibold hover:bg-[var(--color-background)]">
                  <TableCell className="sticky left-0 bg-[var(--color-background)]">Total</TableCell>
                  {CONCEPTOS_VALIDACION.map((c) => (
                    <TableCell key={c} className="text-right tabular-nums">
                      {celda(totales[c])}
                    </TableCell>
                  ))}
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </InformeLayout>
  );
}
