-- ============================================================
-- Natillera — Préstamo de Dioselina Zapata que no estaba registrado
--
-- Dioselina (#4) paga intereses desde julio, pero no tenía préstamo: por eso
-- Banco rechazaba sus desgloses ("el socio no tiene un préstamo activo…").
-- Préstamo: $200.000 del 2026-07-02, desembolsado con el movimiento #927
-- (-$200.000, TRANSFERENCIAS A NEQUI).
--
-- 1. Crea el préstamo (transacción PRESTAMO + prestamos) y lo une a #927.
-- 2. Liga sus intereses (#1034, #1696, #1697) a ese préstamo.
-- 3. Liga los intereses de Natalia TAT (#925, $25.000 jun) a su préstamo #86.
-- Ejecutar en Supabase → SQL Editor (todo el archivo). Se puede correr más
-- de una vez: no duplica nada.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_tx    bigint;
  v_prest bigint;
BEGIN
  -- 1 · Préstamo (solo si #927 aún no está unido a un préstamo de Dioselina)
  SELECT p.id, p.transaccion_id INTO v_prest, v_tx
    FROM public.prestamos p
    JOIN public.conciliaciones c ON c.transaccion_id = p.transaccion_id AND c.extracto_id = 927
   WHERE p.socio_id = 4
   LIMIT 1;

  IF v_prest IS NULL THEN
    INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
    VALUES (4, 7, 'PRESTAMO', 'egreso', 200000, DATE '2026-07-02',
            'Préstamo registrado después (movimiento #927)',
            -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint)
    RETURNING id INTO v_tx;

    INSERT INTO public.prestamos (socio_id, transaccion_id, monto_prestado, saldo_pendiente, fecha_desembolso, estado)
    VALUES (4, v_tx, 200000, 200000, DATE '2026-07-02', 'activo')
    RETURNING id INTO v_prest;

    INSERT INTO public.conciliaciones (extracto_id, transaccion_id, valor, origen, creado_por)
    VALUES (927, v_tx, 200000, 'app', auth.uid());

    INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
    VALUES (4, v_tx, 'egreso', 'CORRECCION_PRESTAMO', 0, current_date,
            jsonb_build_object('motivo', 'prestamo_sin_registrar', 'prestamo_id', v_prest,
                               'extracto_id', 927, 'monto', 200000, 'fecha_correccion', now()));
  END IF;

  -- 2 · Intereses de Dioselina → su préstamo
  INSERT INTO public.abonos_prestamos (prestamo_id, transaccion_id, socio_id, monto_abono, intereses_pagados, capital_pagado, fecha_abono)
  SELECT v_prest, t.id, t.socio_id, t.valor, t.valor, 0, t.fecha_pago
    FROM public.transacciones t
   WHERE t.id IN (1034, 1696, 1697)
     AND t.socio_id = 4
     AND t.concepto = 'INTERESES_PRESTAMO'
     AND NOT EXISTS (SELECT 1 FROM public.abonos_prestamos a WHERE a.transaccion_id = t.id);

  -- 3 · Intereses de Natalia TAT (#925) → su único préstamo (#86)
  INSERT INTO public.abonos_prestamos (prestamo_id, transaccion_id, socio_id, monto_abono, intereses_pagados, capital_pagado, fecha_abono)
  SELECT 86, t.id, t.socio_id, t.valor, t.valor, 0, t.fecha_pago
    FROM public.transacciones t
   WHERE t.id = 925
     AND t.concepto = 'INTERESES_PRESTAMO'
     AND EXISTS (SELECT 1 FROM public.prestamos p WHERE p.id = 86 AND p.socio_id = t.socio_id)
     AND NOT EXISTS (SELECT 1 FROM public.abonos_prestamos a WHERE a.transaccion_id = t.id);
END $$;

COMMIT;

-- Verificación: préstamo de $200.000 (saldo $200.000), intereses $35.000, unido a #927.
SELECT p.id AS prestamo, p.monto_prestado, p.saldo_pendiente, p.estado, p.fecha_desembolso,
       (SELECT sum(a.intereses_pagados) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id) AS intereses,
       (SELECT string_agg(c.extracto_id::text, ',') FROM public.conciliaciones c WHERE c.transaccion_id = p.transaccion_id) AS banco
  FROM public.prestamos p
 WHERE p.socio_id = 4;
