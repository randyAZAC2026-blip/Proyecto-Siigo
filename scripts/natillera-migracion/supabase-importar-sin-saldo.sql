-- ============================================================
-- Natillera — Importar extracto: no volver a cargar movimientos
-- que ya están, aunque uno traiga saldo y el otro no
--
-- El 3-dic se cargó un extracto sin saldo y entraron otra vez 10
-- movimientos del 2 al 6 de septiembre que ya estaban (cargados antes CON
-- saldo): la regla de "ya existe" comparaba también el saldo. Ahora compara
-- fecha + monto + descripción y solo inserta las filas que faltan.
-- Ejecutar en Supabase → SQL Editor (todo el archivo).
-- ============================================================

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
           -- Duplicados SIN mirar el saldo: unos extractos lo traen y otros no,
           -- y el mismo movimiento no debe entrar dos veces por esa diferencia.
           row_number() OVER (PARTITION BY fecha, monto, descripcion ORDER BY fila) AS rn,
           (SELECT count(*)
              FROM public.movimientos_banco b
             WHERE b.banco = p_banco
               AND b.fecha = n.fecha
               AND b.monto = n.monto
               AND NULLIF(btrim(b.descripcion), '') IS NOT DISTINCT FROM n.descripcion) AS en_bd
      FROM n
  ), ins AS (
    INSERT INTO public.movimientos_banco (banco, fecha, descripcion, monto, saldo_cuenta, detalle_origen, dependencia, fila_origen)
    SELECT p_banco, fecha, descripcion, monto, saldo, detalle, dependencia, v_base - fila
      FROM k
     WHERE rn > en_bd   -- solo las que faltan: si el archivo trae 2 iguales y la base tiene 1, entra 1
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

NOTIFY pgrst, 'reload schema';
