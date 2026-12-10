import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { formatCOP, parseCOP } from "@/lib/natillera/format";

/** Valor de caja editable: se guarda al salir del campo o con Enter. */
export function CampoCaja({
  id,
  valor,
  onGuardar,
}: {
  id: string;
  valor: number | null;
  onGuardar: (v: number) => Promise<void>;
}) {
  const [texto, setTexto] = useState(valor != null ? formatCOP(valor) : "");
  const [estado, setEstado] = useState<"" | "guardando" | "ok" | "error">("");
  useEffect(() => setTexto(valor != null ? formatCOP(valor) : ""), [valor]);

  async function guardar() {
    if (!texto.trim()) return;
    const v = parseCOP(texto);
    if (v === valor) return;
    setEstado("guardando");
    try {
      await onGuardar(v);
      setTexto(formatCOP(v));
      setEstado("ok");
    } catch {
      setEstado("error");
    }
  }

  return (
    <span className="flex items-center gap-1">
      <Input
        id={id}
        inputMode="numeric"
        className="h-8 w-36 text-right tabular-nums"
        placeholder="$ 0"
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          setEstado("");
        }}
        onBlur={() => void guardar()}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <span className="w-14 text-[10px] text-[var(--color-muted)]">
        {estado === "guardando" ? "guardando…" : estado === "ok" ? "guardado" : estado === "error" ? "no se guardó" : ""}
      </span>
    </span>
  );
}
