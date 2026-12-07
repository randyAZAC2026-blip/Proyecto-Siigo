import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  acumularMatriz,
  celdaPendiente,
  hojaControl,
  partirMonto,
  totalConcepto,
  totalFila,
  totalMes,
  unirMatrices,
  valorDe,
  type ColumnaControl,
  type FilaControl,
} from "../src/lib/natillera/controlPagos.ts";
import { parseCOP } from "../src/lib/natillera/format.ts";
import { periodoPorCorte } from "../src/lib/dashboard/periodos.ts";
import { calcularIntereses, sumarMeses } from "../src/lib/natillera/interesesPrestamo.ts";
import type { Periodo } from "../src/lib/dashboard/api.ts";
import type { PrestamoDetallado } from "../src/lib/dashboard/api.ts";

/** Como PostgREST: el numeric de la vista llega en texto, incluido el cero. */
function filaTexto(): FilaControl {
  return {
    socio_id: 1,
    nombre: "Ana",
    valores: {
      AHORRO: { DICIEMBRE: "100000", ENERO: "0", FEBRERO: "50000" },
      RIFA_CHANCE: { DICIEMBRE: "5000", ENERO: "0" },
    },
  } as unknown as FilaControl;
}

describe("totales de control de pagos", () => {
  it("suma pesos aunque el valor venga como texto (no los concatena)", () => {
    const f = filaTexto();
    assert.equal(valorDe(f, "AHORRO", "DICIEMBRE"), 100_000);
    assert.equal(valorDe(f, "AHORRO", "ENERO"), 0);
    // Antes: "100000" + "0" + "50000" se volvía 100000050000 (o con ceros de más).
    assert.equal(totalFila(f, "AHORRO"), 150_000);
    assert.equal(totalFila(f, "RIFA_CHANCE"), 5_000);
  });

  it("el total de la columna y el de las filas cierran", () => {
    const ana = filaTexto();
    const luis = {
      socio_id: 2,
      nombre: "Luis",
      valores: { AHORRO: { DICIEMBRE: "20000", ENERO: "20000", FEBRERO: "0" } },
    } as unknown as FilaControl;
    const filas = [ana, luis];
    assert.equal(totalMes(filas, "AHORRO", "DICIEMBRE"), 120_000);
    assert.equal(totalMes(filas, "AHORRO", "ENERO"), 20_000);
    const porFilas = filas.reduce((t, f) => t + totalFila(f, "AHORRO"), 0);
    assert.equal(totalConcepto(filas, "AHORRO"), porFilas);
    assert.equal(porFilas, 190_000);
  });

  it("un abono parcial suma en la misma celda y no se ve como pendiente", () => {
    const matriz = acumularMatriz([
      { socio_id: 1, nombre: "Ana", periodo: "MARZO", orden_periodo: "3", valor: "30000" },
      { socio_id: 1, nombre: "Ana", periodo: "MARZO", orden_periodo: "3", valor: "20000" },
      { socio_id: 1, nombre: "Ana", periodo: "ABRIL", orden_periodo: "4", valor: "0" },
    ]);
    const ana = matriz.socios[0];
    assert.equal(ana.celdas.MARZO, 50_000);
    assert.equal(ana.celdas.ABRIL, 0);
    assert.equal(ana.total, 50_000);
    assert.equal(celdaPendiente(ana.celdas.MARZO, 0, true), false);
    assert.equal(celdaPendiente(ana.celdas.ABRIL, 0, true), true);
    // El cero que manda la base como texto "0" también es pendiente.
    assert.equal(celdaPendiente("0", 0, true), true);
  });

  it("un ahorro bloqueado no pinta la celda como pendiente", () => {
    assert.equal(celdaPendiente(0, 50_000, true), false);
    assert.equal(celdaPendiente(0, 0, true), true);
    assert.equal(celdaPendiente(10_000, 0, true), false);
  });

  it("ordena los meses por número aunque el orden llegue como texto", () => {
    const matriz = acumularMatriz([
      { socio_id: 1, nombre: "Ana", periodo: "OCTUBRE", orden_periodo: "10", valor: "1" },
      { socio_id: 1, nombre: "Ana", periodo: "FEBRERO", orden_periodo: "2", valor: "1" },
    ]);
    assert.deepEqual(
      matriz.meses.map((m) => m.nombre),
      ["FEBRERO", "OCTUBRE"],
    );
  });

  it("un socio nuevo, sin pagos, entra en la matriz y queda en cero", () => {
    const matriz = acumularMatriz([
      { socio_id: 7, nombre: "Nuevo", periodo: "JUNIO", orden_periodo: 6, valor: 0 },
      { socio_id: 1, nombre: "Ana", periodo: "JUNIO", orden_periodo: 6, valor: 40_000 },
    ]);
    const filas = unirMatrices([{ concepto: "AHORRO", matriz }], () => true);
    const nuevo = filas.find((f) => f.nombre === "Nuevo");
    assert.ok(nuevo);
    assert.equal(totalFila(nuevo, "AHORRO"), 0);
    assert.equal(celdaPendiente(valorDe(nuevo, "AHORRO", "JUNIO"), 0, true), true);
    assert.equal(totalConcepto(filas, "AHORRO"), 40_000);
  });

  it("la hoja de excel cierra fila, columna y total", () => {
    const filas = unirMatrices(
      [
        {
          concepto: "AHORRO",
          matriz: acumularMatriz([
            { socio_id: 1, nombre: "Ana", periodo: "MAYO", orden_periodo: 1, valor: "10000" },
            { socio_id: 2, nombre: "Luis", periodo: "MAYO", orden_periodo: 1, valor: "25000" },
          ]),
        },
      ],
      () => true,
    );
    const columnas: ColumnaControl[] = [
      { concepto: "AHORRO", letra: "A", nombre: "Ahorro", tono: "", registrable: true, editable: true },
    ];
    const hoja = hojaControl("Ahorro", [{ nombre: "MAYO" }], columnas, filas, false);
    assert.deepEqual(hoja.totales, ["TOTAL", 35_000, 35_000]);
  });
});

