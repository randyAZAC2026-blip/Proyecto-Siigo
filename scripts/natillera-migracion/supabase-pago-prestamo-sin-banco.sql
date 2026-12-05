-- ============================================================
-- Natillera — Abonos e intereses de préstamo sin movimiento del banco
--
-- Desde Control de pagos (o un registro sin banco), un abono o unos intereses
-- solo creaban la transacción: no se aplicaban al préstamo, así que el abono
-- no bajaba la deuda. natillera_pago_prestamo aplica las mismas reglas que
-- Banco (natillera_conciliar_extracto):
--   · préstamo activo del socio, primero el que tiene saldo;
--   · sin préstamo → error con el nombre del socio;
--   · el abono no puede pasar del saldo; baja el saldo y marca "pagado" en 0.
-- Ejecutar en Supabase → SQL Editor (todo el archivo).
-- ============================================================

CREATE OR REPLACE FUNCTION public.natillera_pago_prestamo(
  p_socio_id bigint, p_concepto text, p_valor bigint, p_fecha date, p_periodo_id bigint, p_notas text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_prest  public.prestamos%ROWTYPE;
  v_nombre text;
  v_tx     bigint;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para registrar pagos' USING ERRCODE = '42501';
  END IF;
  IF p_concepto NOT IN ('ABONO_PRESTAMO', 'INTERESES_PRESTAMO') THEN
    RAISE EXCEPTION 'Solo abonos o intereses de préstamo';
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN
    RAISE EXCEPTION 'El valor debe ser mayor que cero';
  END IF;
  SELECT nombre INTO v_nombre FROM public.socios WHERE id = p_socio_id;
  IF v_nombre IS NULL THEN
    RAISE EXCEPTION 'El socio no existe';
  END IF;

  SELECT * INTO v_prest FROM public.prestamos
   WHERE socio_id = p_socio_id AND estado = 'activo'
   ORDER BY (saldo_pendiente > 0) DESC, fecha_desembolso DESC NULLS LAST, id DESC
   LIMIT 1 FOR UPDATE;
  IF v_prest.id IS NULL THEN
    RAISE EXCEPTION '% no tiene un préstamo activo: regístralo en Préstamos o cambia el concepto', v_nombre;
  END IF;
  IF p_concepto = 'ABONO_PRESTAMO' AND p_valor > v_prest.saldo_pendiente THEN
    RAISE EXCEPTION 'El abono ($%) es mayor que el saldo del préstamo de % ($%)',
      replace(to_char(p_valor, 'FM999G999G999'), ',', '.'), v_nombre,
      replace(to_char(v_prest.saldo_pendiente, 'FM999G999G999'), ',', '.');
  END IF;

  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (p_socio_id, p_periodo_id, p_concepto, 'ingreso', p_valor, COALESCE(p_fecha, current_date),
          NULLIF(btrim(p_notas), ''), -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint)
  RETURNING id INTO v_tx;

  INSERT INTO public.abonos_prestamos (prestamo_id, transaccion_id, socio_id, monto_abono,
                                       intereses_pagados, capital_pagado, fecha_abono)
  VALUES (v_prest.id, v_tx, p_socio_id, p_valor,
          CASE WHEN p_concepto = 'INTERESES_PRESTAMO' THEN p_valor ELSE 0 END,
          CASE WHEN p_concepto = 'ABONO_PRESTAMO' THEN p_valor ELSE 0 END,
          COALESCE(p_fecha, current_date));

  IF p_concepto = 'ABONO_PRESTAMO' THEN
    UPDATE public.prestamos
       SET saldo_pendiente = saldo_pendiente - p_valor,
           estado = CASE WHEN saldo_pendiente - p_valor <= 0 THEN 'pagado' ELSE estado END
     WHERE id = v_prest.id;
  END IF;

  RETURN jsonb_build_object('id', v_tx, 'socio_id', p_socio_id, 'concepto', p_concepto,
                            'tipo', 'ingreso', 'valor', p_valor, 'prestamo_id', v_prest.id);
END;
$$;

REVOKE ALL ON FUNCTION public.natillera_pago_prestamo(bigint, text, bigint, date, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_pago_prestamo(bigint, text, bigint, date, bigint, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
