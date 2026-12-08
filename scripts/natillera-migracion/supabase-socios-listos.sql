-- ============================================================
-- Natillera — Marcar en Control de pagos los socios que ya quedaron listos
--
-- Columna socios.listo_control: en Control de pagos, el ✓ al lado del nombre
-- marca al socio como revisado y su fila se pinta de verde. Solo es una marca
-- de revisión: no cambia pagos ni la liquidación. Se puede correr más de una vez.
-- ============================================================

ALTER TABLE public.socios ADD COLUMN IF NOT EXISTS listo_control boolean NOT NULL DEFAULT false;

NOTIFY pgrst, 'reload schema';
