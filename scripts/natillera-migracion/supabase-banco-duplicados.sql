-- ============================================================
-- Natillera — Banco: borrar movimientos duplicados
-- (reemplaza a supabase-banco-duplicados-sep.sql y supabase-importar-sin-saldo.sql)
--
-- 1. Importador: no vuelve a cargar un movimiento que ya está (regla de abajo).
-- 2. natillera_borrar_movimientos_duplicados(ids): la usa el botón "Revisar
--    duplicados" de Banco. Solo borra un movimiento si no está unido a ningún
--    pago y queda otro igual.
-- 3. Limpieza de hoy: las 10 copias del 2–6 de septiembre (#1691–#1700) y la
--    segunda de cada par del 2 de diciembre (#1748, #1750, #1752, #1754).
--    #1701 (1-oct, $105.000) NO se toca: viene de otra cuenta, son dos pagos.
-- Regla de "igual": fecha, monto, descripción, cuenta de origen y saldo (si
-- uno de los dos no trae cuenta o saldo, ese dato no los diferencia).
-- Ejecutar en Supabase → SQL Editor (todo el archivo). Se puede correr más
-- de una vez.
-- ============================================================

BEGIN;

-- 1 · Importador ---------------------------------------------
CREATE OR REPLACE FUNCTION public.natillera_importar_extracto(p_banco text, p_filas jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_total   int;
  v_ins     int;
  v_ids     bigint[];
  v_reglas  int := 0;
  v_errores jsonb;
  v_base    bigint;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para importar extractos' USING ERRCODE = '42501';
  END IF;
  IF p_banco IS DISTINCT FROM 'Bancolombia' THEN
    RAISE EXCEPTION 'Banco no soportado: % (solo Bancolombia)', p_banco;
  END IF;
  IF jsonb_typeof(p_filas) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Las filas deben venir en un arreglo';
  END IF;
  v_total := jsonb_array_length(p_filas);
  IF v_total = 0 THEN
    RETURN jsonb_build_object('insertados', 0, 'duplicados', 0, 'clasificados', 0, 'errores', '[]'::jsonb);
  END IF;
  IF v_total > 5000 THEN
    RAISE EXCEPTION 'Máximo 5000 filas por importación (llegaron %)', v_total;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('natillera_importar_extracto:' || p_banco));

  SELECT COALESCE(jsonb_agg(jsonb_build_object('fila', fila, 'motivo', motivo) ORDER BY fila), '[]'::jsonb)
    INTO v_errores
    FROM (
      SELECT ord::int AS fila,
             CASE
               WHEN NULLIF(btrim(f->>'fecha'), '') IS NULL
                 OR NOT pg_input_is_valid(btrim(f->>'fecha'), 'date')       THEN 'Fecha inválida'
               WHEN NULLIF(btrim(f->>'monto'), '') IS NULL
                 OR NOT pg_input_is_valid(btrim(f->>'monto'), 'bigint')     THEN 'Monto inválido (debe ser un entero)'
               WHEN (btrim(f->>'monto'))::bigint = 0                        THEN 'Monto en cero'
               WHEN NULLIF(btrim(f->>'saldo_cuenta'), '') IS NOT NULL
                AND NOT pg_input_is_valid(btrim(f->>'saldo_cuenta'), 'bigint') THEN 'Saldo inválido'
             END AS motivo
        FROM jsonb_array_elements(p_filas) WITH ORDINALITY AS e(f, ord)
    ) x
   WHERE motivo IS NOT NULL;

  IF jsonb_array_length(v_errores) > 0 THEN
    RETURN jsonb_build_object('insertados', 0, 'duplicados', 0, 'clasificados', 0, 'errores', v_errores);
  END IF;

  v_base := -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint;

  WITH n AS (
    SELECT ord::int                                         AS fila,
           (btrim(f->>'fecha'))::date                        AS fecha,
           NULLIF(btrim(f->>'descripcion'), '')              AS descripcion,
           (btrim(f->>'monto'))::bigint                      AS monto,
           (NULLIF(btrim(f->>'saldo_cuenta'), ''))::bigint   AS saldo,
           NULLIF(btrim(f->>'detalle_origen'), '')           AS detalle,
           CASE WHEN lower(COALESCE(btrim(f->>'dependencia'), '')) IN ('', 'null')
                THEN NULL ELSE btrim(f->>'dependencia') END  AS dependencia
      FROM jsonb_array_elements(p_filas) WITH ORDINALITY AS e(f, ord)
  ), k AS (
    SELECT n.*,
           -- Una fila es la misma que otra si coinciden fecha, monto, descripción,
           -- cuenta de origen (dependencia) y saldo; si uno de los dos no trae
           -- cuenta o saldo, ese dato no las diferencia. Así no entran dos veces
           -- (aunque un archivo traiga saldo y otro no) y dos pagos iguales desde
           -- cuentas distintas sí entran los dos.
           row_number() OVER (PARTITION BY fecha, monto, descripcion, COALESCE(dependencia, ''), COALESCE(saldo::text, '')
                              ORDER BY fila) AS rn,
           (SELECT count(*)
              FROM public.movimientos_banco b
             WHERE b.banco = p_banco
               AND b.fecha = n.fecha
               AND b.monto = n.monto
               AND NULLIF(btrim(b.descripcion), '') IS NOT DISTINCT FROM n.descripcion
               AND (b.dependencia IS NOT DISTINCT FROM n.dependencia OR b.dependencia IS NULL OR n.dependencia IS NULL)
               AND (b.saldo_cuenta IS NOT DISTINCT FROM n.saldo OR b.saldo_cuenta IS NULL OR n.saldo IS NULL)) AS en_bd
      FROM n
  ), ins AS (
    INSERT INTO public.movimientos_banco (banco, fecha, descripcion, monto, saldo_cuenta, detalle_origen, dependencia, fila_origen)
    SELECT p_banco, fecha, descripcion, monto, saldo, detalle, dependencia, v_base - fila
      FROM k
     -- Ni lo que ya está en la base, ni una fila repetida dentro del mismo archivo
     -- (si de verdad son dos pagos iguales, la app marca la segunda con " #2").
     WHERE rn = 1 AND en_bd = 0
    RETURNING id
  )
  SELECT array_agg(id) INTO v_ids FROM ins;
  v_ins := COALESCE(cardinality(v_ids), 0);

  IF v_ins > 0 THEN
    v_reglas := public.natillera_aplicar_reglas(v_ids);
  END IF;

  RETURN jsonb_build_object('insertados', v_ins, 'duplicados', v_total - v_ins,
                            'clasificados', v_reglas, 'errores', '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.natillera_importar_extracto(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_importar_extracto(text, jsonb) TO authenticated;

-- 2 · Borrar duplicados (botón de Banco) ----------------------
CREATE OR REPLACE FUNCTION public.natillera_borrar_movimientos_duplicados(p_ids bigint[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_id       bigint;
  v_m        public.movimientos_banco%ROWTYPE;
  v_borrados bigint[] := '{}';
  v_omitidos jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para borrar movimientos' USING ERRCODE = '42501';
  END IF;
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
    RETURN jsonb_build_object('borrados', '[]'::jsonb, 'omitidos', '[]'::jsonb);
  END IF;

  FOREACH v_id IN ARRAY p_ids LOOP
    SELECT * INTO v_m FROM public.movimientos_banco WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN
      v_omitidos := v_omitidos || jsonb_build_object('id', v_id, 'motivo', 'ya no existe');
    ELSIF v_m.transaccion_id IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.conciliaciones c WHERE c.extracto_id = v_id) THEN
      v_omitidos := v_omitidos || jsonb_build_object('id', v_id, 'motivo', 'está unido a un pago');
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.movimientos_banco o
       WHERE o.id <> v_id
         AND o.id <> ALL (v_borrados)
         AND NOT (o.id = ANY (p_ids) AND o.id > v_id)
         AND o.banco = v_m.banco AND o.fecha = v_m.fecha AND o.monto = v_m.monto
         AND NULLIF(btrim(o.descripcion), '') IS NOT DISTINCT FROM NULLIF(btrim(v_m.descripcion), '')
         AND (o.dependencia IS NOT DISTINCT FROM v_m.dependencia OR o.dependencia IS NULL OR v_m.dependencia IS NULL)
         AND (o.saldo_cuenta IS NOT DISTINCT FROM v_m.saldo_cuenta OR o.saldo_cuenta IS NULL OR v_m.saldo_cuenta IS NULL)) THEN
      v_omitidos := v_omitidos || jsonb_build_object('id', v_id, 'motivo', 'no queda otro igual (misma fecha, monto, descripción y cuenta)');
    ELSE
      DELETE FROM public.movimientos_banco WHERE id = v_id;
      v_borrados := v_borrados || v_id;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('borrados', to_jsonb(v_borrados), 'omitidos', v_omitidos);
END;
$$;

REVOKE ALL ON FUNCTION public.natillera_borrar_movimientos_duplicados(bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_borrar_movimientos_duplicados(bigint[]) TO authenticated;

-- 3 · Limpieza de hoy ----------------------------------------
-- Borra cada movimiento sin unir a pagos que tenga uno anterior igual (misma
-- fecha, monto, descripción, cuenta y saldo, con la regla de arriba). Hoy son
-- 14: #1691–#1700 (copias del 2–6 sep) y #1748, #1750, #1752, #1754 (copias
-- del 2 dic). #1701 y los pagos iguales desde cuentas distintas no se tocan.
DELETE FROM public.movimientos_banco n
 WHERE n.transaccion_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.conciliaciones c WHERE c.extracto_id = n.id)
   AND EXISTS (SELECT 1 FROM public.movimientos_banco o
                WHERE o.id < n.id AND o.banco = n.banco AND o.fecha = n.fecha AND o.monto = n.monto
                  AND o.descripcion IS NOT DISTINCT FROM n.descripcion
                  AND (o.dependencia IS NOT DISTINCT FROM n.dependencia OR o.dependencia IS NULL OR n.dependencia IS NULL)
                  AND (o.saldo_cuenta IS NOT DISTINCT FROM n.saldo_cuenta OR o.saldo_cuenta IS NULL OR n.saldo_cuenta IS NULL));

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: debe salir vacío (no quedan copias sin unir a pagos).
SELECT n.id, n.fecha, n.monto, n.descripcion
  FROM public.movimientos_banco n
 WHERE n.transaccion_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.conciliaciones c WHERE c.extracto_id = n.id)
   AND EXISTS (SELECT 1 FROM public.movimientos_banco o
                WHERE o.id < n.id AND o.banco = n.banco AND o.fecha = n.fecha AND o.monto = n.monto
                  AND o.descripcion IS NOT DISTINCT FROM n.descripcion
                  AND (o.dependencia IS NOT DISTINCT FROM n.dependencia OR o.dependencia IS NULL OR n.dependencia IS NULL)
                  AND (o.saldo_cuenta IS NOT DISTINCT FROM n.saldo_cuenta OR o.saldo_cuenta IS NULL OR n.saldo_cuenta IS NULL));
