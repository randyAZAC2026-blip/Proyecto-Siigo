-- ============================================================
-- Natillera — Guardar el aprendizaje de las cuentas de origen
--
-- De cada cuenta desde la que consignaron (movimientos_banco.dependencia)
-- se guarda a qué socio pertenece y qué suele pagar desde ella: cuántas
-- veces, fechas, montos típicos y conceptos (ahorro, rifa, actividades,
-- abonos, intereses…). Sirve para que, cuando lleguen extractos nuevos
-- (también en 2027), la app sugiera el socio y el concepto de cada
-- movimiento. Es una tabla propia: no depende de que se conserven los
-- movimientos de 2026. Solo agrega; no borra ni cambia nada existente.
-- Para refrescarla: SELECT public.natillera_actualizar_aprendizaje_cuentas();
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.aprendizaje_cuentas_origen (
  dependencia      text    NOT NULL,          -- cuenta de origen (como la trae el extracto)
  socio_id         bigint  NOT NULL REFERENCES public.socios(id) ON DELETE CASCADE,
  socio_nombre     text    NOT NULL,
  veces            int     NOT NULL,          -- movimientos de esa cuenta asignados al socio
  principal        boolean NOT NULL,          -- el socio más frecuente de esa cuenta
  primera_fecha    date,
  ultima_fecha     date,
  monto_total      bigint  NOT NULL,
  monto_tipico     bigint,                    -- el monto que más se repite
  conceptos        jsonb   NOT NULL DEFAULT '{}'::jsonb,  -- {"AHORRO": 9, "RIFA_CHANCE": 7, ...}
  descripciones    text[]  NOT NULL DEFAULT '{}',          -- ejemplos de descripción del banco
  ciclo            int     NOT NULL DEFAULT 2026,
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dependencia, socio_id, ciclo)
);

ALTER TABLE public.aprendizaje_cuentas_origen ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS aprendizaje_select ON public.aprendizaje_cuentas_origen;
CREATE POLICY aprendizaje_select ON public.aprendizaje_cuentas_origen
  FOR SELECT TO authenticated USING (public.natillera_es_usuario());
DROP POLICY IF EXISTS aprendizaje_write ON public.aprendizaje_cuentas_origen;
CREATE POLICY aprendizaje_write ON public.aprendizaje_cuentas_origen
  FOR ALL TO authenticated USING (public.natillera_puede_escribir()) WITH CHECK (public.natillera_puede_escribir());

CREATE OR REPLACE FUNCTION public.natillera_actualizar_aprendizaje_cuentas(p_ciclo int DEFAULT 2026)
RETURNS int
LANGUAGE plpgsql
SET search_path TO 'public'
AS $f$
DECLARE
  v_n int;
BEGIN
  IF NOT natillera_puede_escribir() AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'No tienes permiso para actualizar el aprendizaje de cuentas';
  END IF;

  DELETE FROM aprendizaje_cuentas_origen WHERE ciclo = p_ciclo;

  WITH mov AS (
    SELECT mb.id, mb.dependencia, mb.socio_id, mb.fecha, mb.monto, mb.descripcion, mb.transaccion_id
      FROM movimientos_banco mb
     WHERE mb.dependencia IS NOT NULL AND mb.dependencia <> '' AND mb.socio_id IS NOT NULL
  ), pagos AS (
    -- Pagos unidos a cada movimiento (por conciliación o por enlace directo).
    SELECT m.dependencia, m.socio_id, c.transaccion_id FROM mov m JOIN conciliaciones c ON c.extracto_id = m.id
    UNION
    SELECT m.dependencia, m.socio_id, m.transaccion_id FROM mov m WHERE m.transaccion_id IS NOT NULL
  ), conc AS (
    SELECT p.dependencia, p.socio_id, t.concepto, count(*) AS n
      FROM pagos p JOIN transacciones t ON t.id = p.transaccion_id
     GROUP BY p.dependencia, p.socio_id, t.concepto
  ), base AS (
    SELECT m.dependencia, m.socio_id, count(*) AS veces, min(m.fecha) AS primera, max(m.fecha) AS ultima,
           sum(abs(m.monto))::bigint AS total,
           mode() WITHIN GROUP (ORDER BY abs(m.monto))::bigint AS tipico,
           (array_agg(DISTINCT m.descripcion) FILTER (WHERE m.descripcion IS NOT NULL))[1:5] AS descr,
           max(m.id) AS ultimo_id
      FROM mov m GROUP BY m.dependencia, m.socio_id
  ), rk AS (
    SELECT b.*, row_number() OVER (PARTITION BY b.dependencia ORDER BY b.veces DESC, b.ultimo_id DESC) AS rn FROM base b
  )
  INSERT INTO aprendizaje_cuentas_origen
    (dependencia, socio_id, socio_nombre, veces, principal, primera_fecha, ultima_fecha, monto_total, monto_tipico,
     conceptos, descripciones, ciclo, actualizado_en)
  SELECT r.dependencia, r.socio_id, s.nombre, r.veces, r.rn = 1, r.primera, r.ultima, r.total, r.tipico,
         COALESCE((SELECT jsonb_object_agg(c.concepto, c.n) FROM conc c
                    WHERE c.dependencia = r.dependencia AND c.socio_id = r.socio_id), '{}'::jsonb),
         COALESCE(r.descr, '{}'), p_ciclo, now()
    FROM rk r JOIN socios s ON s.id = r.socio_id;

  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END
$f$;

REVOKE ALL ON FUNCTION public.natillera_actualizar_aprendizaje_cuentas(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_actualizar_aprendizaje_cuentas(int) TO authenticated;

SELECT public.natillera_actualizar_aprendizaje_cuentas(2026);

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: cuántas cuentas aprendidas y algunos ejemplos.
SELECT count(*) FILTER (WHERE principal) AS cuentas, count(*) AS cuenta_socio, sum(veces) AS movimientos
  FROM public.aprendizaje_cuentas_origen WHERE ciclo = 2026;
SELECT dependencia, socio_nombre, veces, monto_tipico, conceptos
  FROM public.aprendizaje_cuentas_origen WHERE ciclo = 2026 AND principal ORDER BY veces DESC LIMIT 10;
