-- ============================================================
-- Natillera — Cuadre de caja para pagar la liquidación
--
-- 1. socios.liquidacion_pagada_en: fecha en que se le pagó la liquidación al
--    socio. En Cuadre de caja se marca con la casilla "Ya se le pagó"; los
--    pagados ya no cuentan en lo que falta por pagar.
--    Keila Mejía (#10) y Ana Sofía Garavito (#57) quedan como ya pagadas.
-- 2. Lo contado en caja (se puede cambiar desde la app):
--      caja_banco    = $50.448.000 (saldo en la cuenta)
--      caja_efectivo = $11.400.000 (efectivo; lo tiene Ana)
-- Se puede correr más de una vez.
-- ============================================================

ALTER TABLE public.socios ADD COLUMN IF NOT EXISTS liquidacion_pagada_en timestamptz;

UPDATE public.socios SET liquidacion_pagada_en = now()
 WHERE id IN (10, 57) AND liquidacion_pagada_en IS NULL;

INSERT INTO public.configuracion_natillera (clave, valor, descripcion, actualizado_en) VALUES
  ('caja_banco', 50448000, 'Saldo contado en la cuenta del banco', now()),
  ('caja_efectivo', 11400000, 'Ana', now())
ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, descripcion = EXCLUDED.descripcion, actualizado_en = now();

NOTIFY pgrst, 'reload schema';

-- Verificación
SELECT clave, valor, descripcion FROM public.configuracion_natillera WHERE clave LIKE 'caja_%';
SELECT id, nombre, liquidacion_pagada_en FROM public.socios WHERE liquidacion_pagada_en IS NOT NULL;
