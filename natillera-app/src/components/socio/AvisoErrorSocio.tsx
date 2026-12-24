import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Error para el socio: sin texto técnico y con un botón para reintentar a mano del pulgar. */
export function AvisoErrorSocio({
  onReintentar,
}: {
  onReintentar: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-destructive)]/40 bg-[var(--color-destructive)]/5 p-4"
    >
      <p className="flex items-start gap-2 text-sm text-[var(--color-destructive)]">
        <AlertCircle className="mt-0.5 size-4 shrink-0" />
        No pudimos traer tus datos. Revisa tu conexión e inténtalo de nuevo.
      </p>
      <Button
        variant="outline"
        onClick={onReintentar}
        className="h-11 self-start"
      >
        <RefreshCw className="size-4" /> Reintentar
      </Button>
    </div>
  );
}
