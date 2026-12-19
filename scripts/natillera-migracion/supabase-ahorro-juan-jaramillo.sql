-- ============================================================
-- Natillera — Juan Jaramillo: ahorro de $100.000 cada mes
--
-- Ahorró de diciembre a noviembre sin junio, julio ni agosto (9 meses de
-- $100.000 = $900.000). En la app tenía enero en $154.000 (3 pagos del 30-ene:
-- $51.000, $53.000 y $50.000) y mayo en $0 (total $854.000). Se corrige:
--   · Pago #116 de enero: $51.000 → $50.000.
--   · Pago #148 ($53.000) pasa de enero a mayo.
--   · Se agregan $47.000 de ahorro en mayo (ajuste).
--   · Se agrega la rifa polla de mayo ($5.000).
-- Queda: cada mes $100.000 (total $900.000) y rifa en todos esos meses menos
-- diciembre ($40.000). Neto a recibir ≈ $1.042.007.
-- Si los pagos ya cambiaron, no hace nada.
-- ============================================================

BEGIN;

DO $q$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.transacciones WHERE id = 116 AND socio_id = 89 AND concepto = 'AHORRO' AND valor = 51000 AND periodo_id = 2)
     OR NOT EXISTS (SELECT 1 FROM public.transacciones WHERE id = 148 AND socio_id = 89 AND concepto = 'AHORRO' AND valor = 53000 AND periodo_id = 2) THEN
    RAISE NOTICE 'Los pagos de enero de Juan Jaramillo ya cambiaron: no se hizo nada.';
    RETURN;
  END IF;

  UPDATE public.transacciones SET valor = 50000, notas = concat_ws(' · ', notas, 'Ajustado de $51.000 a $50.000')
   WHERE id = 116;
  UPDATE public.transacciones SET periodo_id = 6, notas = concat_ws(' · ', notas, 'Pasado de enero a mayo')
   WHERE id = 148;
  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (89, 6, 'AHORRO', 'ingreso', 47000, DATE '2026-05-30', 'Ajuste: completa el ahorro de mayo a $100.000',
          -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint);
  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (89, 6, 'RIFA_CHANCE', 'ingreso', 5000, DATE '2026-05-30', 'Ajuste: rifa polla de mayo',
          -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint - 1);

  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (89, 116, 'ingreso', 'CORRECCION_AHORRO', 0, current_date,
          jsonb_build_object('motivo', 'ahorro de $100.000 cada mes (dic a nov sin jun, jul ni ago)',
                             'tx_116', jsonb_build_object('antes', 51000, 'despues', 50000),
                             'tx_148', jsonb_build_object('periodo_antes', 2, 'periodo_despues', 6),
                             'agregado_mayo', 47000, 'rifa_mayo', 5000, 'fecha', now()));
END
$q$;

COMMIT;

-- Verificación: ahorro por mes ($100.000 cada uno) y total $900.000.
SELECT p.nombre, sum(t.valor) AS ahorro
  FROM public.transacciones t JOIN public.periodos p ON p.id = t.periodo_id
 WHERE t.socio_id = 89 AND t.concepto = 'AHORRO' GROUP BY p.nombre, p.orden ORDER BY p.orden;
SELECT nombre, ahorro, neto_a_recibir FROM public.vw_liquidacion_anual WHERE id = 89;
