/**
 * Natillera 2027 — catálogo de módulos (EN CONSTRUCCIÓN).
 * Diseño completo en natillera-app/docs/ESTRUCTURA-2027.md. Ningún módulo
 * está activo: solo se muestra este plan si VITE_NAT_2027=1.
 */

/** La pantalla del plan 2027 solo aparece con VITE_NAT_2027=1 (apagado por defecto). */
export const PLAN_2027_VISIBLE =
  (import.meta.env.VITE_NAT_2027 as string | undefined) === "1";

export type EstadoModulo2027 = "en_construccion" | "diseno";

export interface Modulo2027 {
  clave: string;
  nombre: string;
  grupo: "Inicio" | "Operación" | "Cierre" | "Socios" | "Configuración";
  estado: EstadoModulo2027;
  /** Qué hace. */
  descripcion: string;
  /** Qué problema de 2026 corrige. */
  corrige?: string;
  /** Módulo de 2026 que reemplaza o mejora. */
  reemplaza?: string;
  /** Orden de arranque (1 = primero). */
  fase: 1 | 2 | 3;
}

export const MODULOS_2027: Modulo2027[] = [
  {
    clave: "panel-ciclo",
    nombre: "Panel del ciclo",
    grupo: "Inicio",
    estado: "diseno",
    descripcion:
      "Ahorro del año, prestado, utilidades, saldo del banco y alertas: mora, extracto sin cargar, mes sin cerrar.",
    reemplaza: "Panel",
    fase: 1,
  },
  {
    clave: "banco",
    nombre: "Banco y conciliación",
    grupo: "Operación",
    estado: "en_construccion",
    descripcion:
      "Única caja de la natillera (nada en efectivo): todo entra y sale por la cuenta bancaria. Extracto con huella única por movimiento, reglas por cuenta de origen y sugerencia IA de socio y concepto; la persona siempre confirma. Arranca con lo aprendido en 2026: qué socio consigna desde cada cuenta y qué suele pagar.",
    corrige:
      "Efectivo sin soporte, movimientos cargados dos veces y transferencias asignadas al socio equivocado.",
    reemplaza: "Banco",
    fase: 1,
  },
  {
    clave: "aportes",
    nombre: "Aportes",
    grupo: "Operación",
    estado: "en_construccion",
    descripcion:
      "El socio entra debiendo su ahorro del año: al ingresar se generan sus cuotas fijas mensuales. Cada pago abona a la cuota más antigua; la vencida es deuda y causa mora; con 3 cuotas vencidas seguidas el socio queda retirado. Rifa polla de $10.000 al mes. Los comprobantes que sube el socio quedan pendientes de validar.",
    reemplaza: "Control de pagos",
    fase: 1,
  },
  {
    clave: "prestamos",
    nombre: "Préstamos",
    grupo: "Operación",
    estado: "en_construccion",
    descripcion:
      "Solicitud → aprobación → desembolso → cuotas → abonos. Tope: lo que debe en préstamos no supera 4 veces su ahorro pagado. Intereses causados cada mes sobre el saldo; cada abono va a un préstamo explícito. Cada socio presta de su propio ahorro a quien consiga (socio o referido), solo o unido con otros; los intereses son solo de quien presta, según lo que puso cada uno, y no se reparten entre todos.",
    corrige:
      "Préstamos fantasma de $0, abonos al préstamo equivocado y abonos con fecha anterior al desembolso.",
    reemplaza: "Préstamos",
    fase: 1,
  },
  {
    clave: "referidos",
    nombre: "Referidos",
    grupo: "Operación",
    estado: "diseno",
    descripcion:
      "Préstamos a terceros con socio responsable y tasa de referido.",
    reemplaza: "Referidos",
    fase: 2,
  },
  {
    clave: "actividades",
    nombre: "Actividades y rifa polla",
    grupo: "Operación",
    estado: "diseno",
    descripcion:
      "Evento, boletas por socio, premios y utilidad por boleta; las boletas sin pagar quedan como deuda del socio.",
    corrige: "Deudas de actividades escritas a mano.",
    reemplaza: "Actividades / Rifa polla",
    fase: 2,
  },
  {
    clave: "multas",
    nombre: "Multas",
    grupo: "Operación",
    estado: "diseno",
    descripcion:
      "Mora automática de $1.000 por día de atraso desde el día 5, solo sobre el ahorro y los intereses de préstamo (la rifa no causa mora), con exoneración justificada. Las multas pagadas son utilidad de los socios: se reparten según el ahorro.",
    corrige: "Multas pendientes digitadas y reglas cambiando en la marcha.",
    fase: 2,
  },
  {
    clave: "cierre-mes",
    nombre: "Cierre mensual",
    grupo: "Cierre",
    estado: "diseno",
    descripcion:
      "Checklist (extracto cargado, sin movimientos del banco sin asignar, intereses causados) y bloqueo del mes cerrado.",
    fase: 3,
  },
  {
    clave: "cuadre",
    nombre: "Cuadre de caja automático",
    grupo: "Cierre",
    estado: "diseno",
    descripcion:
      "Sale del libro: saldo del banco según el extracto contra lo registrado, por cobrar y por pagar.",
    reemplaza: "Cuadre de caja",
    fase: 2,
  },
  {
    clave: "liquidacion",
    nombre: "Liquidación del ciclo",
    grupo: "Cierre",
    estado: "diseno",
    descripcion:
      "Simulación en vivo, liquidación definitiva congelada, aceptación del socio, pago real (egreso) y recibo PDF.",
    corrige: "El pago de la liquidación era solo una marca.",
    reemplaza: "Liquidación / Simulador",
    fase: 3,
  },
  {
    clave: "fondo-fin-de-ano",
    nombre: "Fondo de fin de año",
    grupo: "Cierre",
    estado: "diseno",
    descripcion:
      "En 2027 no hay contador ni digitador: solo se cobra la administración ($100.000 por socio activo, descontada en la liquidación) y va a un fondo para el espacio de fin de año 2027, con sus gastos registrados por transferencia.",
    corrige:
      "Administración repartida entre personas y sin control de en qué se gastaba.",
    fase: 3,
  },
  {
    clave: "socios",
    nombre: "Socios",
    grupo: "Socios",
    estado: "diseno",
    descripcion:
      "Alta con fecha de ingreso y compromiso de ahorro del año (cuota fija × meses), derechos por rubro, tipos claros (socio, referido, cuenta interna) y retiro con liquidación parcial.",
    corrige: "Cuentas internas mezcladas con socios y ahorro sin compromiso.",
    reemplaza: "Socios y aportes",
    fase: 1,
  },
  {
    clave: "portal-socio",
    nombre: "Portal del socio",
    grupo: "Socios",
    estado: "diseno",
    descripcion:
      "Ahorros, préstamos, liquidación proyectada, solicitar préstamo y subir comprobante de pago.",
    reemplaza: "Mi natillera",
    fase: 3,
  },
  {
    clave: "reglas",
    nombre: "Reglas del ciclo",
    grupo: "Configuración",
    estado: "en_construccion",
    descripcion:
      "Ahorro fijo mensual por socio (mínimo $50.000, en múltiplos de $50.000), rifa polla de $10.000, tasas (5 % socios, 10 % referidos), administración ($100.000 por socio, para el fondo de fin de año), multas y utilidades sin derecho como utilidad de los socios, intereses para los socios que prestan (según su porcentaje), reparto de utilidades, corte el día 5 y mora.",
    corrige: "Reglas metidas dentro de la vista de liquidación.",
    fase: 1,
  },
  {
    clave: "usuarios",
    nombre: "Usuarios y roles",
    grupo: "Configuración",
    estado: "diseno",
    descripcion: "Tesorería, auditor y socio; PIN con cambio obligatorio.",
    fase: 2,
  },
  {
    clave: "auditoria",
    nombre: "Auditoría",
    grupo: "Configuración",
    estado: "diseno",
    descripcion:
      "Historial de cambios con quién, cuándo y por qué; los borrados son anulaciones.",
    fase: 2,
  },
];
