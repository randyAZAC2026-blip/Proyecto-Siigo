import { Fragment, useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import type {
  Ciclo2027,
  EstadoSocio2027,
  Reglas2027,
} from "@/modulos2027/api2027";
import type { Movimiento2027 } from "@/modulos2027/banco2027";
import { AplicarMovimiento2027 } from "@/modulos2027/AplicarMovimiento2027";
import { CargarExtracto2027 } from "@/modulos2027/CargarExtracto2027";
import {
  sugerirSocios,
  type CuentaOrigen,
} from "@/modulos2027/sugerencias2027";

type Filtro = "pendientes" | "aplicados" | "egresos" | "todos";
const FILTROS: { clave: Filtro; nombre: string }[] = [
  { clave: "pendientes", nombre: "Por aplicar" },
  { clave: "aplicados", nombre: "Aplicados" },
  { clave: "egresos", nombre: "Egresos" },
  { clave: "todos", nombre: "Todos" },
];

const pendiente = (m: Movimiento2027) => m.monto > 0 && m.aplicado < m.monto;

/** Banco 2027: extracto cargado y, al hacer clic en un monto, el socio sugerido. */
export function Banco2027({
  ciclo,
  reglas,
  socios,
  movimientos,
  cuentas,
  nombres,
  onCambio,
}: {
  ciclo: Ciclo2027;
  reglas: Reglas2027;
  socios: EstadoSocio2027[];
  movimientos: Movimiento2027[];
  cuentas: CuentaOrigen[];
  nombres: Map<number, string>;
  onCambio: () => void;
}) {
  const [filtro, setFiltro] = useState<Filtro>("pendientes");
  const [abierto, setAbierto] = useState<number | null>(null);

  const visibles = movimientos.filter((m) =>
    filtro === "pendientes"
      ? pendiente(m)
      : filtro === "aplicados"
        ? m.monto > 0 && m.aplicado > 0
        : filtro === "egresos"
          ? m.monto < 0
          : true,
  );
  const porAplicar = movimientos.filter(pendiente);
  const seleccionado = movimientos.find(
    (m) => m.id === abierto && pendiente(m),
  );
  const nombre = (id: number) =>
    socios.find((s) => s.socio_id === id)?.nombre ??
    nombres.get(id) ??
    `Socio ${id}`;
  const sugerir = (m: Movimiento2027) =>
    sugerirSocios(
      m.dependencia,
      m.monto - m.aplicado,
      cuentas,
      socios,
      nombres,
      reglas.rifa_mensual,
    );

  return (
    <div className="space-y-4">
      <CargarExtracto2027
        cicloId={ciclo.id}
        inicioCiclo={ciclo.fecha_inicio}
        onListo={onCambio}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <span className="font-semibold">{porAplicar.length}</span> ingresos
          por aplicar ·{" "}
          {formatCOP(porAplicar.reduce((s, m) => s + m.monto - m.aplicado, 0))}
        </p>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filtro">
          {FILTROS.map((f) => (
            <button
              key={f.clave}
              onClick={() => setFiltro(f.clave)}
              aria-pressed={filtro === f.clave}
              className={`min-h-11 rounded-full border px-3 text-xs sm:min-h-0 sm:py-1 ${
                filtro === f.clave
                  ? "border-[var(--color-primary)] bg-[var(--color-primary)]/10 font-semibold"
                  : "border-[var(--color-border)] text-[var(--color-muted)]"
              }`}
            >
              {f.nombre}
            </button>
          ))}
        </div>
      </div>

      {visibles.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">
          {movimientos.length === 0
            ? "Todavía no hay extractos de 2027."
            : "No hay movimientos en este filtro."}
        </p>
      ) : (
        <div className="@container overflow-x-auto rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-card)]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead className="text-right">Monto</TableHead>
                <TableHead>Descripción</TableHead>
                <TableHead>Cuenta de origen</TableHead>
                <TableHead>Aplicado a</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibles.map((m) => {
                return (
                  <Fragment key={m.id}>
                    <TableRow
                      className={
                        abierto === m.id
                          ? "bg-[var(--color-primary)]/5"
                          : undefined
                      }
                    >
                      <TableCell className="whitespace-nowrap text-xs sm:text-sm">
                        {formatFechaCorta(m.fecha)}
                      </TableCell>
                      <TableCell className="text-right">
                        {pendiente(m) ? (
                          <button
                            onClick={() => setAbierto(m.id)}
                            className="inline-flex min-h-11 items-center whitespace-nowrap rounded-[var(--radius-default)] px-2 font-semibold tabular-nums text-[var(--color-primary)] underline decoration-dotted underline-offset-4 hover:bg-[var(--color-primary)]/10 sm:min-h-0 sm:py-0.5"
                            title="Ver a quién corresponde"
                          >
                            {formatCOP(m.monto)}
                          </button>
                        ) : (
                          <span
                            className={`font-semibold tabular-nums ${m.monto < 0 ? "text-[var(--color-destructive)]" : ""}`}
                          >
                            {formatCOP(m.monto)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell
                        className="max-w-[200px] truncate text-xs sm:max-w-[320px]"
                        title={m.descripcion ?? ""}
                      >
                        {m.descripcion ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {m.dependencia ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs">
                        {m.pagos.length > 0
                          ? m.pagos
                              .map(
                                (p) =>
                                  `${nombre(p.socio_id)} (${p.concepto} ${formatCOP(p.valor)})`,
                              )
                              .join(" · ")
                          : "—"}
                        {m.aplicado > 0 && pendiente(m) && (
                          <span className="text-[var(--color-warning)]">
                            {" "}
                            · queda {formatCOP(m.monto - m.aplicado)}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                    {seleccionado?.id === m.id && (
                      <TableRow className="hover:bg-transparent">
                        <TableCell
                          colSpan={5}
                          className="whitespace-normal p-2"
                        >
                          {/* La tabla se desplaza de lado: el panel queda fijo al ancho visible del contenedor. */}
                          <div className="sticky left-0 max-w-[calc(100cqw-1rem)]">
                            <AplicarMovimiento2027
                              key={`${m.id}-${m.aplicado}`}
                              movimiento={m}
                              sugerencias={sugerir(m)}
                              socios={socios}
                              reglas={reglas}
                              onCerrar={() => setAbierto(null)}
                              onListo={() => {
                                setAbierto(null);
                                onCambio();
                              }}
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
