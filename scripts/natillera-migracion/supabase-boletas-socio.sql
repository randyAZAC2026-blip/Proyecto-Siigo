-- Lectura de rifas/actividades para todos los usuarios de la natillera.
--
-- La liquidación descuenta las boletas sin pagar (motorLiquidacion.js). Hasta
-- ahora actividad_boletas y actividades solo se leían con
-- natillera_puede_escribir() (admin/tesorero), así que en "Mi liquidación" el
-- socio no veía sus boletas y su neto no cuadraba con el del administrador.
--
-- Se les da el mismo nivel de lectura que ya tienen transacciones, préstamos
-- y abonos (natillera_es_usuario()). Escribir sigue siendo solo admin/tesorero.
--
-- Supabase → SQL Editor → pegar y ejecutar. Se puede correr varias veces.

DROP POLICY IF EXISTS actividad_boletas_select_usuarios ON public.actividad_boletas;
CREATE POLICY actividad_boletas_select_usuarios ON public.actividad_boletas
  FOR SELECT TO authenticated
  USING (public.natillera_es_usuario());

DROP POLICY IF EXISTS actividades_select_usuarios ON public.actividades;
CREATE POLICY actividades_select_usuarios ON public.actividades
  FOR SELECT TO authenticated
  USING (public.natillera_es_usuario());
