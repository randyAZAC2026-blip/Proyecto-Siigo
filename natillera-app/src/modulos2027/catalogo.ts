/**
 * Natillera 2027 — catálogo de módulos (EN CONSTRUCCIÓN).
 * Diseño completo en natillera-app/docs/ESTRUCTURA-2027.md. Ningún módulo
 * está activo: solo se muestra este plan si VITE_NAT_2027=1.
 */

/** La pantalla del plan 2027 solo aparece con VITE_NAT_2027=1 (apagado por defecto). */
export const PLAN_2027_VISIBLE = (import.meta.env.VITE_NAT_2027 as string | undefined) === "1";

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
    descripcion: "Ahorro del año, prestado, utilidades, caja (banco + efectivo) y alertas: mora, extracto sin cargar, mes sin cerrar.",
    reemplaza: "Panel",
    fase: 1,
  },
  {
    clave: "banco",
    nombre: "Banco y conciliación",
    grupo: "Operación",
    estado: "en_construccion",
    descripcion: "Extracto con huella única por movimiento, reglas por cuenta de origen y sugerencia IA de socio y concepto; la persona siempre confirma.",
    corrige: "Movimientos cargados dos veces y transferencias asignadas al socio equivocado.",
    reemplaza: "Banco",
    fase: 1,
  },
  {
    clave: "caja",
    nombre: "Caja (efectivo)",
    grupo: "Operación",
    estado: "diseno",
    descripcion: "Efectivo por custodio, entregas y consignaciones entre custodios y el banco, y arqueo.",
    corrige: "Efectivo sin dueño y valores digitados a mano en el cuadre.",
    fase: 1,
  },
  {
    clave: "aportes",
    nombre: "Aportes",
    grupo: "Operación",
    estado: "en_construccion",
    descripcion: "Ahorro y rifa chance del mes por socio; los comprobantes que sube el socio quedan pendientes de validar.",
    reemplaza: "Control de pagos",
    fase: 1,
  },
  {
    clave: "prestamos",
    nombre: "Préstamos",
    grupo: "Operación",
    estado: "en_construccion",
    descripcion: "Solicitud → aprobación → desembolso → cuotas → abonos. Intereses causados cada mes sobre el saldo; cada abono va a un préstamo explícito.",
    corrige: "Préstamos fantasma de $0, abonos al préstamo equivocado y abonos con fecha anterior al desembolso.",
    reemplaza: "Préstamos",
    fase: 1,
  },
  {
    clave: "referidos",
    nombre: "Referidos",
    grupo: "Operación",
    estado: "diseno",
    descripcion: "Préstamos a terceros con socio responsable y tasa de referido.",
    reemplaza: "Referidos",
    fase: 2,
  },
  {
    clave: "actividades",
    nombre: "Actividades y rifa polla",
    grupo: "Operación",
    estado: "diseno",
    descripcion: "Evento, boletas por socio, premios y utilidad por boleta; las boletas sin pagar quedan como deuda del socio.",
    corrige: "Deudas de actividades escritas a mano.",
    reemplaza: "Actividades / Rifa polla",
    fase: 2,
  },
  {
    clave: "multas",
    nombre: "Multas",
    grupo: "Operación",
    estado: "diseno",
    descripcion: "Mora automática según las reglas del ciclo, con exoneración justificada.",
    corrige: "Multas pendientes digitadas y reglas cambiando en la marcha.",
    fase: 2,
  },
  {
    clave: "cierre-mes",
    nombre: "Cierre mensual",
    grupo: "Cierre",
    estado: "diseno",
    descripcion: "Checklist (extracto cargado, sin pendientes, efectivo contado, intereses causados) y bloqueo del mes cerrado.",
    fase: 3,
  },
  {
    clave: "cuadre",
    nombre: "Cuadre de caja automático",
    grupo: "Cierre",
    estado: "diseno",
    descripcion: "Sale del libro: banco según extracto, efectivo por custodio, por cobrar y por pagar.",
    reemplaza: "Cuadre de caja",
    fase: 2,
  },
  {
    clave: "liquidacion",
    nombre: "Liquidación del ciclo",
    grupo: "Cierre",
    estado: "diseno",
    descripcion: "Simulación en vivo, liquidación definitiva congelada, aceptación del socio, pago real (egreso) y recibo PDF.",
    corrige: "El pago de la liquidación era solo una marca.",
    reemplaza: "Liquidación / Simulador",
    fase: 3,
  },
  {
    clave: "contador",
    nombre: "Contador y digitador",
    grupo: "Cierre",
    estado: "diseno",
    descripcion: "Cuentas propias de contador (80 % de la administración) y digitador (20 %), con su pago registrado. Multas y utilidades sin derecho: según la regla del ciclo (en 2026 el contador las donó a la natillera).",
    fase: 3,
  },
  {
    clave: "socios",
    nombre: "Socios",
    grupo: "Socios",
    estado: "diseno",
    descripcion: "Alta con fecha de ingreso (utilidades desde ahí), derechos por rubro, tipos claros (socio, referido, cuenta interna) y retiro con liquidación parcial.",
    corrige: "Cuentas internas mezcladas con socios.",
    reemplaza: "Socios y aportes",
    fase: 1,
  },
  {
    clave: "portal-socio",
    nombre: "Portal del socio",
    grupo: "Socios",
    estado: "diseno",
    descripcion: "Ahorros, préstamos, liquidación proyectada, solicitar préstamo y subir comprobante de pago.",
    reemplaza: "Mi natillera",
    fase: 3,
  },
  {
    clave: "reglas",
    nombre: "Reglas del ciclo",
    grupo: "Configuración",
    estado: "en_construccion",
    descripcion: "Cuota de ahorro, tasas (5 % socios, 10 % referidos), administración, destino de multas, reparto de utilidades, corte y mora.",
    corrige: "Reglas metidas dentro de la vista de liquidación.",
    fase: 1,
  },
  {
    clave: "usuarios",
    nombre: "Usuarios y roles",
    grupo: "Configuración",
    estado: "diseno",
    descripcion: "Tesorería, contador, auditor y socio; PIN con cambio obligatorio.",
    fase: 2,
  },
  {
    clave: "auditoria",
    nombre: "Auditoría",
    grupo: "Configuración",
    estado: "diseno",
    descripcion: "Historial de cambios con quién, cuándo y por qué; los borrados son anulaciones.",
    fase: 2,
  },
];
