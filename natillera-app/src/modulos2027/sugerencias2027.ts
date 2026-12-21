/**
 * Natillera 2027 — reglas puras del Banco (sin base de datos):
 * huella de cada movimiento, socios sugeridos por la cuenta de origen y cómo
 * repartir un monto entre ahorro y rifa. Nada se aplica solo: la app solo
 * sugiere y la administración confirma.
 */
import type { FilaExtracto } from "@/lib/natillera/leerExtracto";

export interface CuentaOrigen {
  dependencia: string;
  socio_id: number;
  veces: number;
  principal: boolean;
  monto_tipico: number | null;
  conceptos: Record<string, number>;
  desde_2026: boolean;
}

export interface InscritoBasico {
  socio_id: number;
  nombre: string;
  cuota_fija: number;
  estado: "activa" | "retirada";
}

export interface Sugerencia {
  socio_id: number;
  nombre: string;
  veces: number;
  principal: boolean;
  monto_tipico: number | null;
  /** El socio está inscrito y activo en 2027 (si no, no se le puede aplicar). */
  inscrito: boolean;
  /** El monto coincide con su pago típico o con cuota + rifa. */
  montoCoincide: boolean;
}

/**
 * Huella de un movimiento: si el mismo extracto (o uno que se solapa) se carga
 * otra vez, la base lo reconoce y no lo duplica. Dos filas idénticas en el
 * mismo archivo se distinguen por su número de aparición (#2, #3…).
 */
export function huellas(filas: FilaExtracto[]): string[] {
  const vistas = new Map<string, number>();
  return filas.map((f) => {
    const base = [
      f.fecha,
      f.monto,
      (f.descripcion ?? "").trim().toUpperCase(),
      (f.dependencia ?? "").trim(),
      f.saldo ?? "",
    ].join("|");
    const vez = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, vez);
    return vez === 1 ? base : `${base}|#${vez}`;
  });
}

/** Socios que han consignado desde esa cuenta, el más frecuente primero. */
export function sugerirSocios(
  dependencia: string | null,
  monto: number,
  cuentas: CuentaOrigen[],
  inscritos: InscritoBasico[],
  nombres: Map<number, string>,
  rifa: number,
): Sugerencia[] {
  if (!dependencia) return [];
  const dep = dependencia.trim();
  const porSocio = new Map(inscritos.map((i) => [i.socio_id, i]));
  return cuentas
    .filter((c) => c.dependencia.trim() === dep)
    .map((c) => {
      const ins = porSocio.get(c.socio_id);
      const coincide =
        (c.monto_tipico != null && c.monto_tipico === monto) ||
        (ins != null &&
          (ins.cuota_fija === monto || ins.cuota_fija + rifa === monto));
      return {
        socio_id: c.socio_id,
        nombre: ins?.nombre ?? nombres.get(c.socio_id) ?? `Socio ${c.socio_id}`,
        veces: c.veces,
        principal: c.principal,
        monto_tipico: c.monto_tipico,
        inscrito: ins?.estado === "activa",
        montoCoincide: coincide,
      };
    })
    .sort(
      (a, b) =>
        Number(b.inscrito) - Number(a.inscrito) ||
        Number(b.montoCoincide) - Number(a.montoCoincide) ||
        b.veces - a.veces,
    );
}

/**
 * Reparto propuesto de un monto entre ahorro y rifa. Ejemplos con cuota de
 * $100.000, rifa de $10.000 y múltiplo de $50.000:
 *   110.000 → 100.000 ahorro + 10.000 rifa
 *   100.000 → 100.000 ahorro
 *    10.000 → 10.000 rifa;  20.000 → 20.000 rifa (dos meses)
 * La administración puede cambiarlo antes de registrar.
 */
export function repartoSugerido(
  monto: number,
  rifa: number,
  multiplo: number,
): { ahorro: number; rifa: number } {
  if (monto <= 0) return { ahorro: 0, rifa: 0 };
  if (multiplo > 0 && monto % multiplo === 0) return { ahorro: monto, rifa: 0 };
  if (rifa > 0 && monto < multiplo && monto % rifa === 0)
    return { ahorro: 0, rifa: monto };
  for (let r = rifa; rifa > 0 && r < monto; r += rifa) {
    if ((monto - r) % multiplo === 0) return { ahorro: monto - r, rifa: r };
    if (r >= rifa * 11) break;
  }
  return { ahorro: monto, rifa: 0 };
}
