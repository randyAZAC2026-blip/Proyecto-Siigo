import { HandCoins } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormularioPremio } from "@/components/actividades/FormularioPremio";
import type { ActividadBoleta, ActividadResumen } from "@/lib/dashboard/api";

/** Pago del premio de una boleta ganadora, desde Rifa polla o Actividades. */
export function PagarPremioModal({
  boleta,
  actividad,
  onClose,
  onPagado,
}: {
  boleta: ActividadBoleta;
  actividad: ActividadResumen;
  onClose: () => void;
  onPagado: () => void;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <HandCoins className="size-5 text-[var(--color-primary)]" />
            Pagar premio
          </DialogTitle>
          <DialogDescription>
            {actividad.nombre} · boleta {boleta.numero} ·{" "}
            {boleta.premio_tipo === "segundo" ? "segundo premio" : "premio mayor"}
          </DialogDescription>
        </DialogHeader>
        <FormularioPremio boleta={boleta} actividad={actividad} onPagado={onPagado} onCancelar={onClose} />
      </DialogContent>
    </Dialog>
  );
}
