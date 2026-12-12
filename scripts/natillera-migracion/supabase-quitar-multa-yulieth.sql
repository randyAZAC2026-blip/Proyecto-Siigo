-- ============================================================
-- Natillera — Quitar la multa de Yulieth
--
-- Multa #1: mora de ahorro de enero, $10.000, pendiente (se le descontaba en
-- la liquidación). Se borra y queda constancia (ANULACION). Su pago de ahorro
-- (transacción #107) no se toca. Si la multa ya no existe, no hace nada; si
-- cambió, se detiene sin cambiar nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_m public.multas%ROWTYPE;
BEGIN
  SELECT * INTO v_m FROM public.multas WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE NOTICE 'La multa #1 ya no existe: no hay nada que quitar.';
    RETURN;
  END IF;
  IF v_m.socio_id <> 91 OR v_m.valor <> 10000 OR v_m.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'La multa #1 no es la multa pendiente de $10.000 de Yulieth: no se cambió nada.';
  END IF;

  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (91, v_m.transaccion_id, 'egreso', 'ANULACION', 0, current_date,
          jsonb_build_object('motivo', 'multa quitada', 'multa_id', 1, 'tipo', v_m.tipo,
                             'valor', v_m.valor, 'periodo_id', v_m.periodo_id, 'fecha_anulacion', now()));

  DELETE FROM public.multas WHERE id = 1;
END
$q$;

COMMIT;

-- Verificación: Yulieth sin multas pendientes.
SELECT nombre, deducc_multas, neto_a_recibir FROM public.vw_liquidacion_anual WHERE id = 91;
