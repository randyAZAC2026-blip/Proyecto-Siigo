-- ============================================================
-- Natillera — Juan Jaramillo: utilidad de actividades ajustada a $146.333
--
-- Lo calculado era $161.499 (promedio por boleta). Se ajusta a mano a
-- $146.333; la diferencia ($15.166) no se le paga.
-- REQUISITO: correr antes supabase-ajuste-utilidades.sql (crea la columna
-- socios.ajuste_utilidades y la usa en la liquidación). Se puede quitar desde
-- el recibo con el botón ↺ o volviendo a correr con valor NULL.
-- ============================================================

UPDATE public.socios
   SET ajuste_utilidades = ajuste_utilidades
         || jsonb_build_object('actividades', 146333, 'motivo_actividades', 'Ajuste acordado: $146.333')
 WHERE id = 89;

-- Verificación
SELECT nombre, utilidad_actividades, utilidad_actividades_bruta, neto_a_recibir
  FROM public.vw_liquidacion_anual WHERE id = 89;
