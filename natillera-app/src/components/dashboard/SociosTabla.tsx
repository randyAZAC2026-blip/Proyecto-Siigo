import { useMemo, useState } from "react";
import { Search, Trash2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCOP } from "@/lib/natillera/format";
import { CELDA_FIJA } from "@/components/ui/celdaFija";
import type { Socio } from "@/lib/dashboard/api";

type SortKey =
  | "nombre"
  | "ahorro"
  | "actividades"
  | "rifa_chance"
  | "total_aportado"
  | "saldo_prestamos";

export function SociosTabla({
  socios,
  onQuitar,
}: {
  socios: Socio[];
  onQuitar?: (s: Socio) => void;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("total_aportado");
  const [dir, setDir] = useState<"asc" | "desc">("desc");

  const filtrados = useMemo(() => {
    const query = q.trim().toLowerCase();
    const filtro = query
      ? socios.filter((s) => s.nombre.toLowerCase().includes(query))
      : socios;
    const ordenado = [...filtro].sort((a, b) => {
      const va = a[sort];
      const vb = b[sort];
      if (typeof va === "string" && typeof vb === "string") {
        return dir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      return dir === "asc" ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });
    return ordenado;
  }, [socios, q, sort, dir]);

  function toggleSort(k: SortKey) {
    if (sort === k) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setSort(k);
      setDir(k === "nombre" ? "asc" : "desc");
    }
  }

  const SortHead = ({
    k,
    label,
    align,
  }: {
    k: SortKey;
    label: string;
    align?: "right";
  }) => (
    <TableHead
      className={`cursor-pointer select-none ${align === "right" ? "text-right" : ""} ${k === "nombre" ? CELDA_FIJA : ""}`}
      onClick={() => toggleSort(k)}
    >
      {label}
      {sort === k && (
        <span className="ml-1 text-[var(--color-muted)]">
          {dir === "asc" ? "▲" : "▼"}
        </span>
      )}
    </TableHead>
  );

  const total = (k: Exclude<SortKey, "nombre">) =>
    filtrados.reduce((t, s) => t + Number(s[k] ?? 0), 0);

  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)] shadow-[var(--shadow-card)]">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="text-base">Detalle por socio</CardTitle>
          <CardDescription>
            {filtrados.length} socios{q ? ` que coinciden con "${q}"` : ""}
          </CardDescription>
        </div>
        <div className="relative w-56 max-w-full" data-print="hide">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-3.5 text-[var(--color-muted)]" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar socio…"
            className="pl-7"
          />
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <SortHead k="nombre" label="Socio" />
              <SortHead k="ahorro" label="Ahorro" align="right" />
              <SortHead k="actividades" label="Actividades" align="right" />
              <SortHead k="rifa_chance" label="Rifa" align="right" />
              <SortHead
                k="total_aportado"
                label="Total aportado"
                align="right"
              />
              <SortHead k="saldo_prestamos" label="Deuda" align="right" />
              {onQuitar && <TableHead className="w-10" data-print="hide" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtrados.map((s) => (
              <TableRow key={s.id}>
                <TableCell className={`${CELDA_FIJA} font-medium`}>
                  {s.nombre}
                  {s.estado === "inactivo" && (
                    <span className="ml-2 rounded-full bg-[var(--color-muted)]/15 px-2 py-0.5 text-[10px] font-normal text-[var(--color-muted)]">
                      retirado
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCOP(s.ahorro)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCOP(s.actividades)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCOP(s.rifa_chance)}
                </TableCell>
                <TableCell className="text-right tabular-nums font-semibold">
                  {formatCOP(s.total_aportado)}
                </TableCell>
                <TableCell
                  className={`text-right tabular-nums ${
                    s.saldo_prestamos > 0 ? "text-[var(--color-warning)]" : ""
                  }`}
                >
                  {formatCOP(s.saldo_prestamos)}
                </TableCell>
                {onQuitar && (
                  <TableCell className="p-1 text-right" data-print="hide">
                    <button
                      type="button"
                      onClick={() => onQuitar(s)}
                      aria-label={`Quitar a ${s.nombre}`}
                      title="Quitar socio (borrar o retirar)"
                      className="rounded-md p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-destructive)]/10 hover:text-[var(--color-destructive)]"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </TableCell>
                )}
              </TableRow>
            ))}
            {filtrados.length > 0 && (
              <TableRow
                data-total
                className="bg-[var(--color-background)] font-semibold hover:bg-[var(--color-background)]"
              >
                <TableCell
                  className={`${CELDA_FIJA} bg-[var(--color-background)]`}
                >
                  Total
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCOP(total("ahorro"))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCOP(total("actividades"))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCOP(total("rifa_chance"))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCOP(total("total_aportado"))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCOP(total("saldo_prestamos"))}
                </TableCell>
                {onQuitar && <TableCell data-print="hide" />}
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
