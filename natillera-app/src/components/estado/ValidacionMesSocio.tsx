import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  api,
  CONCEPTOS_VALIDACION,
  type ConceptoValidacion,
  type MarcaValidacion,
  type ValidacionMensual,
} from "@/lib/dashboard/api";
import { formatCOP } from "@/lib/natillera/format";
import { COLUMNAS_VALIDACION, mesLargo } from "@/lib/natillera/validacion";

const clave = (periodoId: number, concepto: string) => `${periodoId}|${concepto}`;

/**
 * Validación mes a mes de un socio: por fila los meses del ciclo, por columna
 * ahorro, rifa, préstamos, intereses, abonos y actividades. Las celdas sin
 * valor quedan en blanco; al oprimir una se marca en rojo (falta ese pago) y
 * al oprimirla otra vez se quita la marca. Las marcas se guardan en Supabase.
 */
export function ValidacionMesSocio({
  socioId,
  datos,
  editable,
}: {
  socioId: number;
  datos: ValidacionMensual;
  /** Solo la administración marca celdas. */
  editable: boolean;
}) {
  const [marcas, setMarcas] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    setMarcas(new Set());
    setError(null);
    if (!editable) return;
    api
      .marcasValidacion(socioId)
      .then((ms) => vigente && setMarcas(new Set(ms.map((m) => clave(m.periodo_id, m.concepto)))))
      .catch((e: unknown) => vigente && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      vigente = false;
    };
  }, [socioId, editable]);

  async function alternar(m: MarcaValidacion) {
    const k = clave(m.periodo_id, m.concepto);
    const marcar = !marcas.has(k);
    const cambiar = (agregar: boolean) =>
      setMarcas((prev) => {
        const next = new Set(prev);
        if (agregar) next.add(k);
        else next.delete(k);
        return next;
      });
    cambiar(marcar);
    setError(null);
    try {
      await api.marcarValidacion(socioId, m, marcar);
    } catch (e) {
      cambiar(!marcar);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const meses = datos.meses;
  const total = (c: ConceptoValidacion) => meses.reduce((t, m) => t + (m.valores[c] ?? 0), 0);
  // Solo cuentan las marcas de celdas que siguen en blanco.
  const enRojo = meses.reduce(
    (n, m) => n + CONCEPTOS_VALIDACION.filter((c) => !m.valores[c] && marcas.has(clave(m.periodo_id, c))).length,
    0,
  );

  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Validación por mes</CardTitle>
        <CardDescription>
          Lo registrado en cada mes del ciclo. Los meses sin valor quedan en blanco
          {editable ? "; oprime una celda en blanco para marcarla en rojo (falta ese pago) y otra vez para quitarla." : "."}
          {enRojo > 0 && ` · ${enRojo} en rojo`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error && (
          <p className="mb-2 flex items-center gap-2 text-xs text-[var(--color-destructive)]" data-print="hide">
            <AlertCircle className="size-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sticky left-0 bg-[var(--color-surface)]">Mes</TableHead>
              {CONCEPTOS_VALIDACION.map((c) => (
                <TableHead key={c} className="text-right">
                  {COLUMNAS_VALIDACION[c]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {meses.map((m) => (
              <TableRow key={m.periodo_id}>
                <TableCell className="sticky left-0 bg-[var(--color-surface)] font-medium">{mesLargo(m.nombre)}</TableCell>
                {CONCEPTOS_VALIDACION.map((c) => {
                  const v = m.valores[c];
                  if (v) {
                    return (
                      <TableCell key={c} className="text-right tabular-nums">
                        {formatCOP(v)}
                      </TableCell>
                    );
                  }
                  const rojo = marcas.has(clave(m.periodo_id, c));
                  return (
                    <TableCell
                      key={c}
                      data-marca={rojo ? "rojo" : undefined}
                      className={`p-0 ${rojo ? "bg-[var(--color-destructive)]/80 print:bg-[var(--color-destructive)]" : ""}`}
                    >
                      {editable ? (
                        <button
                          type="button"
                          onClick={() => alternar({ periodo_id: m.periodo_id, concepto: c })}
                          aria-pressed={rojo}
                          aria-label={`${COLUMNAS_VALIDACION[c]} de ${mesLargo(m.nombre)}: ${rojo ? "quitar marca roja" : "marcar en rojo"}`}
                          title={rojo ? "Quitar la marca roja" : "Marcar en rojo: falta este pago"}
                          className={`block h-9 w-full ${rojo ? "" : "hover:bg-[var(--color-destructive)]/10"}`}
                        />
                      ) : (
                        <span className="block h-9" />
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
            <TableRow data-total className="bg-[var(--color-background)] font-semibold hover:bg-[var(--color-background)]">
              <TableCell className="sticky left-0 bg-[var(--color-background)]">Total</TableCell>
              {CONCEPTOS_VALIDACION.map((c) => (
                <TableCell key={c} className="text-right tabular-nums">
                  {total(c) ? formatCOP(total(c)) : ""}
                </TableCell>
              ))}
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
