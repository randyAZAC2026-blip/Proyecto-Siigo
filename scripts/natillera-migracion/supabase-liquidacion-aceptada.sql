-- ============================================================
-- Natillera — Marcar en Liquidación los socios que ya aceptaron su liquidación
--
-- Columna socios.liquidacion_aceptada_en: en Liquidación, el ✓ al lado del
-- nombre marca que el socio aceptó su liquidación para pago; la fila se pinta
-- de verde y queda la fecha. Solo es una marca: no cambia pagos ni valores.
-- Se puede correr más de una vez.
-- ============================================================

ALTER TABLE public.socios ADD COLUMN IF NOT EXISTS liquidacion_aceptada_en timestamptz;

NOTIFY pgrst, 'reload schema';
