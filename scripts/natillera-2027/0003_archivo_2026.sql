-- ============================================================
-- Natillera — ARCHIVO 2026 (cierre del ciclo 2025-26)
--
-- Guarda una copia congelada de todo 2026 en el esquema archivo2026, aparte
-- de lo que usa la app. NO BORRA NADA de 2026: las tablas de public quedan
-- igual (la tabla movimientos es un libro que no se puede borrar ni editar,
-- y así debe seguir). La app arranca limpia porque 2027 vive en su propio
-- esquema (natillera2027).
--
-- Qué hace:
--   1. Marca como pagadas las liquidaciones que faltaban (todo 2026 quedó
--      liquidado): Camilo Higuita, Edison TAT, Jair Marin, Juan Jaramillo,
--      Lina Argumedo y Ronald TAT.
--   2. Copia cada tabla de la natillera 2026 a archivo2026 (fila por fila).
--   3. Guarda congelado el resultado de las vistas de cierre: liquidación
--      anual, saldo por socio, totales, matrices, banco y panel. Así queda
--      constancia de cómo cerró el año aunque después algo cambie.
--   4. Verifica que cada copia tenga las mismas filas que el original; si no,
--      se detiene y no guarda nada.
--   5. Seguridad: el archivo es de solo lectura. La administración lo ve
--      todo; cada socio solo su propia liquidación y su saldo.
--
-- No toca la tabla profiles (es de la app del Asesor Tributario).
-- Si se corre otra vez no duplica ni cambia la copia ya guardada.
-- Para que la app pueda leer el archivo: Supabase → Project Settings →
-- Data API → "Exposed schemas", agregar archivo2026.
-- ============================================================

BEGIN;

-- 1. Todo 2026 quedó liquidado y pagado.
UPDATE public.socios
   SET liquidacion_pagada_en = now()
 WHERE tipo = 'persona' AND estado = 'activo' AND liquidacion_pagada_en IS NULL;

CREATE SCHEMA IF NOT EXISTS archivo2026;
REVOKE ALL ON SCHEMA archivo2026 FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA archivo2026 TO authenticated;

-- Registro de lo archivado.
CREATE TABLE IF NOT EXISTS archivo2026.resumen (
  tabla        text PRIMARY KEY,
  origen       text NOT NULL,
  filas        bigint NOT NULL,
  archivado_en timestamptz NOT NULL DEFAULT now()
);

DO $a$
DECLARE
  t       text;
  par     text[];
  n_orig  bigint;
  n_copia bigint;
  -- Tablas de la natillera 2026 (todas menos profiles, que es de otra app).
  tablas  text[] := ARRAY[
    'socios', 'periodos', 'transacciones', 'movimientos', 'movimientos_banco', 'conciliaciones',
    'prestamos', 'abonos_prestamos', 'intereses_pendientes', 'multas', 'actividades',
    'actividad_boletas', 'cargos_actividades', 'validacion_marcas', 'configuracion_natillera',
    'reglas_banco', 'aprendizaje_cuentas_origen', 'perfiles_natillera', 'natillera_usuarios'];
  -- Resultado congelado de las vistas de cierre: {nombre en el archivo, vista}.
  vistas  text[] := ARRAY[
    ['liquidacion_anual', 'vw_liquidacion_anual'],
    ['saldo_por_socio', 'vw_saldo_por_socio'],
    ['totales_globales', 'vw_totales_globales'],
    ['matriz_ahorro', 'vw_matriz_ahorro'],
    ['matriz_actividades', 'vw_matriz_actividades'],
    ['matriz_prestamos', 'vw_matriz_prestamos'],
    ['actividades_resumen', 'vw_actividades_resumen'],
    ['banco_resumen', 'vw_banco_resumen'],
    ['conciliacion_bancaria', 'vw_conciliacion_bancaria'],
    ['panel_financiero', 'vw_panel_financiero'],
    ['panel_ahorro_periodo', 'vw_panel_ahorro_periodo'],
    ['prestamos_referidos', 'vw_prestamos_referidos']];
BEGIN
  FOREACH t IN ARRAY tablas LOOP
    IF to_regclass('archivo2026.' || t) IS NULL THEN
      EXECUTE format('CREATE TABLE archivo2026.%I AS TABLE public.%I', t, t);
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n_orig;
      EXECUTE format('SELECT count(*) FROM archivo2026.%I', t) INTO n_copia;
      IF n_orig <> n_copia THEN
        RAISE EXCEPTION 'La copia de % no cuadra (% en 2026, % en el archivo). No se guardó nada.', t, n_orig, n_copia;
      END IF;
      INSERT INTO archivo2026.resumen (tabla, origen, filas) VALUES (t, 'public.' || t, n_copia);
    END IF;
  END LOOP;

  FOREACH par SLICE 1 IN ARRAY vistas LOOP
    IF to_regclass('archivo2026.' || par[1]) IS NULL AND to_regclass('public.' || par[2]) IS NOT NULL THEN
      EXECUTE format('CREATE TABLE archivo2026.%I AS SELECT * FROM public.%I', par[1], par[2]);
      EXECUTE format('SELECT count(*) FROM archivo2026.%I', par[1]) INTO n_copia;
      INSERT INTO archivo2026.resumen (tabla, origen, filas) VALUES (par[1], 'public.' || par[2] || ' (resultado al cierre)', n_copia);
    END IF;
  END LOOP;

  -- Solo lectura: la administración ve todo el archivo.
  FOR t IN SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'archivo2026'::regnamespace AND c.relkind = 'r' LOOP
    EXECUTE format('ALTER TABLE archivo2026.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON archivo2026.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON archivo2026.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS admin_lee ON archivo2026.%I', t);
    EXECUTE format('CREATE POLICY admin_lee ON archivo2026.%I FOR SELECT TO authenticated USING (public.natillera_puede_escribir())', t);
  END LOOP;
END
$a$;

-- Cada socio puede consultar su propia liquidación y su saldo de 2026.
DROP POLICY IF EXISTS socio_lee ON archivo2026.liquidacion_anual;
CREATE POLICY socio_lee ON archivo2026.liquidacion_anual FOR SELECT TO authenticated
  USING (id = (SELECT socio_id FROM public.perfiles_natillera WHERE user_id = auth.uid() LIMIT 1));
DROP POLICY IF EXISTS socio_lee ON archivo2026.saldo_por_socio;
CREATE POLICY socio_lee ON archivo2026.saldo_por_socio FOR SELECT TO authenticated
  USING (id = (SELECT socio_id FROM public.perfiles_natillera WHERE user_id = auth.uid() LIMIT 1));

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: qué quedó archivado y si alguien quedó sin marcar como pagado.
SELECT tabla, origen, filas, archivado_en FROM archivo2026.resumen ORDER BY origen LIKE '%cierre%', tabla;
SELECT count(*) FILTER (WHERE liquidacion_pagada_en IS NULL) AS sin_pagar,
       count(*) AS socios
  FROM public.socios WHERE tipo = 'persona' AND estado = 'activo';
