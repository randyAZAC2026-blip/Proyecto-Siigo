import { useRef, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import { leerExtracto, type FilaExtracto } from "@/lib/natillera/leerExtracto";
import { guardarExtracto } from "@/modulos2027/banco2027";

/**
 * Carga el extracto del banco en 2027. Si el archivo se solapa con uno ya
 * cargado, los movimientos repetidos no entran dos veces.
 */
export function CargarExtracto2027({
  cicloId,
  inicioCiclo,
  onListo,
}: {
  cicloId: number;
  inicioCiclo: string;
  onListo: () => void;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  const [filas, setFilas] = useState<FilaExtracto[]>([]);
  const [archivo, setArchivo] = useState("");
  const [incluirAnteriores, setIncluirAnteriores] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{
    tipo: "ok" | "error";
    texto: string;
  } | null>(null);

  const anteriores = filas.filter((f) => (f.fecha ?? "") < inicioCiclo);
  const aGuardar = incluirAnteriores
    ? filas
    : filas.filter((f) => (f.fecha ?? "") >= inicioCiclo);
  const ingresos = aGuardar.filter((f) => f.monto > 0);
  const egresos = aGuardar.filter((f) => f.monto < 0);

  async function leer(file: File | undefined) {
    if (!file) return;
    setAviso(null);
    try {
      setFilas(await leerExtracto(file));
      setArchivo(file.name);
    } catch (e) {
      setFilas([]);
      setAviso({
        tipo: "error",
        texto: e instanceof Error ? e.message : String(e),
      });
    }
  }

  async function guardar() {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await guardarExtracto(cicloId, aGuardar);
      setAviso({
        tipo: "ok",
        texto: `Entraron ${r.nuevos} movimientos nuevos${r.repetidos ? ` · ${r.repetidos} ya estaban cargados` : ""}.`,
      });
      setFilas([]);
      setArchivo("");
      if (ref.current) ref.current.value = "";
      onListo();
    } catch (e) {
      setAviso({
        tipo: "error",
        texto: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Cargar extracto</h2>
          <p className="text-xs text-[var(--color-muted)]">
            Excel o CSV del banco. Si lo cargas otra vez o se cruza con otro, lo
            que ya estaba no se repite.
          </p>
        </div>
        <Button variant="outline" onClick={() => ref.current?.click()}>
          <FileSpreadsheet className="size-4" /> Elegir archivo
        </Button>
        <input
          ref={ref}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          aria-label="Archivo del extracto"
          onChange={(e) => leer(e.target.files?.[0])}
        />
      </div>
      {filas.length > 0 && (
        <div className="space-y-2 rounded-[var(--radius-default)] bg-[var(--color-background)] p-3 text-sm">
          <p>
            <span className="font-medium break-all">{archivo}</span>:{" "}
            {aGuardar.length} movimientos · {ingresos.length} ingresos por{" "}
            {formatCOP(ingresos.reduce((s, f) => s + f.monto, 0))} ·{" "}
            {egresos.length} egresos por{" "}
            {formatCOP(-egresos.reduce((s, f) => s + f.monto, 0))}
          </p>
          {anteriores.length > 0 && (
            <label className="flex items-start gap-2 text-xs text-[var(--color-muted)]">
              <input
                type="checkbox"
                className="mt-0.5 size-5 shrink-0"
                checked={incluirAnteriores}
                onChange={(e) => setIncluirAnteriores(e.target.checked)}
              />
              <span>
                Incluir {anteriores.length} movimientos anteriores al{" "}
                {formatFechaCorta(inicioCiclo)} (solo si son pagos adelantados
                de 2027).
              </span>
            </label>
          )}
          <Button onClick={guardar} disabled={ocupado || aGuardar.length === 0}>
            {ocupado ? "Guardando…" : `Guardar ${aGuardar.length} movimientos`}
          </Button>
        </div>
      )}
      {aviso && (
        <p
          className={`text-xs ${aviso.tipo === "ok" ? "text-[var(--color-success)]" : "text-[var(--color-destructive)]"}`}
        >
          {aviso.texto}
        </p>
      )}
    </section>
  );
}
