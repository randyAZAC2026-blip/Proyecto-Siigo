import type { Liquidacion } from "@/lib/dashboard/api";
import { formatCOP } from "@/lib/natillera/format";

/** Deducción de la liquidación que existe solo cuando la base ya trae su columna. */
export interface DeduccionExtra {
  clave: "intPend" | "actPend" | "admin" | "gastos";
  /** Encabezado corto de la tabla. */
  corto: string;
  /** Nombre para el Excel, Mi liquidación y el recibo. */
  largo: string;
  valor: (f: Liquidacion) => number;
}

const TODAS: (DeduccionExtra & { existe: (f: Liquidacion) => boolean })[] = [
  {
    clave: "intPend",
    corto: "Int. pend.",
    largo: "Intereses pendientes de pago",
    existe: (f) => f.deducc_intereses_pendientes != null,
    valor: (f) => Number(f.deducc_intereses_pendientes ?? 0),
  },
  {
    clave: "actPend",
    corto: "Act. pend.",
    largo: "Actividades pendientes de pago",
    existe: (f) => f.deducc_actividades_pendientes != null,
    valor: (f) => Number(f.deducc_actividades_pendientes ?? 0),
  },
  {
    clave: "admin",
    corto: "Admin.",
    largo: "Administración",
    existe: (f) => f.deducc_administracion != null,
    valor: (f) => Number(f.deducc_administracion ?? 0),
  },
  {
    clave: "gastos",
    corto: "G. banco",
    largo: "Gastos bancarios",
    existe: (f) => f.deducc_gastos_bancarios != null,
    valor: (f) => Number(f.deducc_gastos_bancarios ?? 0),
  },
];

/** Las deducciones extra que trae la liquidación (según los SQL que ya se corrieron). */
export function deduccionesExtra(filas: Liquidacion[]): DeduccionExtra[] {
  return TODAS.filter((d) => filas.some(d.existe)).map(({ existe: _e, ...d }) => d);
}

/** Cómo se repartieron los gastos del banco (o null si aún no aplica). */
export function resumenGastos(filas: Liquidacion[]): string | null {
  const f = filas.find((x) => x.gastos_bancarios_total != null);
  if (!f) return null;
  const n = Number(f.socios_activos ?? 0);
  const admin = filas.find((x) => Number(x.deducc_administracion ?? 0) > 0)?.deducc_administracion;
  return (
    `Gastos bancarios: ${formatCOP(Number(f.gastos_bancarios_total))} entre ${n} socios activos.` +
    (admin ? ` Administración: ${formatCOP(Number(admin))} por socio activo.` : "")
  );
}
