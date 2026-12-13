-- ============================================================
-- Natillera — Quitar la multa de Nancy Milena Foronda
--
-- Multa #19: mora de ahorro de mayo, $87.000, pendiente (se le descontaba en
-- la liquidación). Se borra y queda constancia (ANULACION). Su pago de ahorro
-- (transacción #1037) no se toca. Si la multa ya no existe, no hace nada; si
-- cambió, se detiene sin cambiar nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_m public.multas%ROWTYPE;
BEGIN
  SELECT * INTO v_m FROM public.multas WHERE id = 19 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE NOTICE 'La multa #19 ya no existe: no hay nada que quitar.';
    RETURN;
  END IF;
  IF v_m.socio_id <> 42 OR v_m.valor <> 87000 OR v_m.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'La multa #19 no es la multa pendiente de $87.000 de Nancy Milena Foronda: no se cambió nada.';
  END IF;

  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (42, v_m.transaccion_id, 'egreso', 'ANULACION', 0, current_date,
          jsonb_build_object('motivo', 'multa quitada', 'multa_id', 19, 'tipo', v_m.tipo,
                             'valor', v_m.valor, 'periodo_id', v_m.periodo_id, 'fecha_anulacion', now()));

  DELETE FROM public.multas WHERE id = 19;
END
$q$;

COMMIT;

-- Verificación: Nancy Milena Foronda sin multas pendientes.
SELECT nombre, deducc_multas, neto_a_recibir FROM public.vw_liquidacion_anual WHERE id = 42;
