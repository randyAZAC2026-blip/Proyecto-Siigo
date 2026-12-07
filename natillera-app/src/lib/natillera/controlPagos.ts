import type { Matriz } from "@/lib/dashboard/api";
import type { HojaExcel } from "@/lib/informes/excel";

/**
 * Pesos enteros. PostgREST manda `numeric`/`bigint` como texto ("100000"):
 * si se suman con `+`, JavaScript los concatena y el total queda inflado.
 */
export function pesos(valor: unknown): number {
  if (valor == null || valor === "") return 0;
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/** Una columna dentro de cada mes (p. ej. A = ahorro, R = rifa chance). */
export interface ColumnaControl {
  /** Concepto de la transacción (AHORRO, RIFA_CHANCE…). */
  concepto: string;
  /** Letra corta del encabezado. */
  letra: string;
  nombre: string;
  /** Clases de color de las celdas con valor. */
  tono: string;
  /** En una celda vacía, el clic abre "Registrar pago" con ese concepto. */
  registrable: boolean;
  /** Sus pagos se pueden repartir, mover o quitar desde la celda. */
  editable: boolean;
  /** Celda vacía = pago pendiente: se pinta de naranja. */
  pendienteSiVacia?: boolean;
}

/** Un socio con sus valores por concepto y mes. */
export interface FilaControl {
  socio_id: number;
  nombre: string;
  valores: Record<string, Record<string, number>>;
}

export const mesLargo = (n: string) => n.charAt(0) + n.slice(1).toLowerCase();

/** Valor de un socio en un concepto y mes (0 si no pagó). */
export const valorDe = (f: FilaControl, concepto: string, mes: string) => pesos(f.valores[concepto]?.[mes]);

/** Total de la fila en un concepto (todos los meses). */
export const totalFila = (f: FilaControl, concepto: string) =>
  Object.values(f.valores[concepto] ?? {}).reduce((t, v) => t + pesos(v), 0);

/** Celda naranja: el concepto se espera y no hay pago ni ahorro bloqueado. */
export function celdaPendiente(valor: unknown, bloqueado: unknown, pendienteSiVacia = false): boolean {
  return pesos(valor) === 0 && pesos(bloqueado) === 0 && pendienteSiVacia;
}

/**
 * Parte un monto en dos enteros que suman lo mismo. El peso sobrante de un
 * valor impar se queda en la primera parte (la línea original).
 */
export function partirMonto(valor: number): { queda: number; nuevo: number } {
  const v = pesos(valor);
  const nuevo = Math.floor(v / 2);
  return { queda: v - nuevo, nuevo };
}

/**
 * Arma la matriz socio × mes. Suma filas repetidas del mismo mes y convierte
 * cada valor a pesos (la vista de Supabase los entrega como texto).
 */
export function acumularMatriz(
  filas: { socio_id: number; nombre: string; periodo: string; orden_periodo: number | string; valor: unknown }[],
): Matriz {
  const mesesMap = new Map<string, number>();
  const socios = new Map<number, { socio_id: number; nombre: string; total: number; celdas: Record<string, number> }>();
  for (const f of filas) {
    if (!f.periodo) continue;
    if (!mesesMap.has(f.periodo)) mesesMap.set(f.periodo, pesos(f.orden_periodo));
    const valor = pesos(f.valor);
    const s = socios.get(f.socio_id) ?? { socio_id: f.socio_id, nombre: f.nombre, total: 0, celdas: {} };
    s.celdas[f.periodo] = (s.celdas[f.periodo] ?? 0) + valor;
    s.total += valor;
    socios.set(f.socio_id, s);
  }
  return {
    meses: [...mesesMap.entries()].map(([nombre, orden]) => ({ nombre, orden })).sort((a, b) => a.orden - b.orden),
    socios: [...socios.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
  };
}

/** Total de la columna: un concepto en un mes, todos los socios. */
export const totalMes = (filas: FilaControl[], concepto: string, mes: string) =>
  filas.reduce((t, f) => t + valorDe(f, concepto, mes), 0);

/** Total general de un concepto. */
export const totalConcepto = (filas: FilaControl[], concepto: string) =>
  filas.reduce((t, f) => t + totalFila(f, concepto), 0);

/**
 * Une varias matrices socio × mes (una por concepto) en filas por socio.
 * `incluir` decide qué socios aparecen aunque no tengan valores (los activos
 * en ahorro, para poder registrar sus meses en blanco).
 */
export function unirMatrices(
  matrices: { concepto: string; matriz: Matriz | undefined }[],
  incluir: (socioId: number, tieneValores: boolean) => boolean,
): FilaControl[] {
  const porSocio = new Map<number, FilaControl & { conValores: boolean }>();
  for (const { concepto, matriz } of matrices) {
    for (const s of matriz?.socios ?? []) {
      const f = porSocio.get(s.socio_id) ?? { socio_id: s.socio_id, nombre: s.nombre, valores: {}, conValores: false };
      f.valores[concepto] = s.celdas;
      if (s.total > 0) f.conValores = true;
      porSocio.set(s.socio_id, f);
    }
  }
  return [...porSocio.values()]
    .filter((f) => incluir(f.socio_id, f.conValores))
    .map(({ conValores: _c, ...f }) => f)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Hoja de Excel con la misma forma de la tabla: meses × columnas, totales por fila y columna. */
export function hojaControl(
  nombre: string,
  meses: { nombre: string }[],
  columnas: ColumnaControl[],
  filas: FilaControl[],
  totalCombinado: boolean,
): HojaExcel {
  const varias = columnas.length > 1;
  const titulo = (m: string, c: ColumnaControl) => (varias ? `${mesLargo(m)} ${c.nombre.toLowerCase()}` : mesLargo(m));
  const combinado = (f: FilaControl) => columnas.reduce((t, c) => t + totalFila(f, c.concepto), 0);
  return {
    nombre,
    columnas: [
      { titulo: "Socio", tipo: "texto", ancho: 30 },
      ...meses.flatMap((m) => columnas.map((c) => ({ titulo: titulo(m.nombre, c), tipo: "moneda" as const, ancho: 12 }))),
      ...columnas.map((c) => ({ titulo: varias ? `Total ${c.nombre.toLowerCase()}` : "Total", tipo: "moneda" as const })),
      ...(totalCombinado ? [{ titulo: "Total", tipo: "moneda" as const }] : []),
    ],
    filas: filas.map((f) => [
      f.nombre,
      ...meses.flatMap((m) => columnas.map((c) => valorDe(f, c.concepto, m.nombre) || null)),
      ...columnas.map((c) => totalFila(f, c.concepto) || null),
      ...(totalCombinado ? [combinado(f) || null] : []),
    ]),
    totales: [
      "TOTAL",
      ...meses.flatMap((m) => columnas.map((c) => totalMes(filas, c.concepto, m.nombre) || null)),
      ...columnas.map((c) => totalConcepto(filas, c.concepto)),
      ...(totalCombinado ? [filas.reduce((t, f) => t + combinado(f), 0)] : []),
    ],
  };
}
