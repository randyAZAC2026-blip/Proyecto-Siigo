-- ============================================================
-- Natillera — Quitar las multas de Natalia Zapata ($68.000)
--
-- Tiene 3 multas pendientes de mora de ahorro (se le descontaban en la
-- liquidación):
--   #13 marzo $3.000 · #9 abril $15.000 · #18 junio $50.000
-- Se borran y queda constancia de cada una (ANULACION). Sus pagos de ahorro no
-- se tocan. Si ya no existen, no hace nada; si cambiaron, se detiene sin
-- cambiar nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_m public.multas%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.multas WHERE id IN (9, 13, 18)) THEN
    RAISE NOTICE 'Las multas de Natalia Zapata ya no existen: no hay nada que quitar.';
    RETURN;
  END IF;
  IF (SELECT count(*) FROM public.multas WHERE id IN (9, 13, 18) AND socio_id = 61 AND estado = 'pendiente') <> 3
     OR (SELECT sum(valor) FROM public.multas WHERE id IN (9, 13, 18)) <> 68000 THEN
    RAISE EXCEPTION 'Las multas #9, #13 y #18 no son las 3 multas pendientes de $68.000 de Natalia Zapata: no se cambió nada.';
  END IF;

  FOR v_m IN SELECT * FROM public.multas WHERE id IN (9, 13, 18) ORDER BY id FOR UPDATE LOOP
    INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
    VALUES (61, v_m.transaccion_id, 'egreso', 'ANULACION', 0, current_date,
            jsonb_build_object('motivo', 'multa quitada', 'multa_id', v_m.id, 'tipo', v_m.tipo,
                               'valor', v_m.valor, 'periodo_id', v_m.periodo_id, 'fecha_anulacion', now()));
  END LOOP;

  DELETE FROM public.multas WHERE id IN (9, 13, 18);
END
$q$;

COMMIT;

-- Verificación: Natalia Zapata sin multas pendientes.
SELECT nombre, deducc_multas, neto_a_recibir FROM public.vw_liquidacion_anual WHERE id = 61;
