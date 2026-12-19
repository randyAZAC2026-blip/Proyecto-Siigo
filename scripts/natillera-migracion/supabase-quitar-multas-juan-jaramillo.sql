-- ============================================================
-- Natillera — Quitar las multas de Juan Jaramillo ($28.000)
--
-- Tiene 2 multas pendientes de mora de ahorro (se le descontaban en la
-- liquidación):
--   #11 marzo $10.000 · #15 abril $18.000
-- Se borran y queda constancia de cada una (ANULACION). Sus pagos de ahorro no
-- se tocan. Si ya no existen, no hace nada; si cambiaron, se detiene sin
-- cambiar nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_m public.multas%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.multas WHERE id IN (11, 15)) THEN
    RAISE NOTICE 'Las multas de Juan Jaramillo ya no existen: no hay nada que quitar.';
    RETURN;
  END IF;
  IF (SELECT count(*) FROM public.multas WHERE id IN (11, 15) AND socio_id = 89 AND estado = 'pendiente') <> 2
     OR (SELECT sum(valor) FROM public.multas WHERE id IN (11, 15)) <> 28000 THEN
    RAISE EXCEPTION 'Las multas #11 y #15 no son las 2 multas pendientes de $28.000 de Juan Jaramillo: no se cambió nada.';
  END IF;

  FOR v_m IN SELECT * FROM public.multas WHERE id IN (11, 15) ORDER BY id FOR UPDATE LOOP
    INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
    VALUES (89, v_m.transaccion_id, 'egreso', 'ANULACION', 0, current_date,
            jsonb_build_object('motivo', 'multa quitada', 'multa_id', v_m.id, 'tipo', v_m.tipo,
                               'valor', v_m.valor, 'periodo_id', v_m.periodo_id, 'fecha_anulacion', now()));
  END LOOP;

  DELETE FROM public.multas WHERE id IN (11, 15);
END
$q$;

COMMIT;

-- Verificación: Juan Jaramillo sin multas pendientes.
SELECT nombre, deducc_multas, neto_a_recibir FROM public.vw_liquidacion_anual WHERE id = 89;
