-- ============================================================
-- Natillera — Rifa polla de enero a noviembre 2026 (11 rifas)
--
-- No hubo rifa polla en diciembre 2025: sus boletas pasan a la de enero 2026
-- (con el número siguiente) y sus pagos quedan en el periodo ENERO, porque el
-- mes lo pone la actividad. Se borra "Rifa polla diciembre 2025" y se crea la
-- última, "Rifa polla noviembre 2026".
--
-- Ejecutar en Supabase → SQL Editor (todo el archivo). Se puede correr más
-- de una vez.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_dic   bigint;
  v_ene   bigint;
  v_per   bigint;
  v_b     record;
  v_sig   int;
BEGIN
  SELECT id INTO v_dic FROM public.actividades WHERE nombre = 'Rifa polla diciembre 2025';
  SELECT id INTO v_ene FROM public.actividades WHERE nombre = 'Rifa polla enero 2026';
  SELECT id INTO v_per FROM public.periodos WHERE nombre = 'ENERO';

  IF v_dic IS NOT NULL AND v_ene IS NOT NULL THEN
    -- 1-2. Boletas de diciembre → enero (número siguiente) y su pago al periodo ENERO.
    FOR v_b IN
      SELECT * FROM public.actividad_boletas
       WHERE actividad_id = v_dic AND NOT es_ganadora AND premio_transaccion_id IS NULL
       ORDER BY fecha_pago NULLS LAST, id
    LOOP
      SELECT COALESCE(max(numero::int), 0) + 1 INTO v_sig
        FROM public.actividad_boletas WHERE actividad_id = v_ene AND numero ~ '^[0-9]+$';
      UPDATE public.actividad_boletas
         SET actividad_id = v_ene, numero = lpad(v_sig::text, 3, '0')
       WHERE id = v_b.id;
      IF v_b.transaccion_id IS NOT NULL AND v_per IS NOT NULL THEN
        UPDATE public.transacciones SET periodo_id = v_per
         WHERE id = v_b.transaccion_id AND concepto = 'RIFA_CHANCE';
      END IF;
    END LOOP;

    -- 3. Diciembre sin boletas: se borra.
    DELETE FROM public.actividades a
     WHERE a.id = v_dic AND NOT EXISTS (SELECT 1 FROM public.actividad_boletas b WHERE b.actividad_id = a.id);
  END IF;
END $$;

-- 4. Última rifa polla del ciclo: noviembre 2026.
INSERT INTO public.actividades (nombre, tipo, descripcion, fecha_evento, valor_boleta, premios, estado, notas)
SELECT 'Rifa polla noviembre 2026', 'rifa_polla', 'Rifa polla mensual: $5.000 por boleta.',
       date '2026-11-30', 5000, '{"mayor": 100000}'::jsonb, 'activa',
       'Última rifa polla del ciclo (enero a noviembre 2026). Ganador por asignar.'
 WHERE NOT EXISTS (SELECT 1 FROM public.actividades WHERE nombre = 'Rifa polla noviembre 2026');

COMMIT;

-- 5. Reporte: deben verse 11 rifas polla, de enero a noviembre 2026.
SELECT a.nombre, a.estado, count(b.id) AS boletas, COALESCE(sum(t.valor), 0) AS recaudado
  FROM public.actividades a
  LEFT JOIN public.actividad_boletas b ON b.actividad_id = a.id
  LEFT JOIN public.transacciones t ON t.id = b.transaccion_id
 WHERE a.tipo = 'rifa_polla' OR a.nombre ILIKE 'Rifa polla%'
 GROUP BY a.id, a.nombre, a.estado, a.fecha_evento
 ORDER BY a.fecha_evento;