describe("partir y leer montos en pesos", () => {
  it("parte un valor impar sin perder el peso", () => {
    const partes = partirMonto(100_001);
    assert.equal(partes.queda + partes.nuevo, 100_001);
    assert.equal(partes.queda, 50_001);
    assert.equal(partes.nuevo, 50_000);
  });

  it("lee el formato colombiano y no infla los centavos", () => {
    assert.equal(parseCOP("50.000"), 50_000);
    assert.equal(parseCOP("$ 1.500.000"), 1_500_000);
    assert.equal(parseCOP("1.500.000,00"), 1_500_000);
    assert.equal(parseCOP("1.500.000,50"), 1_500_001);
    assert.equal(parseCOP("100,000"), 100_000);
    assert.equal(parseCOP("100,50"), 101);
    assert.equal(parseCOP(""), 0);
    assert.equal(parseCOP("0"), 0);
  });
});

function periodo(parcial: Pick<Periodo, "id" | "nombre" | "orden" | "fecha_corte_ahorro">): Periodo {
  return { fecha_corte_actividad: null, estado: "abierto", ...parcial };
}

describe("periodo por fecha de corte", () => {
  const periodos = [
    periodo({ id: 1, nombre: "AGOSTO", orden: 8, fecha_corte_ahorro: "2026-09-05" }),
    periodo({ id: 2, nombre: "SEPTIEMBRE", orden: 9, fecha_corte_ahorro: "2026-10-05" }),
  ];

  it("un pago del 1 de septiembre cuenta para agosto, que corta el 5", () => {
    assert.equal(periodoPorCorte("2026-09-01", periodos)?.nombre, "AGOSTO");
  });

  it("el mismo día del corte sigue siendo de ese mes", () => {
    assert.equal(periodoPorCorte("2026-09-05", periodos)?.nombre, "AGOSTO");
    assert.equal(periodoPorCorte("2026-09-06", periodos)?.nombre, "SEPTIEMBRE");
  });

  it("después del último corte no inventa un mes: usa el último del ciclo", () => {
    assert.equal(periodoPorCorte("2026-12-07", periodos)?.nombre, "SEPTIEMBRE");
  });
});

describe("intereses de préstamo en pesos", () => {
  const base = {
    abonos: [] as PrestamoDetallado["abonos"],
    fecha_desembolso: "2026-08-17",
    monto_prestado: 100_000,
    tasa: 0.05,
  } as PrestamoDetallado;

  it("el primer mes es el 5% del monto, redondeado al peso", () => {
    const c = calcularIntereses({ ...base, monto_prestado: 333_333 }, { hasta: "2026-08-17", hoy: "2026-08-17" });
    assert.equal(c.cortes.length, 1);
    assert.equal(c.debioPagar, 16_667);
    assert.equal(c.diferencia, 16_667);
  });

  it("suma meses y baja el interés si el abono llega antes del corte", () => {
    assert.equal(sumarMeses("2026-01-31", 1), "2026-02-28");
    assert.equal(sumarMeses("2026-01-31", 2), "2026-03-31");
    const sinAbono = calcularIntereses(base, { hasta: "2026-09-17", hoy: "2026-09-17" });
    assert.equal(sinAbono.debioPagar, 10_000);

    const conAbono = calcularIntereses(
      {
        ...base,
        abonos: [{ capital: 40_000, intereses: 5_000, fecha: "2026-09-16" }],
      } as PrestamoDetallado,
      { hasta: "2026-09-17", hoy: "2026-09-17" },
    );
    assert.equal(conAbono.cortes[1].saldo, 60_000);
    assert.equal(conAbono.cortes[1].interes, 3_000);
    assert.equal(conAbono.debioPagar, 8_000);
    assert.equal(conAbono.pagado, 5_000);
    assert.equal(conAbono.diferencia, 3_000);
    assert.equal(conAbono.saldoCapital, 60_000);
  });

  it("un abono posterior al corte no baja el interés de ese mes", () => {
    const c = calcularIntereses(
      {
        ...base,
        abonos: [{ capital: 40_000, intereses: 0, fecha: "2026-09-18" }],
      } as PrestamoDetallado,
      { hasta: "2026-09-17", hoy: "2026-09-20" },
    );
    assert.equal(c.cortes[1].interes, 5_000);
    assert.equal(c.saldoCapital, 60_000);
  });
});
