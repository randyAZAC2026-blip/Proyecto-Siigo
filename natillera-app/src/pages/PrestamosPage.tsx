import { useMemo, useState } from "react";
import {
  AlertCircle,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Search,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCOP } from "@/lib/natillera/format";
import {
  api,
  type Deudor,
  type MatrizPrestamos,
  type Socio,
} from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { USA_SUPABASE } from "@/lib/dashboard/api";
import { DetalladoPrestamosButton } from "@/components/dashboard/DetalladoPrestamosButton";
import {
  DetallePrestamosSocio,
  type FilaSocio,
  type PrestamoDetalle,
} from "@/components/prestamos/DetallePrestamosSocio";
import {
  CorregirMontoPrestamoModal,
  type PrestamoACorregir,
} from "@/components/prestamos/CorregirMontoPrestamoModal";
import {
  PrestamosOcultosAviso,
  type SocioOculto,
} from "@/components/prestamos/PrestamosOcultosAviso";
import {
  BotonQuitarSocio,
  RetiradosOcultos,
} from "@/components/dashboard/RetiradosOcultos";
import { AvisoErrorSocio } from "@/components/socio/AvisoErrorSocio";
import { QuitarSocioModal } from "@/components/dashboard/QuitarSocioModal";

type Orden = "saldo_desc" | "nombre";

