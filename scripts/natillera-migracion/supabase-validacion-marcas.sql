-- ============================================================
-- Natillera — Marcas en rojo de la validación por mes
--
-- En Estado de cuenta → Validación por mes, al oprimir una celda en blanco
-- (un mes sin pago de ahorro, rifa, préstamo, intereses, abono o actividad)
-- queda en rojo para llevar el control de lo que falta. Esta tabla guarda
-- esas marcas, por socio, periodo y concepto. Oprimir otra vez la quita.
--
-- Solo la administración (natillera_puede_escribir) las ve y las cambia.
-- Ejecutar en Supabase → SQL Editor (todo el archivo). Se puede correr más
-- de una vez.
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.validacion_marcas (
  socio_id   bigint NOT NULL REFERENCES public.socios(id) ON DELETE CASCADE,
  periodo_id bigint NOT NULL REFERENCES public.periodos(id) ON DELETE CASCADE,
  concepto   text   NOT NULL CHECK (concepto IN ('AHORRO', 'RIFA_CHANCE', 'PRESTAMO',
                                                 'INTERESES_PRESTAMO', 'ABONO_PRESTAMO', 'ACTIVIDADES')),
  marcado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (socio_id, periodo_id, concepto)
);

ALTER TABLE public.validacion_marcas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS validacion_marcas_select ON public.validacion_marcas;
DROP POLICY IF EXISTS validacion_marcas_insert ON public.validacion_marcas;
DROP POLICY IF EXISTS validacion_marcas_delete ON public.validacion_marcas;
CREATE POLICY validacion_marcas_select ON public.validacion_marcas
  FOR SELECT TO authenticated USING (public.natillera_puede_escribir());
CREATE POLICY validacion_marcas_insert ON public.validacion_marcas
  FOR INSERT TO authenticated WITH CHECK (public.natillera_puede_escribir());
CREATE POLICY validacion_marcas_delete ON public.validacion_marcas
  FOR DELETE TO authenticated USING (public.natillera_puede_escribir());

REVOKE ALL ON public.validacion_marcas FROM anon;
GRANT SELECT, INSERT, DELETE ON public.validacion_marcas TO authenticated;

COMMIT;

-- Verificación: debe mostrar la tabla con RLS activo y 3 políticas.
SELECT c.relname AS tabla, c.relrowsecurity AS rls_activo,
       (SELECT count(*) FROM pg_policies p WHERE p.tablename = 'validacion_marcas') AS politicas
  FROM pg_class c WHERE c.relname = 'validacion_marcas';
