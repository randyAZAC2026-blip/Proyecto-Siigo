-- ============================================================
-- Natillera — Pago de Lina Argumedo: $2.253.507
--
-- Debía en la liquidación $2.393.560. El pago se aplica así:
--   · $656.750 intereses pendientes (4 registros: sep, oct, nov y dic) →
--     quedan pagados (se aplican al préstamo #146).
--   · $1.596.757 abono a capital, primero el préstamo más antiguo:
--       #24  ($1.000.000, debía $780.000)   → $780.000, queda pagado.
--       #146 ($2.100.000, debía $2.100.000) → $816.757, queda debiendo $1.283.243.
-- Sigue pendiente el préstamo #85 de su referida Olga Dualiby ($300.000).
-- Le queda debiendo en la liquidación unos $127.566 ($140.053 menos su parte
-- de los $656.750 de intereses, que ahora sí se reparten entre todos).
-- Es lo mismo que registrarlo en Control de pagos. Si los saldos ya
-- cambiaron (por ejemplo, ya se registró), no hace nada.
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
       WHERE socio_id = 20 AND estado = 'pendiente' AND id IN (30, 34, 35, 36)) <> 656750 THEN
    RAISE NOTICE 'Los intereses pendientes de Lina ya cambiaron: no se registró nada.';
    RETURN;
  END IF;

  -- Intereses pendientes.
  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (20, 12, 'INTERESES_PRESTAMO', 'ingreso', 656750, v_fecha,
          'Pago de $2.253.507: intereses pendientes (sep, oct, nov y dic)', v_marca)
  RETURNING id INTO v_tx;
  PERFORM public.natillera_aplicar_pago_prestamo(20, 'INTERESES_PRESTAMO', 656750, v_fecha, v_tx, 146);
  UPDATE public.intereses_pendientes
     SET estado = 'pagado', pagado_en = v_fecha,
         notas = concat_ws(' · ', notas, 'Pagado con el pago de $2.253.507')
   WHERE socio_id = 20 AND estado = 'pendiente' AND id IN (30, 34, 35, 36);

  -- Capital: #24 completo y el resto al #146.
  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (20, 12, 'ABONO_PRESTAMO', 'ingreso', 780000, v_fecha,
          'Pago de $2.253.507: cierra el préstamo #24', v_marca - 1)
  RETURNING id INTO v_tx;
  PERFORM public.natillera_aplicar_pago_prestamo(20, 'ABONO_PRESTAMO', 780000, v_fecha, v_tx, 24);

  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (20, 12, 'ABONO_PRESTAMO', 'ingreso', 816757, v_fecha,
          'Pago de $2.253.507: abono al préstamo #146', v_marca - 2)
  RETURNING id INTO v_tx;
  PERFORM public.natillera_aplicar_pago_prestamo(20, 'ABONO_PRESTAMO', 816757, v_fecha, v_tx, 146);
END
$q$;

COMMIT;

-- Verificación: préstamos de Lina y lo que le queda.
SELECT id, monto_prestado, saldo_pendiente, estado FROM public.prestamos WHERE socio_id = 20 OR responsable_socio_id = 20 ORDER BY id;
SELECT nombre, deducc_prestamo, deducc_intereses_pendientes, neto_a_recibir FROM public.vw_liquidacion_anual WHERE id = 20;
