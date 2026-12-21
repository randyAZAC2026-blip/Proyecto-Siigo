// Tipos de motorLiquidacion.js (JavaScript plano para que el backend Node lo
// importe sin compilar). Mantener en sincronía con la implementación.
import type {
  Liquidacion,
  MoraAhorroReporte,
  MoraAhorroSocio,
  MoraPrestamo,
  MoraReporte,
  PendientesReporte,
  SimuladorParams,
  SimuladorResultado,
} from "@/lib/dashboard/api";

export const MORA_POR_DIA: number;
export const MORA_DESDE: string;
export const DIA_CORTE_AHORRO: number;

export interface ConfigMora {
  habilitada?: boolean;
  desde?: string;
  porDia?: number;
}

export interface FilaBaseLiquidacion {
  id: number;
  nombre: string;
  cuota_sostenimiento: number;
  ahorro: number;
  actividades: number;
  rifa_chance: number;
  intereses_pagados: number;
  total_aportes: number;
  deducc_prestamo: number;
  deducc_multas: number;
  [k: string]: unknown;
}

export interface EntradaPrestamo {
  id: number;
  socio_id: number;
  socio?: string;
  fecha_desembolso: string | null;
  monto_prestado: number;
  tasa_interes: number;
  estado?: string;
}

export interface EntradaAbono {
  id?: number;
  prestamo_id: number;
  fecha_abono: string | null;
  intereses_pagados: number;
  capital_pagado: number;
}

export interface EntradaSocio {
  id: number;
  nombre: string;
  cuota_sostenimiento: number;
  tipo?: string;
  estado?: string;
  referido_por?: number | null;
}

export interface EntradaPeriodo {
  id: number;
  nombre: string;
  orden: number;
  fecha_corte_ahorro: string | null;
}

export interface EntradaPagoAhorro {
  socio_id: number;
  periodo_id: number | null;
  fecha_pago: string | null;
}

export interface EntradaBoleta {
  id: number;
  socio_id: number | null;
  actividad_id: number;
  actividad?: string;
  tipo?: string;
  numero: string | number;
  valor_boleta: number;
  fecha_evento: string | null;
  estado?: string;
  pagada: boolean;
}

export interface EntradaMotor {
  hoy?: string;
  mora?: ConfigMora;
  base: FilaBaseLiquidacion[];
  socios: EntradaSocio[];
  periodos: EntradaPeriodo[];
  pagosAhorro: EntradaPagoAhorro[];
  prestamos: EntradaPrestamo[];
  abonos: EntradaAbono[];
  boletas: EntradaBoleta[];
}

export function hoyISO(): string;

export function calcularMoraPrestamos(args: {
  prestamos: EntradaPrestamo[];
  abonos: EntradaAbono[];
  hoy?: string;
  mora?: ConfigMora;
}): MoraPrestamo[];

export function calcularMoraAhorros(args: {
  periodos: EntradaPeriodo[];
  socios: EntradaSocio[];
  pagos: EntradaPagoAhorro[];
  hoy?: string;
  mora?: ConfigMora;
}): MoraAhorroSocio[];

export function reporteMora(
  filas: MoraPrestamo[],
  opts: { hoy?: string; mora?: ConfigMora; clave: "prestamos"; detalle: boolean },
): MoraReporte;
export function reporteMora(
  filas: MoraAhorroSocio[],
  opts: { hoy?: string; mora?: ConfigMora; clave: "socios"; detalle: boolean },
): MoraAhorroReporte;

export function cuotasFuturas(hoy: string, hasta: string): { mes: string; corte: string }[];

export function liquidacionConDeducciones(entrada: EntradaMotor, fecha?: string): Liquidacion[];

export function pendientesPorSocio(entrada: EntradaMotor, fecha?: string): PendientesReporte;

export function simularLiquidacion(entrada: EntradaMotor, params?: SimuladorParams): SimuladorResultado;
