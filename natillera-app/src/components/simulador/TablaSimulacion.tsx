import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCOP } from "@/lib/natillera/format";
import type { SimuladorResultado, SimuladorSocio } from "@/lib/dashboard/api";

const num = "text-right tabular-nums text-xs";
const resta = (v: number) => (v > 0 ? "-" + formatCOP(v) : "—");
const tonoNeto = (v: number) => (v < 0 ? "text-[var(--color-destructive)]" : "text-[var(--color-success)]");
const moraDe = (s: Pick<SimuladorSocio, "deducc_mora_ahorro" | "deducc_mora_intereses">) =>
  s.deducc_mora_ahorro + s.deducc_mora_intereses;

/** Resultado por socio: aportes, utilidad (por ahorro / por préstamo), deducciones y neto. */
export function TablaSimulacion({ data }: { data: SimuladorResultado }) {
  const proy = !!data.parametros.proyeccion;
  const t = data.totales;
  const verPrestamo = data.socios.some((s) => s.utilidad_por_prestamo > 0);
  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{proy ? "Proyección al cierre por socio" : "Liquidación por socio"}</CardTitle>
        <CardDescription>
          Ordenados por neto a recibir. Rojo = quedaría con deuda pendiente al cierre.
          {proy && " Aportes incluye las cuotas e intereses que faltan por vencer."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Socio</TableHead>
              <TableHead className="text-right">Aportes</TableHead>
              <TableHead className="text-right">Utilidad</TableHead>
              {verPrestamo && <TableHead className="text-right">· por préstamo</TableHead>}
              <TableHead className="text-right">Préstamo</TableHead>
              <TableHead className="text-right">Multas</TableHead>
              <TableHead className="text-right">Mora</TableHead>
              <TableHead className="text-right">Rifas</TableHead>
              {proy && <TableHead className="text-right">Neto hoy</TableHead>}
              <TableHead className="text-right">{proy ? "Neto al cierre" : "Neto"}</TableHead>
              {proy && <TableHead className="text-right">Diferencia</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.socios.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="text-xs font-medium">{s.nombre}</TableCell>
                <TableCell className={num}>{formatCOP(s.total_aportes)}</TableCell>
                <TableCell className={`${num} text-[var(--color-success)]`}>+{formatCOP(s.participacion_utilidad)}</TableCell>
                {verPrestamo && <TableCell className={`${num} text-[var(--color-muted)]`}>{formatCOP(s.utilidad_por_prestamo)}</TableCell>}
                <TableCell className={`${num} text-[var(--color-warning)]`}>{resta(s.deducc_prestamo_aplicada)}</TableCell>
                <TableCell className={`${num} text-[var(--color-warning)]`}>{resta(s.deducc_multas)}</TableCell>
                <TableCell className={`${num} text-[var(--color-warning)]`}>{resta(moraDe(s))}</TableCell>
                <TableCell className={`${num} text-[var(--color-warning)]`} title={s.boletas_pendientes ? `${s.boletas_pendientes} boletas` : undefined}>
                  {resta(s.deducc_rifas)}
                </TableCell>
                {proy && <TableCell className={`${num} ${tonoNeto(s.neto_real ?? 0)}`}>{formatCOP(s.neto_real ?? 0)}</TableCell>}
                <TableCell className={`text-right font-semibold tabular-nums ${tonoNeto(s.neto_a_recibir)}`}>{formatCOP(s.neto_a_recibir)}</TableCell>
                {proy && <TableCell className={num}>{formatCOP(s.diferencia ?? 0)}</TableCell>}
              </TableRow>
            ))}
            <TableRow data-total className="bg-[var(--color-background)] hover:bg-[var(--color-background)]">
              <TableCell className="font-semibold">Total</TableCell>
              <TableCell className={`${num} font-semibold`}>{formatCOP(t.total_aportes)}</TableCell>
              <TableCell className={`${num} font-semibold text-[var(--color-success)]`}>+{formatCOP(t.utilidad_repartida)}</TableCell>
              {verPrestamo && (
                <TableCell className={`${num} font-semibold text-[var(--color-muted)]`}>
                  {formatCOP(data.socios.reduce((a, s) => a + s.utilidad_por_prestamo, 0))}
                </TableCell>
              )}
              <TableCell className={`${num} font-semibold text-[var(--color-warning)]`}>{resta(t.total_prestamos)}</TableCell>
              <TableCell className={`${num} font-semibold text-[var(--color-warning)]`}>{resta(t.total_multas)}</TableCell>
              <TableCell className={`${num} font-semibold text-[var(--color-warning)]`}>
                {resta(t.total_mora_ahorro_cobrada + t.total_mora_intereses_cobrada)}
              </TableCell>
              <TableCell className={`${num} font-semibold text-[var(--color-warning)]`}>{resta(t.total_rifas_descontadas)}</TableCell>
              {proy && <TableCell className={`${num} font-semibold`}>{formatCOP(t.total_neto_real ?? 0)}</TableCell>}
              <TableCell className={`text-right font-semibold tabular-nums ${tonoNeto(t.total_neto)}`}>{formatCOP(t.total_neto)}</TableCell>
              {proy && <TableCell className={`${num} font-semibold`}>{formatCOP(t.total_neto - (t.total_neto_real ?? 0))}</TableCell>}
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
