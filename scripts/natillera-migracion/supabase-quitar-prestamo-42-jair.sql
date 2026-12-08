-- ============================================================
-- Natillera — Quitar el préstamo fantasma #42 de Jair Marín
--             ($200.000, 9-abr-2026, en efectivo, transacción #807)
--
-- Sus pagos sí entraron, así que no se borran; pasan a los préstamos reales:
--   · Abono #282: $200.000 de capital (parte del abono de $500.000 del
--     29-may, transacción #808) → préstamo #88 ($250.000, 9-may).
--     El #88 queda debiendo $50.000.
--   · Abonos #128 y #142: intereses de $100.000 (25-jun y 31-jul) →
--     préstamo #94 ($2.000.000, 31-may; 5% = $100.000).
-- Luego se borran el préstamo #42 y su transacción #807, y se recalcula lo
-- que debe en el #88 y el #94. Queda constancia (ANULACION).
-- Si el #42 ya no existe, no hace nada; si algo no cuadra, se detiene sin
-- cambiar nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_p public.prestamos%ROWTYPE;
BEGIN
  SELECT * INTO v_p FROM public.prestamos WHERE id = 42 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE NOTICE 'El préstamo #42 ya no existe: no hay nada que quitar.';
    RETURN;
  END IF;
  IF v_p.socio_id <> 67 OR v_p.monto_prestado <> 200000 OR v_p.transaccion_id <> 807 THEN
    RAISE EXCEPTION 'El préstamo #42 no es el de Jair Marín por $200.000: no se cambió nada.';
  END IF;
  IF (SELECT array_agg(id ORDER BY id) FROM public.abonos_prestamos WHERE prestamo_id = 42) IS DISTINCT FROM ARRAY[128, 142, 282]::bigint[] THEN
    RAISE EXCEPTION 'Los pagos del préstamo #42 cambiaron desde la revisión: no se cambió nada.';
  END IF;
  IF (SELECT count(*) FROM public.prestamos WHERE id IN (88, 94) AND socio_id = 67) <> 2 THEN
    RAISE EXCEPTION 'No se encontraron los préstamos #88 y #94 de Jair: no se cambió nada.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.conciliaciones WHERE transaccion_id = 807) THEN
    RAISE EXCEPTION 'El préstamo #42 está unido al banco: no se cambió nada.';
  END IF;

  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (67, 807, 'egreso', 'ANULACION', 0, current_date,
          jsonb_build_object('motivo', 'préstamo fantasma', 'prestamo_id', 42, 'monto', v_p.monto_prestado,
                             'fecha_desembolso', v_p.fecha_desembolso, 'transaccion_id', 807,
                             'abonos_movidos', jsonb_build_object('282', 88, '128', 94, '142', 94),
                             'fecha_anulacion', now()));

  UPDATE public.abonos_prestamos SET prestamo_id = 88 WHERE id = 282;
  UPDATE public.abonos_prestamos SET prestamo_id = 94 WHERE id IN (128, 142);

  DELETE FROM public.prestamos WHERE id = 42;
  DELETE FROM public.transacciones WHERE id = 807 AND concepto = 'PRESTAMO';

  UPDATE public.prestamos p
     SET saldo_pendiente = greatest(0, p.monto_prestado - COALESCE((SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id), 0)),
         estado = CASE WHEN p.monto_prestado - COALESCE((SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id), 0) <= 0
                       THEN 'pagado' ELSE 'activo' END
   WHERE p.id IN (88, 94);
END
$q$;

COMMIT;

-- Verificación: préstamos de Jair Marín.
SELECT p.id, p.monto_prestado, p.saldo_pendiente, p.estado,
       (SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id) AS capital_abonado,
       (SELECT sum(a.intereses_pagados) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id) AS intereses_pagados
  FROM public.prestamos p WHERE p.socio_id = 67 ORDER BY p.id;