// modoSocio: "Mis préstamos" del socio que entró. RLS ya le devuelve solo sus filas;
// aquí se ocultan los controles pensados para revisar a todo el grupo.
export function PrestamosPage({
  onVolver,
  modoSocio = false,
}: {
  onVolver?: () => void;
  modoSocio?: boolean;
}) {
  // El admin también trae los préstamos escondidos (para poder verlos y volver a mostrarlos).
  const deudoresQ = useApi(() => api.deudores(!modoSocio), [modoSocio]);
  const matrizQ = useApi(() => api.matrizPrestamos(!modoSocio), [modoSocio]);
  const [verOcultos, setVerOcultos] = useState(false);
  const [aCorregir, setACorregir] = useState<PrestamoACorregir | null>(null);
  const [ocultando, setOcultando] = useState(false);
  const [errorOcultar, setErrorOcultar] = useState<string | null>(null);

  const [busqueda, setBusqueda] = useState("");
  const [orden, setOrden] = useState<Orden>("saldo_desc");
  const [abiertos, setAbiertos] = useState<Set<number>>(new Set());
  // Retirados: ocultos salvo que se pidan; se puede quitar a un socio desde su nombre.
  const sociosQ = useApi(
    () => (modoSocio ? Promise.resolve([] as Socio[]) : api.socios()),
    [modoSocio],
  );
  const [verRetirados, setVerRetirados] = useState(false);
  const [aQuitar, setAQuitar] = useState<Socio | null>(null);
  const retirados = useMemo(
    () =>
      new Set(
        (sociosQ.data ?? [])
          .filter((x) => x.estado === "inactivo")
          .map((x) => x.id),
      ),
    [sociosQ.data],
  );
  const quitar = modoSocio
    ? undefined
    : (id: number) =>
        setAQuitar(sociosQ.data?.find((x) => x.id === id) ?? null);

  const loading = deudoresQ.loading || matrizQ.loading;
  const error = deudoresQ.error || matrizQ.error || errorOcultar;

  function reload() {
    deudoresQ.reload();
    matrizQ.reload();
  }

  function toggle(id: number) {
    setAbiertos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const todas: FilaSocio[] = useMemo(() => {
    if (!deudoresQ.data) return [];
    const porSocio = new Map<number, FilaSocio>();
    for (const d of deudoresQ.data as Deudor[]) {
      const detalle: PrestamoDetalle = {
        prestamo_id: d.prestamo_id,
        monto_prestado: d.monto_prestado,
        saldo: d.saldo,
        intereses_pagados: d.intereses_pagados,
        fecha_desembolso: d.fecha_desembolso,
        oculto: d.oculto === true,
      };
      const existente = porSocio.get(d.id);
      if (existente) {
        existente.prestamos.push(detalle);
        existente.monto_prestado += detalle.monto_prestado;
        existente.saldo += detalle.saldo;
        existente.intereses_pagados += detalle.intereses_pagados;
        existente.oculto ||= detalle.oculto === true;
      } else {
        porSocio.set(d.id, {
          socio_id: d.id,
          socio: d.nombre,
          prestamos: [detalle],
          monto_prestado: detalle.monto_prestado,
          saldo: detalle.saldo,
          intereses_pagados: detalle.intereses_pagados,
          estado: "activo",
          oculto: detalle.oculto === true,
        });
      }
    }
    for (const f of porSocio.values()) {
      f.estado = f.saldo <= 0 ? "cancelado" : "activo";
    }
    return Array.from(porSocio.values());
  }, [deudoresQ.data]);
  const filas = useMemo(
    () =>
      todas.filter(
        (f) =>
          (verRetirados || !retirados.has(f.socio_id)) &&
          (verOcultos || !f.oculto),
      ),
    [todas, verRetirados, retirados, verOcultos],
  );
  const sociosOcultos: SocioOculto[] = todas
    .filter((f) => f.oculto)
    .map((f) => ({
      socio_id: f.socio_id,
      socio: f.socio,
      prestamos: f.prestamos.length,
      saldo: f.saldo,
    }));

  async function cambiarOculto(
    socioId: number,
    nombre: string,
    oculto: boolean,
  ) {
    if (
      oculto &&
      !confirm(
        `¿Esconder los préstamos de ${nombre}? No se verán ni se contarán en ninguna parte hasta que los vuelvas a mostrar.`,
      )
    )
      return;
    setOcultando(true);
    setErrorOcultar(null);
    try {
      await api.ocultarPrestamosSocio(socioId, oculto);
      reload();
    } catch (e) {
      setErrorOcultar(e instanceof Error ? e.message : String(e));
    } finally {
      setOcultando(false);
    }
  }
  const acciones = modoSocio
    ? {}
    : {
        onCorregir: (fila: FilaSocio, p: PrestamoDetalle) =>
          setACorregir({
            prestamo_id: p.prestamo_id,
            socio: fila.socio,
            monto_prestado: p.monto_prestado,
            abonado: p.monto_prestado - p.saldo,
            fecha_desembolso: p.fecha_desembolso,
          }),
        onOcultar: (fila: FilaSocio) =>
          !ocultando &&
          void cambiarOculto(fila.socio_id, fila.socio, !fila.oculto),
      };
  const filasRetirados = todas.filter((f) => retirados.has(f.socio_id));

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const filtered = q
      ? filas.filter((f) => f.socio.toLowerCase().includes(q))
      : filas;
    const sorted = [...filtered];
    if (orden === "saldo_desc") sorted.sort((a, b) => b.saldo - a.saldo);
    else sorted.sort((a, b) => a.socio.localeCompare(b.socio));
    return sorted;
  }, [filas, busqueda, orden]);

  // Los totales nunca cuentan lo escondido, aunque se esté viendo.
  const tot = useMemo(
    () =>
      filas
        .filter((f) => !f.oculto)
        .reduce(
          (a, f) => ({
            total_prestado: a.total_prestado + f.monto_prestado,
            saldo_capital: a.saldo_capital + f.saldo,
            intereses_cobrados: a.intereses_cobrados + f.intereses_pagados,
            activos: a.activos + (f.estado !== "cancelado" ? 1 : 0),
          }),
          {
            total_prestado: 0,
            saldo_capital: 0,
            intereses_cobrados: 0,
            activos: 0,
          },
        ),
    [filas],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--color-text)]">
            {modoSocio ? "Mis préstamos" : "Préstamos"}
          </h1>
          <p className="text-sm text-[var(--color-muted)] mt-1">
            {modoSocio
              ? "Lo que te han prestado, lo que has abonado y lo que te falta."
              : "Un socio por fila con todos sus préstamos: lo prestado, lo abonado a capital y lo que debe hoy después de abonos. Clic para ver el detalle."}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {USA_SUPABASE && !modoSocio && <DetalladoPrestamosButton />}
          <Button
            variant="outline"
            size="sm"
            onClick={reload}
            disabled={loading}
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
          {onVolver && (
            <Button variant="ghost" size="sm" onClick={onVolver}>
              ← Volver
            </Button>
          )}
        </div>
      </div>

      {error && modoSocio && <AvisoErrorSocio onReintentar={reload} />}
      {error && !modoSocio && (
        <div className="flex items-start gap-2 rounded-md border border-[var(--color-destructive)]/40 bg-[var(--color-destructive)]/5 p-3">
          <AlertCircle className="size-4 text-[var(--color-destructive)] shrink-0 mt-0.5" />
          <p className="text-sm text-[var(--color-destructive)]">{error}</p>
        </div>
      )}

      {/* Sin datos no se pintan totales en $ 0: parecería que no se debe nada. */}
      {deudoresQ.data && (
        <div
          className={`grid gap-3 grid-cols-2 ${modoSocio ? "sm:grid-cols-4" : "sm:grid-cols-5"}`}
        >
          <MiniTile
            label="Total prestado"
            value={formatCOP(tot.total_prestado)}
            color="var(--color-muted)"
          />
          <MiniTile
            label="Abonado a capital"
            value={formatCOP(tot.total_prestado - tot.saldo_capital)}
            color="var(--color-primary)"
          />
          <MiniTile
            label={modoSocio ? "Debo hoy" : "Deben hoy (después de abonos)"}
            value={formatCOP(tot.saldo_capital)}
            color="var(--color-warning)"
          />
          <MiniTile
            label={modoSocio ? "Intereses que he pagado" : "Intereses cobrados"}
            value={formatCOP(tot.intereses_cobrados)}
            color="var(--color-success)"
          />
          {!modoSocio && (
            <MiniTile
              label="Socios con préstamo"
              value={String(tot.activos)}
              color="var(--color-primary)"
            />
          )}
        </div>
      )}

      {loading && !deudoresQ.data && (
        <Skeleton className="h-96 rounded-[var(--radius-card)]" />
      )}

      {deudoresQ.data && (
        <Card className="rounded-[var(--radius-card)] border-[var(--color-border)]">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {modoSocio ? (
                "Detalle"
              ) : (
                <>
                  Socios con préstamo ({filtradas.length}
                  {filtradas.length !== filas.length
                    ? ` de ${filas.length}`
                    : ""}
                  )
                </>
              )}
            </CardTitle>
            <CardDescription>
              {modoSocio
                ? "Tus préstamos, abonos mes a mes y vencimientos de intereses."
                : "Clic en cualquier fila para ver los préstamos individuales y la matriz mensual."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 max-sm:px-3">
            {!modoSocio && (
              <PrestamosOcultosAviso
                socios={sociosOcultos}
                ver={verOcultos}
                onVer={setVerOcultos}
                ocupado={ocultando}
                onMostrar={(id) =>
                  void cambiarOculto(
                    id,
                    sociosOcultos.find((x) => x.socio_id === id)?.socio ?? "",
                    false,
                  )
                }
              />
            )}
            {!modoSocio && (
              <RetiradosOcultos
                n={filasRetirados.length}
                ver={verRetirados}
                onCambio={setVerRetirados}
                porCobrar={
                  verRetirados
                    ? 0
                    : filasRetirados.reduce(
                        (t, f) => t + Math.max(0, f.saldo),
                        0,
                      )
                }
              />
            )}
            <div
              className={`flex flex-wrap gap-2 items-center ${modoSocio ? "hidden" : ""}`}
            >
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-4 text-[var(--color-muted)]" />
                <Input
                  placeholder="Buscar socio…"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  className="pl-8 h-9"
                />
              </div>
              <div className="flex flex-wrap gap-1 text-xs">
                {(["saldo_desc", "nombre"] as Orden[]).map((o) => (
                  <button
                    key={o}
                    onClick={() => setOrden(o)}
                    className={`rounded-md border px-3 py-1 transition-colors ${
                      orden === o
                        ? "border-[var(--color-primary)] bg-[var(--color-primary)]/10 text-[var(--color-primary)]"
                        : "border-[var(--color-border)] text-[var(--color-muted)] hover:border-[var(--color-primary)]/50"
                    }`}
                  >
                    {o === "saldo_desc"
                      ? "Ordenar por saldo"
                      : "Ordenar por nombre"}
                  </button>
                ))}
              </div>
            </div>

            {/* En celular cada socio es una tarjeta; la tabla aparece desde sm. */}
            <ul className="sm:hidden space-y-2">
              {filtradas.map((f) => (
                <TarjetaSocio
                  key={f.socio_id}
                  fila={f}
                  matriz={matrizQ.data}
                  abierto={modoSocio || abiertos.has(f.socio_id)}
                  onToggle={() => toggle(f.socio_id)}
                  onQuitar={quitar}
                  {...acciones}
                />
              ))}
              {filtradas.length === 0 && (
                <li className="py-6 text-center text-sm text-[var(--color-muted)]">
                  {busqueda
                    ? "No hay socios con préstamo que coincidan con la búsqueda."
                    : modoSocio
                      ? "No tienes préstamos registrados."
                      : "No hay socios con préstamos registrados."}
                </li>
              )}
            </ul>

            <Table className="hidden sm:table">
              <TableHeader>
                <TableRow>
                  <TableHead />
                  <TableHead>Socio</TableHead>
                  <TableHead className="text-center">Préstamos</TableHead>
                  <TableHead className="text-right">Prestado</TableHead>
                  <TableHead className="text-right">Abonado</TableHead>
                  <TableHead className="text-right">Debe hoy</TableHead>
                  <TableHead className="text-right">Int. pagados</TableHead>
                  <TableHead className="text-center">Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtradas.map((f) => (
                  <FilaExpansible
                    key={f.socio_id}
                    fila={f}
                    matriz={matrizQ.data}
                    abierto={modoSocio || abiertos.has(f.socio_id)}
                    onToggle={() => toggle(f.socio_id)}
                    onQuitar={quitar}
                    {...acciones}
                  />
                ))}
                {filtradas.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="text-center text-sm text-[var(--color-muted)]"
                    >
                      {busqueda
                        ? "No hay socios con préstamo que coincidan con la búsqueda."
                        : modoSocio
                          ? "No tienes préstamos registrados."
                          : "No hay socios con préstamos registrados."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      <CorregirMontoPrestamoModal
        prestamo={aCorregir}
        onClose={() => setACorregir(null)}
        onHecho={reload}
      />
      <QuitarSocioModal
        conservarAhorro
        socio={aQuitar}
        onClose={() => setAQuitar(null)}
        onHecho={() => {
          sociosQ.reload();
          reload();
        }}
      />
    </div>
  );
}

function MiniTile({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <Card className="gap-0 rounded-[var(--radius-card)] border-[var(--color-border)] py-0">
      <CardContent className="py-3">
        <div className="text-[11px] uppercase tracking-wide text-[var(--color-muted)]">
          {label}
        </div>
        <div
          className="text-lg font-semibold tabular-nums mt-1"
          style={{ color }}
        >
          {value}
        </div>
      </CardContent>
    </Card>
  );
}

function badgeEstado(estado: FilaSocio["estado"]) {
  return estado === "activo"
    ? {
        label: "Activo",
        clase: "bg-[var(--color-warning)]/15 text-[var(--color-warning)]",
      }
    : {
        label: "Cancelado",
        clase: "bg-[var(--color-muted)]/20 text-[var(--color-muted)]",
      };
}

function Dato({
  label,
  valor,
  clase = "",
}: {
  label: string;
  valor: string;
  clase?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
        {label}
      </div>
      <div className={`text-xs tabular-nums ${clase}`}>{valor}</div>
    </div>
  );
}

// Versión móvil de FilaExpansible: los montos clave a la vista y el detalle debajo al tocar.
function TarjetaSocio({
  fila,
  matriz,
  abierto,
  onToggle,
  onQuitar,
  onCorregir,
  onOcultar,
}: {
  fila: FilaSocio;
  matriz: MatrizPrestamos | null;
  abierto: boolean;
  onToggle: () => void;
  onQuitar?: (socioId: number) => void;
  onCorregir?: (fila: FilaSocio, p: PrestamoDetalle) => void;
  onOcultar?: (fila: FilaSocio) => void;
}) {
  const estadoBadge = badgeEstado(fila.estado);
  return (
    <li className="rounded-lg border border-[var(--color-border)]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={abierto}
        className="w-full space-y-2 p-3 text-left hover:bg-[var(--color-primary)]/5"
      >
        <div className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-start gap-1 text-sm font-medium break-words">
            {abierto ? (
              <ChevronDown className="mt-0.5 size-4 shrink-0 text-[var(--color-muted)]" />
            ) : (
              <ChevronRight className="mt-0.5 size-4 shrink-0 text-[var(--color-muted)]" />
            )}
            {fila.socio}
            {fila.oculto && (
              <EyeOff
                className="mt-0.5 size-3.5 shrink-0 text-[var(--color-warning)]"
                aria-label="escondido"
              />
            )}
          </span>
          <Badge
            variant="secondary"
            className={`shrink-0 ${estadoBadge.clase}`}
          >
            {estadoBadge.label}
          </Badge>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Dato
            label="Debe hoy"
            valor={formatCOP(fila.saldo)}
            clase="font-semibold text-[var(--color-warning)]"
          />
          <Dato label="Prestado" valor={formatCOP(fila.monto_prestado)} />
          <Dato
            label="Abonado"
            valor={formatCOP(fila.monto_prestado - fila.saldo)}
            clase="text-[var(--color-primary)]"
          />
        </div>
        <div className="text-[11px] text-[var(--color-muted)]">
          {fila.prestamos.length}{" "}
          {fila.prestamos.length === 1 ? "préstamo" : "préstamos"}
        </div>
      </button>
      {abierto && (
        <div className="border-t border-[var(--color-border)] bg-[var(--color-primary)]/5 p-3">
          <DetallePrestamosSocio
            fila={fila}
            matriz={matriz}
            onCorregir={onCorregir && ((p) => onCorregir(fila, p))}
            onOcultar={onOcultar}
          />
          {onQuitar && (
            <button
              type="button"
              onClick={() => onQuitar(fila.socio_id)}
              className="mt-2 text-xs text-[var(--color-destructive)] underline-offset-2 hover:underline"
            >
              Quitar a {fila.socio}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function FilaExpansible({
  fila,
  matriz,
  abierto,
  onToggle,
  onQuitar,
  onCorregir,
  onOcultar,
}: {
  fila: FilaSocio;
  matriz: MatrizPrestamos | null;
  abierto: boolean;
  onToggle: () => void;
  onQuitar?: (socioId: number) => void;
  onCorregir?: (fila: FilaSocio, p: PrestamoDetalle) => void;
  onOcultar?: (fila: FilaSocio) => void;
}) {
  const estadoBadge = badgeEstado(fila.estado);

  return (
    <>
      <TableRow
        className="cursor-pointer hover:bg-[var(--color-primary)]/5"
        onClick={onToggle}
      >
        <TableCell className="w-8">
          {abierto ? (
            <ChevronDown className="size-4 text-[var(--color-muted)]" />
          ) : (
            <ChevronRight className="size-4 text-[var(--color-muted)]" />
          )}
        </TableCell>
        <TableCell className="font-medium text-xs">
          <span className="flex items-center gap-1">
            {fila.socio}
            {fila.oculto && (
              <EyeOff
                className="size-3.5 shrink-0 text-[var(--color-warning)]"
                aria-label="escondido"
              />
            )}
            {onQuitar && (
              <BotonQuitarSocio
                nombre={fila.socio}
                onClick={() => onQuitar(fila.socio_id)}
              />
            )}
          </span>
        </TableCell>
        <TableCell className="text-center text-xs">
          {fila.prestamos.length}
        </TableCell>
        <TableCell className="text-right tabular-nums text-xs">
          {formatCOP(fila.monto_prestado)}
        </TableCell>
        <TableCell className="text-right tabular-nums text-xs text-[var(--color-primary)]">
          {formatCOP(fila.monto_prestado - fila.saldo)}
        </TableCell>
        <TableCell className="text-right tabular-nums text-sm font-semibold text-[var(--color-warning)]">
          {formatCOP(fila.saldo)}
        </TableCell>
        <TableCell className="text-right tabular-nums text-xs text-[var(--color-success)]">
          {formatCOP(fila.intereses_pagados)}
        </TableCell>
        <TableCell className="text-center">
          <Badge variant="secondary" className={estadoBadge.clase}>
            {estadoBadge.label}
          </Badge>
        </TableCell>
      </TableRow>
      {abierto && (
        <TableRow>
          <TableCell colSpan={8} className="bg-[var(--color-primary)]/5 p-4">
            <DetallePrestamosSocio
              fila={fila}
              matriz={matriz}
              onCorregir={onCorregir && ((p) => onCorregir(fila, p))}
              onOcultar={onOcultar}
            />
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
