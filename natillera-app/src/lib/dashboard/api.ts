import type { MovimientoBanco } from "@/lib/natillera/duplicadosBanco";

// Cliente HTTP tipado para la API de natillera-backend.

const BASE = import.meta.env.VITE_NAT_API || "http://localhost:4000";

/** Funciones que solo existen en la base de Supabase (no en el backend local). */
function soloNube(): Promise<never> {
  return Promise.reject(new Error("Disponible solo con la base de datos en la nube (Supabase)."));
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${body ? " — " + body : ""}`);
  }
  return res.json() as Promise<T>;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${text ? " — " + text : ""}`);
  }
  return res.json() as Promise<T>;
}

async function del<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { method: "DELETE" });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${text ? " — " + text : ""}`);
  }
  return res.json() as Promise<T>;
}

export interface Resumen {
  socios_activos: number;
  cuentas_admin: number;
  n_transacciones: number;
  n_bancos: number;
  pendientes_conciliar: number;
  ahorros: number;
  actividades: number;
  rifa: number;
  intereses: number;
  prestamos_desembolsados: number;
  abonos_prestamos: number;
  multas: number;
  deuda_pendiente: number;
  utilidad_ciclo: number;
  total_aportado: number;
  // Leading: socios que ya pagaron AHORRO en el mes actual.
  al_dia_mes: { al_dia: number; total: number };
  // Leading: actividad en estado "activa" más reciente, con progreso de boletas.
  actividad_activa: {
    id: number;
    nombre: string;
    pagadas: number;
    total: number;
  } | null;
  // Leading: préstamos activos sin abono registrado en los últimos 30 días.
  prestamos_sin_abono_reciente: number;
}

/** Totales del panel financiero, sumados en la base (vw_panel_financiero). */
export interface PanelFinanciero {
  socios_activos: number;
  ahorro: number;
  actividades: number;
  rifa: number;
  intereses: number;
  multas: number;
  prestamos_desembolsados: number;
  abonos_prestamos: number;
  ingresos: number;
  egresos: number;
  /** Préstamos desembolsados − abonos a capital. */
  cartera: number;
  /** Ingresos − egresos registrados (lo que debería haber en caja según libros). */
  caja_libros: number;
  /** Intereses + multas + rifa. */
  rendimientos: number;
  /** Último saldo que trae el extracto de Bancolombia (null en modo express). */
  saldo_banco: number | null;
  fecha_saldo_banco: string | null;
  ultimo_pago: string | null;
}

export interface PanelAhorroPeriodo {
  id: number;
  nombre: string;
  orden: number;
  fecha_corte_ahorro: string | null;
  ahorro: number;
  socios_pagaron: number;
}

export interface PanelConciliacion {
  tipo: "ingreso" | "egreso";
  estado: EstadoExtracto;
  n: number;
  monto: number;
  pendiente: number;
}

export interface Panel {
  financiero: PanelFinanciero;
  ahorroPeriodos: PanelAhorroPeriodo[];
  /** Vacío en modo express (no hay estado de conciliación). */
  conciliacion: PanelConciliacion[];
}

/** Totales de toda la natillera, sin nombres: lo que un socio puede ver del fondo común. */
export interface TotalesGenerales {
  socios_activos: number;
  total_ahorrado: number;
  total_actividades: number;
  intereses_cobrados: number;
  capital_prestado: number;
  fondo_disponible: number;
  ultimo_movimiento: string | null;
}

export interface Socio {
  id: number;
  nombre: string;
  tipo: "persona" | "cuenta_admin" | "referido";
  estado: "activo" | "inactivo";
  cuota_sostenimiento: number;
  ahorro: number;
  actividades: number;
  rifa_chance: number;
  intereses_pagados: number;
  abonado_a_prestamos: number;
  prestamos_recibidos: number;
  multas_pagadas: number;
  total_aportado: number;
  saldo_prestamos: number;
  /** Saldo pendiente de los préstamos de sus referidos (responde por ellos). */
  saldo_referidos?: number;
}

/** Persona externa que pidió un préstamo recomendada por un socio. */
export interface Referido {
  id: number;
  nombre: string;
  identificacion: string | null;
  telefono: string | null;
  referido_por: number;
  estado: "activo" | "inactivo";
}

export interface PrestamoReferido {
  prestamo_id: number;
  referido_id: number;
  referido: string;
  identificacion: string | null;
  telefono: string | null;
  responsable_id: number;
  responsable: string;
  monto_prestado: number;
  tasa_interes: number;
  fecha_desembolso: string | null;
  estado: "activo" | "pagado";
  saldo: number;
  intereses_pagados: number;
}

/** Tasas mensuales (0.05 = 5%). null si no están configuradas. */
export interface TasasPrestamo {
  socios: number | null;
  referidos: number | null;
}

export interface Liquidacion {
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
  deducc_mora_intereses: number;
  deducc_mora_ahorro: number;
  neto_a_recibir: number;
  /** Parte de deducc_prestamo que viene de préstamos de sus referidos. */
  deducc_prestamo_referidos?: number;
  /**
   * Utilidad de la rifa polla que le toca (recaudado − premios, proporcional al
   * ahorro). Existe desde supabase-utilidades.sql; con ella la rifa que
   * pagó el socio (rifa_chance) ya no suma en total_aportes.
   */
  utilidad_rifa_polla?: number;
  /** Ahorro del socio ÷ ahorro de todos (0..1). */
  participacion_ahorro?: number;
  rifa_polla_recaudado?: number;
  rifa_polla_premios?: number;
  /** Utilidad de las multas pagadas que le toca (proporcional al ahorro). Desde supabase-utilidades.sql. */
  utilidad_multas?: number;
  multas_pagadas_total?: number;
  /** Intereses registrados como pendientes de pago (se descuentan). Desde supabase-intereses-pendientes.sql. */
  deducc_intereses_pendientes?: number;
  /** Administración fija por socio activo. Desde supabase-administracion-gastos.sql. */
  deducc_administracion?: number;
  /** Su parte de los gastos del banco (iguales entre los socios activos). */
  deducc_gastos_bancarios?: number;
  gastos_bancarios_total?: number;
  socios_activos?: number;
  /** Actividades que el socio quedó debiendo (Control de pagos → Actividades → Debe). Desde supabase-deuda-actividades.sql. */
  deducc_actividades_pendientes?: number;
  /**
   * Rubros a los que el socio no tiene derecho (no suman; quedan para la casa).
   * Desde supabase-rubros-liquidacion.sql; con él, actividades e
   * intereses_pagados son lo que cuenta y lo pagado está en *_pagadas/_total.
   */
  liquida_sin?: RubroLiquidacion[];
  para_la_casa?: number;
  actividades_pagadas?: number;
  intereses_pagados_total?: number;
  utilidad_rifa_bruta?: number;
  utilidad_multas_bruta?: number;
  /**
   * Utilidad de intereses: los intereses que pagaron todos, repartidos según
   * el ahorro (= intereses_pagados con supabase-rubros-liquidacion.sql).
   */
  utilidad_intereses?: number;
  utilidad_intereses_bruta?: number;
  /** Intereses de préstamos pagados por todos (lo que se reparte). */
  intereses_total?: number;
  /**
   * Utilidad de actividades: (vendido − premios) ÷ boletas vendidas, por cada
   * boleta que vendió (= actividades con supabase-utilidad-actividades.sql).
   */
  utilidad_actividades?: number;
  utilidad_actividades_bruta?: number;
  actividades_recaudado_total?: number;
  actividades_premios_total?: number;
  /** Mes desde el que le tocan utilidades (null = desde el inicio). Desde supabase-utilidades-desde-mes.sql. */
  liquida_desde_periodo_id?: number | null;
  /**
   * Utilidades ajustadas a mano en el recibo (supabase-ajuste-utilidades.sql):
   * {"rifa": 100000, "motivo_rifa": "..."}; sin la clave, se usa lo calculado.
   */
  ajuste_utilidades?: Record<string, number | string>;
}

/** Rubros de la liquidación que se le pueden quitar a un socio. */
export type RubroLiquidacion = "rifa" | "multas" | "actividades" | "intereses";
/** Utilidades que se pueden ajustar a mano en el recibo. */
export type RubroAjustable = "rifa" | "actividades" | "intereses";

/** Lo que un socio quedó debiendo de actividades en un mes (tabla cargos_actividades). */
export interface CargoActividad {
  id: number;
  socio_id: number;
  periodo_id: number | null;
  valor: number;
  descripcion: string | null;
  fecha_cargo: string | null;
  fecha_pago: string | null;
  estado: "pendiente" | "pagada" | "anulada";
}

/** Interés que un socio quedó debiendo en un mes (Control de pagos → IP). */
export interface InteresPendiente {
  id: number;
  socio_id: number;
  prestamo_id: number | null;
  periodo_id: number;
  valor: number;
  fecha: string;
  notas: string | null;
  estado: "pendiente" | "pagado";
  pagado_en: string | null;
}

export interface MoraDetalle {
  vencimiento: string;
  fecha_pago: string | null;
  dias_atraso: number;
  mora: number;
  estado: "pagado_a_tiempo" | "pagado_tarde" | "sin_pagar";
}

export interface MoraPrestamo {
  socio_id: number;
  socio: string;
  prestamo_id: number;
  fecha_desembolso: string | null;
  monto_prestado: number;
  total_vencimientos: number;
  pagados_a_tiempo: number;
  pagados_tarde: number;
  sin_pagar: number;
  mora_pagada: number;
  mora_pendiente: number;
  mora_total: number;
  detalle?: MoraDetalle[];
}

export interface MoraReporte {
  hoy: string;
  regla: {
    habilitada?: boolean;
    mora_por_dia: number;
    aniversario?: string;
    aplica_desde?: string;
    criterio?: string;
  };
  totales: {
    mora_pagada: number;
    mora_pendiente: number;
    mora_total: number;
    sin_pagar: number;
  };
  prestamos: MoraPrestamo[];
}

export interface MoraAhorroDetalle {
  periodo: string;
  fecha_corte: string | null;
  fecha_pago: string | null;
  dias_atraso: number;
  mora: number;
  estado: "pagado_a_tiempo" | "pagado_tarde" | "sin_pagar";
}

export interface MoraAhorroSocio {
  socio_id: number;
  socio: string;
  cuota_sostenimiento: number;
  total_periodos: number;
  pagados_a_tiempo: number;
  pagados_tarde: number;
  sin_pagar: number;
  mora_pagada: number;
  mora_pendiente: number;
  mora_total: number;
  detalle?: MoraAhorroDetalle[];
}

export interface MoraAhorroReporte {
  hoy: string;
  regla: {
    habilitada?: boolean;
    mora_por_dia: number;
    criterio?: string;
    aplica_desde?: string;
  };
  totales: {
    mora_pagada: number;
    mora_pendiente: number;
    mora_total: number;
    sin_pagar: number;
  };
  socios: MoraAhorroSocio[];
}

export type ModoMora = "cobrar" | "porcentaje" | "condonar" | "manual";
export type ModoPrestamos = "total" | "capital_vencido" | "no_descontar";
export type ModoUtilidad = "toda" | "reserva" | "porcentaje" | "no_repartir";
export type ModoReparto = "igual" | "proporcional_ahorro" | "proporcional_aportes";

export interface SimuladorParams {
  fecha_corte?: string;
  mora_ahorros?: { modo: ModoMora; valor?: number };
  mora_intereses?: { modo: ModoMora; valor?: number };
  prestamos?: { modo: ModoPrestamos };
  utilidad?: { modo: ModoUtilidad; reserva?: number; porcentaje?: number };
  reparto?: { modo: ModoReparto };
}

export interface SimuladorSocio {
  id: number;
  nombre: string;
  ahorro: number;
  actividades: number;
  rifa_chance: number;
  intereses_pagados: number;
  total_aportes: number;
  mora_ahorro_bruta: number;
  mora_intereses_bruta: number;
  deducc_prestamo_aplicada: number;
  deducc_multas: number;
  deducc_mora_ahorro: number;
  deducc_mora_intereses: number;
  participacion_utilidad: number;
  proporcion: number;
  neto_a_recibir: number;
}

export interface SimuladorResultado {
  parametros: SimuladorParams;
  totales: {
    total_ahorros: number;
    total_aportes: number;
    utilidad_total: number;
    utilidad_a_repartir: number;
    reserva: number;
    total_prestamos: number;
    total_multas: number;
    total_mora_ahorro_bruta: number;
    total_mora_intereses_bruta: number;
    total_mora_ahorro_cobrada: number;
    total_mora_intereses_cobrada: number;
    total_neto: number;
    socios_negativos: number;
    socios_positivos: number;
  };
  socios: SimuladorSocio[];
}

export interface MatrizPrestamos {
  meses: { nombre: string; orden: number }[];
  socios: {
    socio_id: number;
    nombre: string;
    celdas: Record<string, { abono: number; intereses: number; total: number }>;
    totalAbono: number;
    totalIntereses: number;
    total: number;
  }[];
}

/** Conceptos que se validan mes a mes (columnas del módulo de validación). */
export const CONCEPTOS_VALIDACION = [
  "AHORRO",
  "RIFA_CHANCE",
  "PRESTAMO",
  "INTERESES_PRESTAMO",
  "ABONO_PRESTAMO",
  "ACTIVIDADES",
] as const;
export type ConceptoValidacion = (typeof CONCEPTOS_VALIDACION)[number];

/** Totales por mes (fila) y concepto (columna), de un socio o de todos. */
export interface ValidacionMensual {
  meses: {
    periodo_id: number;
    nombre: string;
    orden: number;
    valores: Partial<Record<ConceptoValidacion, number>>;
  }[];
}

/** Lo que un socio tiene registrado: si hay algo, no se puede borrar sin perder plata. */
export interface HistorialRegistrado {
  pagos: number;
  prestamos: number;
  boletas: number;
  /** Registros del historial de auditoría (movimientos). */
  auditoria: number;
  /** Préstamos a referidos de los que es responsable, o referidos que recomendó. */
  referidos: number;
  /** Movimientos del banco sugeridos a su nombre (al borrar quedan sin socio). */
  banco: number;
}

/** Pagos de ahorro de un socio: lo que se borra al retirarlo. */
export interface AhorroSocio {
  pagos: number;
  valor: number;
  /** Pagos unidos a un movimiento del banco (ese movimiento vuelve a pendiente). */
  conBanco: number;
}

/** Resultado de retirar a un socio. */
export interface ResultadoRetiro {
  pagos_borrados: number;
  valor_borrado: number;
  extractos_pendientes: number[];
}

/** Celda en blanco que la administración marcó en rojo (falta ese pago). */
export interface MarcaValidacion {
  periodo_id: number;
  concepto: ConceptoValidacion;
}

/** Conceptos que se arman como matriz socio × mes desde las transacciones. */
/** Cuadre de caja: cuánto dinero debe haber, dónde debe estar y qué dice el banco. */
/** Lo contado en caja para el cuadre de la liquidación. */
export interface CajaContada {
  banco: number | null;
  efectivo: number | null;
  /** Quién tiene el efectivo. */
  efectivoQuien: string | null;
}

export interface CuadreCaja {
  fuentes: {
    ahorro: number;
    ahorro_bloqueado: number;
    rifa: number;
    premios: number;
    actividades: number;
    intereses: number;
    multas: number;
    rendimientos_banco: number;
    gastos_banco: number;
  };
  /** Prestado y aún por cobrar (desembolsos − abonos a capital). */
  prestado: number;
  /** Pagos y préstamos registrados con su movimiento del banco (neto). */
  en_banco: number;
  /** Pagos y préstamos registrados sin banco: efectivo (neto). */
  en_efectivo: number;
  banco: {
    /** Saldo de la cuenta al último movimiento cargado (estimado si ese no trae saldo). */
    saldo: number | null;
    fecha: string | null;
    /** Último saldo que trajo el extracto y su fecha. */
    ultimo_saldo_extracto: number | null;
    fecha_ultimo_saldo: string | null;
    /** Saldo que ya tenía la cuenta antes del primer movimiento cargado. */
    saldo_inicial: number | null;
    fecha_inicial: string | null;
    /** Neto de los movimientos marcados como personales. */
    personal: number;
    /** Neto de lo del banco aún sin registrar en la natillera (pendiente y partes sin desglosar). */
    sin_registrar: number;
    n_sin_registrar: number;
  };
}

/** Resultado de natillera_corregir_monto_prestamo. */
export interface ResultadoCorregirPrestamo {
  ok: true;
  prestamo_id: number;
  monto_antes: number;
  monto_despues: number;
  saldo: number;
}

export type ConceptoMatriz = "RIFA_CHANCE" | "PRESTAMO" | "ABONO_PRESTAMO" | "INTERESES_PRESTAMO";

/** Un pago dentro de una celda de Control de pagos (socio · concepto · mes). */
export interface PagoCelda {
  id: number;
  valor: number;
  fecha_pago: string | null;
  notas: string | null;
  /** Uniones con movimientos del banco. */
  banco: { extracto_id: number; valor: number }[];
  /** Boletas de actividades/rifa pagadas con este pago. */
  boletas: number;
  /** Ahorro bloqueado: se ve pero no suma en ninguna parte. */
  bloqueado: boolean;
}

/** Un pago de ahorro bloqueado (no suma), para marcarlo en Control de pagos. */
export interface AhorroBloqueado {
  id: number;
  socio_id: number;
  periodo_id: number | null;
  valor: number;
}

/** Una parte del pago al repartirlo: a quién, de qué mes y cuánto. */
export interface LineaReparto {
  socio_id: number;
  periodo_id: number | null;
  valor: number;
}

export interface Matriz {
  meses: { nombre: string; orden: number }[];
  socios: {
    socio_id: number;
    nombre: string;
    total: number;
    celdas: Record<string, number>;
  }[];
}

export interface Banco {
  banco: string;
  n_movs: number;
  ingresos: number;
  egresos: number;
  ingresos_natillera: number;
}

export interface PeriodoResumen {
  id: number;
  nombre: string;
  orden: number;
  fecha_corte_ahorro: string | null;
  ahorro: number;
  n_pagos: number;
}

export interface Deudor {
  id: number;
  nombre: string;
  prestamo_id: number;
  monto_prestado: number;
  saldo: number;
  intereses_pagados: number;
  fecha_desembolso: string | null;
  /** Préstamo escondido mientras se actualiza (no se cuenta en ninguna parte). */
  oculto?: boolean;
}

export interface Moroso {
  id: number;
  nombre: string;
  cuota_sostenimiento: number;
  ultimo_aporte: string | null;
}

export interface HistorialSocio {
  socio: Socio;
  historial: {
    id: number;
    fecha_pago: string | null;
    concepto: string;
    tipo: "ingreso" | "egreso";
    valor: number;
    periodo: string | null;
    /** Notas del pago; si empiezan por "PENDIENTE REVISAR" se marcan en el estado de cuenta. */
    notas?: string | null;
    /** Ahorro bloqueado: se muestra pero no suma. */
    bloqueado?: boolean;
  }[];
}

export interface Periodo {
  id: number;
  nombre: string;
  orden: number;
  fecha_corte_ahorro: string | null;
  fecha_corte_actividad: string | null;
  estado: "abierto" | "cerrado";
}

export interface Extracto {
  id: number;
  banco: "Bancolombia" | "Nequi";
  fecha: string | null;
  descripcion: string | null;
  monto: number;
  saldo_cuenta: number | null;
  detalle_origen: string | null;
  dependencia: string | null;
  socio_id: number | null;
  socio_nombre: string | null;
  /** Primera transacción unida (compatibilidad con el modo express). */
  transaccion_id: number | null;
  /** Solo en modo Supabase (vw_extracto_estado). */
  estado?: EstadoExtracto;
  valor_conciliado?: number;
  valor_pendiente?: number;
  n_transacciones?: number;
  categoria?: CategoriaBanco | null;
}

/** Un movimiento del banco tal como sale en la descarga de extractos. */
export interface ExtractoDescarga {
  banco: string;
  fecha: string | null;
  descripcion: string | null;
  dependencia: string | null;
  socio_nombre: string | null;
  monto: number;
  saldo_cuenta: number | null;
  estado: EstadoExtracto;
  detalle_origen: string | null;
  categoria: CategoriaBanco | null;
  valor_pendiente: number;
}

/** Un préstamo con todo su historial, para el detallado en Excel. */
export interface PrestamoDetallado {
  prestamo_id: number;
  socio_id: number;
  socio: string;
  /** Socio que recomendó al deudor (préstamos a referidos). */
  responsable: string | null;
  fecha_desembolso: string | null;
  monto_prestado: number;
  /** Tasa mensual guardada (0.05 = 5%). */
  tasa: number | null;
  saldo: number;
  estado: string;
  /** Salida del banco con que se entregó, si está conciliada. */
  banco: { fecha: string | null; descripcion: string | null; monto: number } | null;
  abonos: {
    fecha: string | null;
    intereses: number;
    capital: number;
    /** Pago (transacción) del que sale el abono; se usa para eliminarlo. */
    transaccion_id?: number | null;
    /** El pago está unido a un movimiento del banco. */
    con_banco?: boolean;
  }[];
}

/** Resultado de eliminar un abono o pago de intereses de préstamo. */
export interface ResultadoEliminarPagoPrestamo {
  ok: true;
  eliminado: number;
  concepto: string;
  valor: number;
  prestamos_antes: { id: number; saldo: number; estado: string }[];
  prestamos_despues: { id: number; saldo: number; estado: string }[];
  extractos: number[];
}

/** Un pago unido a un movimiento del banco (lo que muestra su desglose). */
export interface LineaDesgloseExtracto {
  transaccion_id: number;
  concepto: string;
  tipo: "ingreso" | "egreso";
  valor: number;
  fecha_pago: string | null;
  socio_nombre: string | null;
  /** true si el pago venía del Excel: al deshacer solo se suelta, no se borra. */
  del_excel: boolean;
}

export interface ResultadoDeshacerDesglose {
  ok: true;
  /** Pagos creados desde la app que se borraron. */
  borradas: number;
  /** Préstamos que se borraron con su desglose. */
  prestamos: number;
  /** Pagos del Excel que se soltaron pero siguen registrados. */
  conservadas?: number;
  /** Socio que queda en el movimiento después de deshacer. */
  socio_id: number | null;
}

/**
 * pendiente: nada unido · parcial: falta valor · excedido: unido de más ·
 * personal: no es de la natillera · banco: gasto o rendimiento del banco.
 */
export type EstadoExtracto = "pendiente" | "parcial" | "conciliado" | "excedido" | "personal" | "banco";

/** Movimientos que no llevan pago de un socio. */
export type CategoriaBanco = "personal" | "gasto_bancario" | "rendimiento_bancario";

export const NOMBRE_CATEGORIA: Record<CategoriaBanco, string> = {
  personal: "Personal",
  gasto_bancario: "Gasto bancario",
  rendimiento_bancario: "Rendimiento bancario",
};

/** Emparejamiento seguro propuesto por la base (vw_sugerencias_conciliacion). */
export interface SugerenciaConciliacion {
  extracto_id: number;
  fecha: string;
  descripcion: string | null;
  monto: number;
  dependencia: string | null;
  socio_id: number;
  socio_nombre: string;
  transaccion_ids: number[];
  /** Conceptos separados por coma (AHORRO,ACTIVIDADES). */
  conceptos: string;
  fecha_pago: string;
  dias: number;
  confianza: "alta" | "media";
}

export interface ResultadoSugerencias {
  aceptadas: number;
  omitidas: { extracto_id: number; motivo: string }[];
}

/**
 * Propuesta de la IA para un movimiento pendiente: socio y desglose. Solo es
 * una propuesta; se guarda cuando la tesorería la aprueba.
 */
export interface SugerenciaIA {
  extracto_id: number;
  fecha: string;
  descripcion: string | null;
  monto: number;
  dependencia: string | null;
  socio_id: number;
  socio_nombre: string;
  /** Vacío: la IA solo identificó al socio y el desglose se hace a mano. */
  lineas: { concepto: string; valor: number }[];
  confianza: "alta" | "media" | "baja";
  razon: string;
}

export interface SinSugerenciaIA {
  extracto_id: number;
  fecha: string;
  descripcion: string | null;
  monto: number;
  motivo: string;
}

export interface RespuestaSugerenciasIA {
  sugerencias: SugerenciaIA[];
  sin_sugerencia: SinSugerenciaIA[];
  /** Pendientes que quedaron por fuera de este lote. */
  restantes: number;
}

export interface ParamsSugerenciasIA {
  /** Movimientos por lote (1 a 40; 20 si no se indica). */
  limite?: number;
  /** Movimientos ya vistos en esta sesión, para no pedirlos otra vez. */
  excluir_ids?: number[];
  extracto_ids?: number[];
}

export interface ReglaBanco {
  id: number;
  nombre: string;
  patron: string;
  tipo: "ingreso" | "egreso" | "ambos";
  categoria: CategoriaBanco;
  activa: boolean;
}

export interface ExtractosPage {
  total: number;
  limit: number;
  offset: number;
  filas: Extracto[];
}

/** Aprendizaje: por cada número de cuenta visto antes, el socio al que se asignó más veces. */
export interface SugerenciaDependencia {
  dependencia: string;
  socio_id: number;
  socio_nombre: string;
  frecuencia: number;
}

export interface FiltrosExtracto {
  banco?: string;
  origen?: string;
  conciliado?: "true" | "false";
  /** Solo modo Supabase; si viene, manda sobre `conciliado`. */
  estado?: EstadoExtracto;
  desde?: string;
  hasta?: string;
  q?: string;
  socio_id?: number;
  limit?: number;
  offset?: number;
}

export interface Transaccion {
  id: number;
  socio_id: number;
  socio: string;
  concepto: string;
  tipo: "ingreso" | "egreso";
  valor: number;
  fecha_pago: string | null;
  periodo: string | null;
  origen: "excel" | "manual";
}

export interface NuevaTransaccion {
  socio_id: number;
  concepto: string;
  valor: number;
  fecha_pago?: string;
  periodo_id?: number | null;
  notas?: string;
  extracto_id?: number | null;
  /** Abono o intereses: préstamo elegido a mano; si no, el más antiguo con saldo. */
  prestamo_id?: number;
}

/** Préstamo activo de un socio (para elegir a cuál va un abono o intereses). */
export interface PrestamoActivo {
  id: number;
  socio_id: number;
  fecha_desembolso: string | null;
  monto: number;
  saldo: number;
}

export interface LineaDesglose {
  concepto: string;
  valor: number;
  notas?: string;
  /** Pago ya registrado que se une al movimiento en vez de crear otro (solo con banco). */
  transaccion_id?: number;
  /** Periodo propio de la línea (el de su rifa polla o actividad); si no, el del desglose. */
  periodo_id?: number | null;
  /** Socio de la línea cuando el pago es de varios socios; si no, el del desglose. */
  socio_id?: number;
  /** Abono o intereses: préstamo elegido a mano; si no, el más antiguo con saldo. */
  prestamo_id?: number;
}

/** Pago del socio ya registrado que no está unido a ningún movimiento del banco. */
export interface PagoSinBanco {
  id: number;
  concepto: string;
  valor: number;
  fecha_pago: string | null;
}

export interface DesglosePago {
  socio_id: number;
  fecha_pago?: string;
  periodo_id?: number | null;
  notas?: string;
  extracto_id?: number | null;
  lineas: LineaDesglose[];
}

// ---------------- Actividades (rifas, bazares) ----------------

export interface ActividadResumen {
  id: number;
  nombre: string;
  tipo: "rifa" | "rifa_polla" | "bazar" | "otra";
  descripcion: string | null;
  fecha_evento: string | null;
  valor_boleta: number;
  total_boletas: number | null;
  premios: Record<string, unknown>;
  estado: "activa" | "cerrada" | "cancelada";
  notas: string | null;
  boletas_asignadas: number;
  boletas_pagadas: number;
  boletas_pendientes: number;
  participantes: number;
  recaudado: number;
  por_cobrar: number;
  /** Solo modo Supabase (vw_actividades_resumen). */
  premios_pagados?: number;
  ganadoras?: number;
  premios_por_pagar?: number;
}

/**
 * La rifa polla mensual es un rubro aparte de las actividades. Se reconoce por
 * su tipo o, mientras no se corra supabase-premios.sql, por el nombre.
 */
export function esRifaPolla(a: Pick<ActividadResumen, "tipo" | "nombre">): boolean {
  return a.tipo === "rifa_polla" || /^rifa polla\b/i.test(a.nombre.trim());
}

export interface ActividadBoleta {
  id: number;
  actividad_id: number;
  numero: string;
  socio_id: number | null;
  socio_nombre: string | null;
  nombre_externo: string | null;
  pagada: boolean;
  fecha_pago: string | null;
  transaccion_id: number | null;
  es_ganadora: boolean;
  premio_tipo: "mayor" | "segundo" | null;
  notas: string | null;
  /** Pago del premio (solo modo Supabase): la transacción PREMIO y su fecha. */
  premio_transaccion_id?: number | null;
  premio_valor?: number | null;
  premio_fecha?: string | null;
  /** Lo que el ganador abonó con el premio (ahorro, capital, intereses). */
  premio_abonos?: { concepto: string; valor: number }[];
}

/** Destinos a los que el ganador puede abonar su premio. */
export type ConceptoAbonoPremio = "AHORRO" | "ABONO_PRESTAMO" | "INTERESES_PRESTAMO";

/** Resultado de registrar un desglose: las transacciones creadas, con su concepto. */
export interface ResultadoDesglose {
  ids: number[];
  extracto_id: number | null;
  total: number;
  /** Solo modo Supabase. */
  /** indice: posición, en `lineas`, de la línea de la que salió cada transacción. */
  creadas?: { id: number; concepto: string; valor: number; socio_id: number; indice?: number }[];
}

/** Aporte (Rifa chance o Actividades) que se une como boleta pagada a una actividad. */
export interface AporteActividad {
  actividad_id: number;
  socio_id: number;
  transaccion_id: number;
  valor: number;
  fecha: string | null;
}

/** Pago del premio de una boleta ganadora: con salida del banco o en efectivo. */
export interface PagoPremio {
  boleta_id: number;
  valor: number;
  fecha: string;
  /** Salida del banco con que se entregó; null = efectivo o nada entregado. */
  extracto_id: number | null;
  /** Lo que el ganador decidió abonar; el resto se le entrega. */
  aplicar: { concepto: ConceptoAbonoPremio; valor: number }[];
  /** Periodo de los abonos (para que el ahorro cuente en ese mes). */
  periodo_id: number | null;
}

export interface ActividadDetalle {
  actividad: ActividadResumen;
  boletas: ActividadBoleta[];
}

export interface ActividadPatch {
  nombre?: string;
  tipo?: "rifa" | "rifa_polla" | "bazar" | "otra";
  descripcion?: string | null;
  fecha_evento?: string | null;
  valor_boleta?: number;
  estado?: "activa" | "cerrada" | "cancelada";
  notas?: string | null;
  premios?: Record<string, unknown>;
}

const apiHttp = {
  resumen: () => get<Resumen>("/api/resumen"),
  // El backend local no tiene vistas del panel: se arma con lo que ya expone.
  panel: async (): Promise<Panel> => {
    const [r, periodos] = await Promise.all([
      get<Resumen>("/api/resumen"),
      get<PeriodoResumen[]>("/api/ahorros-por-periodo"),
    ]);
    return {
      financiero: {
        socios_activos: r.socios_activos,
        ahorro: r.ahorros,
        actividades: r.actividades,
        rifa: r.rifa,
        intereses: r.intereses,
        multas: r.multas,
        prestamos_desembolsados: r.prestamos_desembolsados,
        abonos_prestamos: r.abonos_prestamos,
        ingresos: r.total_aportado,
        egresos: r.prestamos_desembolsados,
        cartera: r.deuda_pendiente,
        caja_libros: r.total_aportado - r.prestamos_desembolsados,
        rendimientos: r.utilidad_ciclo,
        saldo_banco: null,
        fecha_saldo_banco: null,
        ultimo_pago: null,
      },
      ahorroPeriodos: periodos.map((p) => ({ ...p, socios_pagaron: p.n_pagos })),
      conciliacion: [],
    };
  },
  // El backend local no tiene este endpoint: se arma desde /api/resumen.
  totalesGenerales: async (): Promise<TotalesGenerales> => {
    const r = await get<Resumen>("/api/resumen");
    return {
      socios_activos: r.socios_activos,
      total_ahorrado: r.ahorros,
      total_actividades: r.actividades + r.rifa,
      intereses_cobrados: r.intereses,
      capital_prestado: r.deuda_pendiente,
      fondo_disponible: r.total_aportado - r.prestamos_desembolsados,
      ultimo_movimiento: null,
    };
  },
  socios: () => get<Socio[]>("/api/socios"),
  socioById: (id: number) => get<HistorialSocio>(`/api/socios/${id}`),
  matrizAhorro: () => get<Matriz>("/api/matriz-ahorro"),
  matrizActividades: () => get<Matriz>("/api/matriz-actividades"),
  matrizConcepto: (_concepto: ConceptoMatriz): Promise<Matriz> => soloNube(),
  pagosDeCelda: (_socioId: number, _concepto: string, _periodoId: number): Promise<PagoCelda[]> => soloNube(),
  repartirPago: (_id: number, _lineas: LineaReparto[]): Promise<{ ok: true; transacciones: number[] }> => soloNube(),
  eliminarPagoPrestamo: (_transaccionId: number, _motivo?: string): Promise<ResultadoEliminarPagoPrestamo> => soloNube(),
  matrizInteresesPendientes: (): Promise<Matriz> => soloNube(),
  interesesPendientesPorSocio: (): Promise<Map<number, number>> => soloNube(),
  cuadreCaja: (): Promise<CuadreCaja> => soloNube(),
  sociosListos: (): Promise<Set<number> | null> => soloNube(),
  marcarListo: (_socioId: number, _listo: boolean): Promise<{ ok: true }> => soloNube(),
  /** Socios que aceptaron su liquidación (id → fecha); null si falta el SQL. */
  liquidacionesAceptadas: (): Promise<Map<number, string> | null> => soloNube(),
  marcarLiquidacionAceptada: (_socioId: number, _aceptada: boolean): Promise<{ ok: true }> => soloNube(),
  /** Socios a los que ya se les pagó la liquidación; null si falta el SQL. */
  liquidacionesPagadas: (): Promise<Set<number> | null> => soloNube(),
  marcarLiquidacionPagada: (_socioId: number, _pagada: boolean): Promise<{ ok: true }> => soloNube(),
  /** Lo contado en caja (banco y efectivo); null si aún no se ha guardado. */
  cajaContada: (): Promise<CajaContada> => soloNube(),
  guardarCaja: (_clave: "caja_banco" | "caja_efectivo", _valor: number, _descripcion?: string): Promise<{ ok: true }> => soloNube(),
  rubrosLiquidacion: (_socioId: number, _sin: RubroLiquidacion[]): Promise<{ ok: true }> => soloNube(),
  /** Ajusta a mano una utilidad del socio (null = vuelve a lo calculado). */
  ajustarUtilidad: (_socioId: number, _rubro: RubroAjustable, _valor: number | null, _motivo?: string): Promise<{ ok: true }> =>
    soloNube(),
  liquidaDesde: (_socioId: number, _periodoId: number | null): Promise<{ ok: true }> => soloNube(),
  interesesPendientesDeCelda: (_socioId: number, _periodoId: number): Promise<InteresPendiente[]> => soloNube(),
  crearInteresPendiente: (_d: {
    socio_id: number;
    periodo_id: number;
    valor: number;
    prestamo_id?: number | null;
    notas?: string;
  }): Promise<{ id: number }> => soloNube(),
  marcarInteresPendiente: (_id: number, _estado: "pendiente" | "pagado"): Promise<{ ok: true }> => soloNube(),
  borrarInteresPendiente: (_id: number): Promise<{ ok: true }> => soloNube(),
  matrizDeudaActividades: (): Promise<Matriz> => soloNube(),
  cargosActividadDeCelda: (_socioId: number, _periodoId: number): Promise<CargoActividad[]> => soloNube(),
  crearCargoActividad: (_d: { socio_id: number; periodo_id: number; valor: number; descripcion?: string }): Promise<{ id: number }> =>
    soloNube(),
  marcarCargoActividad: (_id: number, _estado: "pendiente" | "pagada"): Promise<{ ok: true }> => soloNube(),
  borrarCargoActividad: (_id: number): Promise<{ ok: true }> => soloNube(),
  ahorrosBloqueados: (): Promise<AhorroBloqueado[]> => soloNube(),
  prestamosActivos: (_ids: number[]): Promise<PrestamoActivo[]> => soloNube(),
  ocultarPrestamosSocio: (_socioId: number, _oculto: boolean): Promise<{ prestamos: number }> => soloNube(),
  corregirMontoPrestamo: (_prestamoId: number, _monto: number, _motivo?: string): Promise<ResultadoCorregirPrestamo> =>
    soloNube(),
  movimientosParaDuplicados: (): Promise<MovimientoBanco[]> => soloNube(),
  borrarDuplicadosBanco: (_ids: number[]): Promise<{ borrados: number[]; omitidos: { id: number; motivo: string }[] }> =>
    soloNube(),
  bloquearAhorro: (
    _socioId: number,
    _ids: number[] | null,
    _bloquear: boolean,
  ): Promise<{ ok: true; cambiados: number; valor: number }> => soloNube(),
  validacionMensual: (_socioId: number | null): Promise<ValidacionMensual> => soloNube(),
  marcasValidacion: (_socioId: number): Promise<MarcaValidacion[]> => soloNube(),
  historialRegistrado: (_socioId: number): Promise<HistorialRegistrado> => soloNube(),
  eliminarSocio: (_socioId: number): Promise<{ ok: true }> => soloNube(),
  ahorroDeSocio: (_socioId: number): Promise<AhorroSocio> => soloNube(),
  retirarSocio: (_socioId: number): Promise<ResultadoRetiro> => soloNube(),
  cambiarEstadoSocio: (_socioId: number, _estado: "activo" | "inactivo"): Promise<{ ok: true }> => soloNube(),
  marcarValidacion: (_socioId: number, _marca: MarcaValidacion, _marcar: boolean): Promise<{ ok: true }> =>
    soloNube(),
  matrizPrestamos: (_conOcultos?: boolean) => get<MatrizPrestamos>("/api/matriz-prestamos"),
  moraIntereses: (detalle = false) =>
    get<MoraReporte>(`/api/mora-intereses${detalle ? "?detalle=true" : ""}`),
  moraAhorros: (detalle = false) =>
    get<MoraAhorroReporte>(`/api/mora-ahorros${detalle ? "?detalle=true" : ""}`),
  liquidacion: () => get<Liquidacion[]>("/api/liquidacion"),
  bancos: () => get<Banco[]>("/api/bancos"),
  ahorrosPorPeriodo: () => get<PeriodoResumen[]>("/api/ahorros-por-periodo"),
  deudores: (_conOcultos?: boolean) => get<Deudor[]>("/api/deudores"),
  morosos: (dias = 60) => get<Moroso[]>(`/api/morosos?dias=${dias}`),
  health: () => get<{ ok: boolean; db: string }>("/api/health"),

  periodos: () => get<Periodo[]>("/api/periodos"),
  extractos: (filtros: FiltrosExtracto = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(filtros)) {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    }
    const query = qs.toString();
    return get<ExtractosPage>(`/api/extractos${query ? "?" + query : ""}`);
  },
  vincularExtracto: (id: number, transaccion_id: number | null) =>
    post<{ ok: true }>(`/api/extractos/${id}/vincular`, { transaccion_id }),
  marcarOrigenExtracto: (id: number, detalle_origen: string | null) =>
    post<{ ok: true }>(`/api/extractos/${id}/origen`, { detalle_origen }),
  asignarSocioExtracto: (id: number, socio_id: number | null) =>
    post<{ ok: true }>(`/api/extractos/${id}/socio`, { socio_id }),
  sugerenciasDependencia: () =>
    get<{ sugerencias: SugerenciaDependencia[] }>("/api/extractos/sugerencias/dependencia"),
  crearTransaccion: (t: NuevaTransaccion) =>
    post<{ id: number; socio_id: number; concepto: string; tipo: string; valor: number }>(
      "/api/transacciones",
      t,
    ),
  crearDesglose: (d: DesglosePago) =>
    post<ResultadoDesglose>("/api/transacciones/desglose", d),
  // Boleta de un aporte en la rifa polla o actividad del mes: solo con Supabase.
  vincularAporteActividad: (_a: AporteActividad): Promise<{ ok: true }> => soloNube(),
  pagosSinBanco: (_socioId: number, _fecha: string): Promise<PagoSinBanco[]> => soloNube(),
  crearMovimientoBanco: (m: {
    banco: string;
    fecha: string;
    descripcion?: string;
    monto: number;
    saldo_cuenta?: number | null;
    detalle_origen?: string | null;
    socio_id?: number | null;
    dependencia?: string | null;
  }) => post<{ creado: boolean; id?: number; id_existente?: number }>("/api/extractos", m),
  importarExtracto: (banco: string, movimientos: unknown[]) =>
    post<{
      insertados: number;
      duplicados: number;
      clasificados?: number;
      errores: { fila: number; motivo: string }[];
    }>("/api/extractos/importar", { banco, movimientos }),

  // Préstamos a referidos: solo con Supabase.
  prestamosReferidos: (): Promise<PrestamoReferido[]> => soloNube(),
  referidos: (): Promise<Referido[]> => soloNube(),
  crearReferido: (_r: { nombre: string; identificacion?: string; telefono?: string; referido_por: number }): Promise<{ id: number }> =>
    soloNube(),
  tasasPrestamo: (): Promise<TasasPrestamo> => soloNube(),
  guardarTasa: (_tipo: "socios" | "referidos", _valor: number): Promise<{ ok: true }> => soloNube(),
  crearPrestamo: (_p: {
    socio_id: number;
    monto: number;
    fecha: string;
    intereses_descontados?: number;
    notas?: string;
    /** Mes en que aparece en Control de pagos (el préstamo y sus intereses descontados). */
    periodo_id?: number | null;
  }): Promise<{ ok: true; prestamo_id: number; entregado: number }> => soloNube(),
  egresosPendientes: (): Promise<Extracto[]> => soloNube(),

  // Conciliación fase 2: solo existe con Supabase (vistas y funciones en la base).
  sugerenciasConciliacion: (): Promise<SugerenciaConciliacion[]> => soloNube(),
  desgloseExtracto: (_id: number): Promise<LineaDesgloseExtracto[]> => soloNube(),
  detalladoPrestamos: (_socioId?: number | null): Promise<PrestamoDetallado[]> => soloNube(),
  extractosRango: (_desde: string, _hasta: string): Promise<ExtractoDescarga[]> => soloNube(),
  deshacerDesglose: (_id: number): Promise<ResultadoDeshacerDesglose> => soloNube(),
  aceptarSugerencias: (_ids: number[]): Promise<ResultadoSugerencias> => soloNube(),
  sugerirDesgloseIA: (_p?: ParamsSugerenciasIA): Promise<RespuestaSugerenciasIA> => soloNube(),
  categorizarExtractos: (_ids: number[], _categoria: CategoriaBanco | null): Promise<{ actualizados: number }> =>
    soloNube(),
  aplicarReglas: (): Promise<number> => soloNube(),
  reglasBanco: (): Promise<ReglaBanco[]> => soloNube(),
  guardarRegla: (_r: Omit<ReglaBanco, "id" | "activa">): Promise<ReglaBanco> => soloNube(),
  cambiarRegla: (_id: number, _patch: Partial<Pick<ReglaBanco, "activa">>): Promise<{ ok: true }> => soloNube(),
  contarExtractosRango: (desde: string, hasta: string, banco?: string | null) => {
    const qs = new URLSearchParams({ desde, hasta });
    if (banco) qs.set("banco", banco);
    return get<{ total: number; con_transaccion: number }>(`/api/extractos/contar?${qs}`);
  },
  borrarExtractosRango: (desde: string, hasta: string, banco?: string | null) => {
    const qs = new URLSearchParams({ desde, hasta });
    if (banco) qs.set("banco", banco);
    return del<{ borrados: number }>(`/api/extractos?${qs}`);
  },
  simularLiquidacion: (params: SimuladorParams) =>
    post<SimuladorResultado>("/api/liquidacion/simular", params),
  eliminarTransaccion: (id: number) => del<{ ok: true }>(`/api/transacciones/${id}`),
  buscarTransacciones: (params: {
    socio_id?: number;
    concepto?: string;
    desde?: string;
    hasta?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    }
    const query = qs.toString();
    return get<Transaccion[]>(`/api/transacciones${query ? "?" + query : ""}`);
  },

  // Módulo Actividades
  listarActividades: () => get<ActividadResumen[]>("/api/actividades"),
  actividadDetalle: (id: number) => get<ActividadDetalle>(`/api/actividades/${id}`),
  actualizarActividad: (id: number, patch: ActividadPatch) =>
    post<{ ok: true }>(`/api/actividades/${id}`, patch),
  marcarBoletaPagada: (id: number, pagada: boolean) =>
    post<{ ok: true }>(`/api/actividades/boletas/${id}/pagada`, { pagada }),
  marcarBoletaGanadora: (id: number, premio: "mayor" | "segundo" | null) =>
    post<{ ok: true }>(`/api/actividades/boletas/${id}/ganadora`, { premio }),
  // Pago de premios: solo existe con Supabase (concepto PREMIO y sus funciones).
  pagarPremio: (_p: PagoPremio): Promise<{ ok: true }> => soloNube(),
  anularPremio: (_boletaId: number): Promise<{ ok: true }> => soloNube(),
};

// Selector de origen de datos según VITE_NAT_DATA_SOURCE.
// Import dinámico para no cargar el cliente Supabase cuando no se usa.
const source = (import.meta.env.VITE_NAT_DATA_SOURCE as string | undefined) ?? "express";
/** true cuando la app lee de Supabase: entonces hay login por cédula + PIN y permisos por socio. */
export const USA_SUPABASE = source === "supabase";

async function loadSupabaseApi() {
  const mod = await import("./apiSupabase");
  return mod.apiSupabase;
}

// Proxy que reenvía cada llamada a la implementación elegida.
// Con source="express" es sincrónico; con "supabase" espera al módulo lazy.
type ApiShape = typeof apiHttp;
let apiSupabaseCache: ApiShape | null = null;

export const api: ApiShape = new Proxy({} as ApiShape, {
  get(_target, prop: string) {
    if (source !== "supabase") return (apiHttp as any)[prop];
    return async (...args: unknown[]) => {
      if (!apiSupabaseCache) apiSupabaseCache = (await loadSupabaseApi()) as unknown as ApiShape;
      return (apiSupabaseCache as any)[prop](...args);
    };
  },
});
