import {
  Calculator,
  Construction,
  CheckCircle2,
  LayoutGrid,
  FileText,
  HandCoins,
  HardDrive,
  Home,
  Landmark,
  PiggyBank,
  Receipt,
  ReceiptText,
  Scale,
  Sparkles,
  Ticket,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { PLAN_2027_VISIBLE } from "@/modulos2027/catalogo";

export type Vista =
  | "dashboard"
  | "informes"
  | "socios"
  | "estado"
  | "control"
  | "mora-ahorros"
  | "prestamos"
  | "referidos"
  | "mora-intereses"
  | "liquidacion"
  | "liquidacion-prestamos"
  | "cuadre"
  | "simulador"
  | "banco"
  | "actividades"
  | "rifa-polla"
  | "local"
  | "plan-2027"
  // Vistas del socio (solo lo suyo)
  | "mi-inicio"
  | "mis-ahorros"
  | "mis-prestamos"
  | "mi-liquidacion";

export interface Modulo {
  key: Vista;
  label: string;
  /** Nombre corto para la barra inferior del celular. */
  corto?: string;
  Icon: typeof Home;
}

export interface Grupo {
  titulo: string;
  items: Modulo[];
}

// Operación = donde se registra y se concilia. Informes = solo lectura,
// todos con el mismo formato (InformeLayout): totales, Excel e impresión.
export const GRUPOS_ADMIN: Grupo[] = [
  {
    titulo: "Inicio",
    items: [{ key: "dashboard", label: "Panel", corto: "Inicio", Icon: Home }],
  },
  {
    titulo: "Operación",
    items: [
      { key: "banco", label: "Banco", Icon: Landmark },
      { key: "control", label: "Control de pagos", Icon: CheckCircle2 },
      { key: "prestamos", label: "Préstamos", Icon: HandCoins },
      { key: "referidos", label: "Referidos", Icon: UserPlus },
      { key: "rifa-polla", label: "Rifa polla", corto: "Rifa polla", Icon: Ticket },
      { key: "actividades", label: "Actividades", corto: "Actividades", Icon: Sparkles },
    ],
  },
  {
    titulo: "Informes",
    items: [
      { key: "informes", label: "Todos los informes", corto: "Informes", Icon: LayoutGrid },
      { key: "socios", label: "Socios y aportes", Icon: Users },
      { key: "estado", label: "Estado de cuenta", Icon: FileText },
      { key: "liquidacion", label: "Liquidación", Icon: Wallet },
      { key: "liquidacion-prestamos", label: "Liquidación de préstamos", corto: "Liq. préstamos", Icon: ReceiptText },
      { key: "cuadre", label: "Cuadre de caja", corto: "Cuadre", Icon: Scale },
      { key: "simulador", label: "Simulador de cierre", Icon: Calculator },
    ],
  },
  {
    titulo: "Otros",
    items: [
      { key: "local", label: "Local (offline)", Icon: HardDrive },
      // Natillera 2027: en construcción, oculto salvo VITE_NAT_2027=1.
      ...(PLAN_2027_VISIBLE ? [{ key: "plan-2027" as const, label: "Estructura 2027", corto: "2027", Icon: Construction }] : []),
    ],
  },
];

export const GRUPOS_SOCIO: Grupo[] = [
  {
    titulo: "Mi natillera",
    items: [
      { key: "mi-inicio", label: "Inicio", Icon: Home },
      { key: "mis-ahorros", label: "Mis ahorros", corto: "Ahorros", Icon: PiggyBank },
      { key: "mis-prestamos", label: "Mis préstamos", corto: "Préstamos", Icon: HandCoins },
      { key: "mi-liquidacion", label: "Mi liquidación", corto: "Liquidación", Icon: Receipt },
    ],
  },
];

const todos = (grupos: Grupo[]) => grupos.flatMap((g) => g.items);
const buscar = (grupos: Grupo[], keys: Vista[]) =>
  keys.map((k) => todos(grupos).find((m) => m.key === k)!);

/** Pestañas fijas de la barra inferior; el resto del admin va en "Más". */
export const PESTANAS_ADMIN = buscar(GRUPOS_ADMIN, ["dashboard", "banco", "informes", "prestamos"]);
export const MAS_ADMIN = todos(GRUPOS_ADMIN).filter((m) => !PESTANAS_ADMIN.includes(m));
export const PESTANAS_SOCIO = todos(GRUPOS_SOCIO);
