-- ============================================================
-- Natillera — Quitar el préstamo repetido #12 de Zumara Pardo
--             ($3.000.000, 6-mar-2026, sin banco, transacción #437)
--
-- En marzo a Zumara se le prestó una sola vez $3.000.000: es el #161, unido a
-- la salida del banco del 6-mar y con sus abonos. El #12 (venía de Frandy
-- Zumara, del Excel) está repetido: sin abonos ni banco. Se borran el
-- préstamo y su transacción y queda constancia (ANULACION).
-- Si ya no existe, no hace nada; si algo no cuadra, se detiene sin cambiar nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_p public.prestamos%ROWTYPE;
BEGIN
  SELECT * INTO v_p FROM public.prestamos WHERE id = 12 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE NOTICE 'El préstamo #12 ya no existe: no hay nada que quitar.';
    RETURN;
  END IF;
  IF v_p.socio_id <> 82 OR v_p.monto_prestado <> 3000000 OR v_p.transaccion_id <> 437 THEN
    RAISE EXCEPTION 'El préstamo #12 no es el de Zumara Pardo por $3.000.000: no se cambió nada.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.abonos_prestamos WHERE prestamo_id = 12)
     OR EXISTS (SELECT 1 FROM public.conciliaciones WHERE transaccion_id = 437) THEN
    RAISE EXCEPTION 'El préstamo #12 tiene abonos o está unido al banco: no se cambió nada.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.prestamos WHERE id = 161 AND socio_id = 82) THEN
    RAISE EXCEPTION 'No se encontró el préstamo #161 de Zumara Pardo: no se cambió nada.';
  END IF;

  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (82, 437, 'egreso', 'ANULACION', 0, current_date,
          jsonb_build_object('motivo', 'préstamo repetido: el de marzo es el #161', 'prestamo_id', 12,
                             'monto', v_p.monto_prestado, 'fecha_desembolso', v_p.fecha_desembolso,
                             'transaccion_id', 437, 'fecha_anulacion', now()));

  DELETE FROM public.prestamos WHERE id = 12;
  DELETE FROM public.transacciones WHERE id = 437 AND concepto = 'PRESTAMO';
END
$q$;

COMMIT;

-- Verificación: préstamos de Zumara Pardo (debe quedar solo el #161).
SELECT id, monto_prestado, saldo_pendiente, fecha_desembolso, estado
  FROM public.prestamos WHERE socio_id = 82 ORDER BY id;
