-- ============================================================
-- Natillera — Pago de Lina Argumedo: $2.253.507 (queda debiendo $127.566)
--
-- Debía en la liquidación $2.393.560. A los demás socios no les cambia nada:
-- los intereses que paga Lina NO se reparten (la transacción de intereses va
-- "bloqueada", igual que el ahorro bloqueado: la plata está pero no se reparte).
--   · Se le perdonan $12.487 de intereses pendientes (registro #30 de
--     $179.750 → $167.263), para que quede debiendo $127.566 como se le dijo.
--   · $644.263 intereses pendientes (sep, oct, nov y dic) → quedan pagados.
--   · $1.609.244 abono a capital:
--       #24  (debía $780.000)   → $780.000, queda pagado.
--       #146 (debía $2.100.000) → $829.244, queda debiendo $1.270.756.
-- Sigue pendiente el préstamo #85 de su referida Olga Dualiby ($300.000).
-- Si los saldos ya cambiaron (por ejemplo, ya se registró), no hace nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_tx bigint;
  v_marca bigint := -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint;
  v_fecha date := DATE '2026-12-12';
BEGIN
  IF (SELECT array_agg(saldo_pendiente ORDER BY id) FROM public.prestamos
       WHERE socio_id = 20 AND id IN (24, 146) AND estado = 'activo') IS DISTINCT FROM ARRAY[780000, 2100000]::bigint[] THEN
    RAISE NOTICE 'Los préstamos #24 y #146 de Lina ya cambiaron: no se registró nada.';
    RETURN;
  END IF;
  IF (SELECT COALESCE(sum(valor), 0) FROM public.intereses_pendientes
       WHERE socio_id = 20 AND estado = 'pendiente' AND id IN (30, 34, 35, 36)) <> 656750
     OR (SELECT valor FROM public.intereses_pendientes WHERE id = 30) <> 179750 THEN
    RAISE NOTICE 'Los intereses pendientes de Lina ya cambiaron: no se registró nada.';
    RETURN;
  END IF;

  -- Se le perdonan $12.487 de intereses (constancia en movimientos).
  UPDATE public.intereses_pendientes
     SET valor = 167263, notas = concat_ws(' · ', notas, 'Se perdonaron $12.487 (antes $179.750)')
   WHERE id = 30;
  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (20, NULL, 'egreso', 'ANULACION', 0, current_date,
          jsonb_build_object('motivo', 'intereses perdonados para que el saldo quede en $127.566',
                             'interes_pendiente_id', 30, 'antes', 179750, 'despues', 167263,
                             'perdonado', 12487, 'fecha_anulacion', now()));

  -- Intereses pendientes ($644.263): bloqueados para que no se repartan.
  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen, bloqueado)
  VALUES (20, 12, 'INTERESES_PRESTAMO', 'ingreso', 644263, v_fecha,
          'Pago de $2.253.507: intereses pendientes (sep–dic). No se reparten.', v_marca, true)
  RETURNING id INTO v_tx;
  PERFORM public.natillera_aplicar_pago_prestamo(20, 'INTERESES_PRESTAMO', 644263, v_fecha, v_tx, 146);
  UPDATE public.intereses_pendientes
     SET estado = 'pagado', pagado_en = v_fecha,
         notas = concat_ws(' · ', notas, 'Pagado con el pago de $2.253.507')
   WHERE socio_id = 20 AND estado = 'pendiente' AND id IN (30, 34, 35, 36);

  -- Capital: #24 completo y el resto al #146.
  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (20, 12, 'ABONO_PRESTAMO', 'ingreso', 780000, v_fecha, 'Pago de $2.253.507: cierra el préstamo #24', v_marca - 1)
  RETURNING id INTO v_tx;
  PERFORM public.natillera_aplicar_pago_prestamo(20, 'ABONO_PRESTAMO', 780000, v_fecha, v_tx, 24);

  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (20, 12, 'ABONO_PRESTAMO', 'ingreso', 829244, v_fecha, 'Pago de $2.253.507: abono al préstamo #146', v_marca - 2)
  RETURNING id INTO v_tx;
  PERFORM public.natillera_aplicar_pago_prestamo(20, 'ABONO_PRESTAMO', 829244, v_fecha, v_tx, 146);
END
$q$;

COMMIT;

-- Verificación: Lina debe $127.566; préstamos #24 pagado y #146 con $1.270.756.
SELECT id, monto_prestado, saldo_pendiente, estado FROM public.prestamos WHERE socio_id = 20 OR responsable_socio_id = 20 ORDER BY id;
SELECT nombre, deducc_prestamo, deducc_intereses_pendientes, neto_a_recibir FROM public.vw_liquidacion_anual WHERE id = 20;
