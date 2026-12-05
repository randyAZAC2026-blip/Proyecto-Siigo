-- ============================================================
-- Natillera — Eliminar un abono o un pago de intereses de préstamo
--
-- Para abonos falsos o mal registrados. Borra el pago completo (si abonó a
-- varios préstamos, de todos), recalcula el saldo y el estado de cada
-- préstamo, y si estaba unido al banco el movimiento vuelve a quedar
-- pendiente (o parcial). Deja constancia en movimientos (ANULACION) con el
-- motivo. Todo o nada.
--
-- Se puede correr más de una vez.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.natillera_eliminar_pago_prestamo(
  p_transaccion_id bigint,
  p_motivo text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_tx        public.transacciones%ROWTYPE;
  v_abonos    jsonb;
  v_extractos jsonb;
  v_ids       bigint[];
  v_antes     jsonb;
  v_despues   jsonb;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para eliminar pagos' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_tx FROM public.transacciones WHERE id = p_transaccion_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El pago #% ya no existe', p_transaccion_id;
  END IF;
  IF v_tx.concepto NOT IN ('ABONO_PRESTAMO', 'INTERESES_PRESTAMO') THEN
    RAISE EXCEPTION 'El pago #% no es un abono ni intereses de préstamo', p_transaccion_id;
  END IF;

  -- Préstamos afectados (bloqueados mientras se recalculan).
  SELECT array_agg(DISTINCT a.prestamo_id) INTO v_ids
    FROM public.abonos_prestamos a WHERE a.transaccion_id = v_tx.id;
  v_ids := COALESCE(v_ids, '{}');
  PERFORM 1 FROM public.prestamos WHERE id = ANY (v_ids) FOR UPDATE;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('prestamo_id', a.prestamo_id, 'capital', a.capital_pagado,
                                               'intereses', a.intereses_pagados, 'fecha', a.fecha_abono)), '[]')
    INTO v_abonos FROM public.abonos_prestamos a WHERE a.transaccion_id = v_tx.id;
  SELECT COALESCE(jsonb_agg(c.extracto_id), '[]') INTO v_extractos
    FROM public.conciliaciones c WHERE c.transaccion_id = v_tx.id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'saldo', saldo_pendiente, 'estado', estado)), '[]')
    INTO v_antes FROM public.prestamos WHERE id = ANY (v_ids);

  -- Constancia (movimientos es un historial inmutable).
  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (v_tx.socio_id, v_tx.id, 'egreso', 'ANULACION', v_tx.valor, current_date,
          jsonb_build_object('motivo', COALESCE(NULLIF(btrim(p_motivo), ''), 'abono falso o mal registrado'),
                             'origen', 'eliminar_pago_prestamo', 'anula_concepto', v_tx.concepto,
                             'anula_tipo', v_tx.tipo, 'fecha_pago', v_tx.fecha_pago, 'periodo_id', v_tx.periodo_id,
                             'abonos', v_abonos, 'extracto_ids', v_extractos,
                             'usuario', auth.uid(), 'fecha_anulacion', now()));

  -- Borra el pago: sus abonos y su unión al banco se van con él (ON DELETE CASCADE).
  DELETE FROM public.transacciones WHERE id = v_tx.id;

  -- Recalcula saldo y estado de cada préstamo afectado.
  UPDATE public.prestamos p
     SET saldo_pendiente = greatest(0, p.monto_prestado - COALESCE(
           (SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id), 0)),
         estado = CASE
           WHEN p.monto_prestado - COALESCE(
                  (SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id), 0) <= 0
                AND p.monto_prestado > 0 THEN 'pagado'
           ELSE 'activo' END
   WHERE p.id = ANY (v_ids);

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'saldo', saldo_pendiente, 'estado', estado)), '[]')
    INTO v_despues FROM public.prestamos WHERE id = ANY (v_ids);

  RETURN jsonb_build_object('ok', true, 'eliminado', v_tx.id, 'concepto', v_tx.concepto, 'valor', v_tx.valor,
                            'prestamos_antes', v_antes, 'prestamos_despues', v_despues,
                            'extractos', v_extractos);
END;
$function$;

REVOKE ALL ON FUNCTION public.natillera_eliminar_pago_prestamo(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_eliminar_pago_prestamo(bigint, text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
