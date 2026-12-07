-- ============================================================
-- Natillera — Quitar el préstamo #158 de Cristian Ortiz ($500.000, 2-sep-2026)
--
-- Préstamo en efectivo registrado por error: sin abonos, sin intereses
-- pendientes y sin unión al banco. Se borra el préstamo y su transacción
-- (la #1866, que sale en Control de pagos → Préstamos, septiembre) y se deja
-- constancia en movimientos (ANULACION). Si el préstamo ya no está, no hace
-- nada; si tiene abonos o está unido al banco, se detiene sin cambiar nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_p public.prestamos%ROWTYPE;
BEGIN
  SELECT * INTO v_p FROM public.prestamos WHERE id = 158 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE NOTICE 'El préstamo #158 ya no existe: no hay nada que quitar.';
    RETURN;
  END IF;
  IF v_p.socio_id <> 19 OR v_p.monto_prestado <> 500000 THEN
    RAISE EXCEPTION 'El préstamo #158 no es el de Cristian Ortiz por $500.000: no se cambió nada.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.abonos_prestamos WHERE prestamo_id = 158) THEN
    RAISE EXCEPTION 'El préstamo #158 tiene abonos: no se cambió nada.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.conciliaciones WHERE transaccion_id = v_p.transaccion_id) THEN
    RAISE EXCEPTION 'El préstamo #158 está unido al banco: no se cambió nada.';
  END IF;

  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (19, v_p.transaccion_id, 'egreso', 'ANULACION', 0, current_date,
          jsonb_build_object('motivo', 'préstamo registrado por error', 'prestamo_id', 158,
                             'monto', v_p.monto_prestado, 'fecha_desembolso', v_p.fecha_desembolso,
                             'transaccion_id', v_p.transaccion_id, 'fecha_anulacion', now()));

  DELETE FROM public.prestamos WHERE id = 158;
  DELETE FROM public.transacciones WHERE id = v_p.transaccion_id AND concepto = 'PRESTAMO';
END
$q$;

COMMIT;

-- Verificación: deben quedar los préstamos #8, #87 y #157 de Cristian Ortiz.
SELECT id, monto_prestado, saldo_pendiente, fecha_desembolso, estado
  FROM public.prestamos WHERE socio_id = 19 ORDER BY id;
