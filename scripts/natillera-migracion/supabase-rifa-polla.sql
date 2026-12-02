-- ============================================================
-- Natillera — Rifa polla mensual
--
-- Una actividad "Rifa polla <mes> <año>" por cada periodo con pagos de rifa
-- (concepto RIFA_CHANCE) y una boleta por cada pago, unida a su transacción.
-- Premio mayor propuesto: $100.000. Los ganadores se marcan después.
-- Solo inserta; se puede correr más de una vez sin duplicar.
-- ============================================================

-- Periodo → mes: DICIEMBRE (orden 1) es diciembre de 2025; ENERO (orden 2) es enero de 2026, etc.
WITH per AS (
  SELECT p.id, p.nombre, p.orden,
         make_date(CASE WHEN p.orden = 1 THEN 2025 ELSE 2026 END,
                   CASE WHEN p.orden = 1 THEN 12 ELSE p.orden - 1 END, 1) AS mes
    FROM public.periodos p
   WHERE p.orden <> 1  -- no hubo rifa polla en diciembre 2025: el ciclo va de enero a noviembre
     AND EXISTS (SELECT 1 FROM public.transacciones t WHERE t.concepto = 'RIFA_CHANCE' AND t.periodo_id = p.id)
)
INSERT INTO public.actividades (nombre, tipo, descripcion, fecha_evento, valor_boleta, premios, estado, notas)
SELECT 'Rifa polla ' || lower(per.nombre) || ' ' || to_char(per.mes, 'YYYY'),
       'rifa',
       'Rifa polla mensual: $5.000 por boleta.',
       (per.mes + interval '1 month' - interval '1 day')::date,
       5000,
       '{"mayor": 100000}'::jsonb,
       CASE WHEN per.mes >= date '2026-10-01' THEN 'activa' ELSE 'cerrada' END,
       'Creada con los pagos de rifa (RIFA_CHANCE) del periodo ' || per.nombre || '. Ganador por asignar.'
  FROM per
 WHERE NOT EXISTS (SELECT 1 FROM public.actividades a
                    WHERE a.nombre = 'Rifa polla ' || lower(per.nombre) || ' ' || to_char(per.mes, 'YYYY'));

-- Una boleta por pago. Si la actividad ya tiene boletas, no se toca.
WITH per AS (
  SELECT p.id, 'Rifa polla ' || lower(p.nombre) || ' ' ||
         CASE WHEN p.orden = 1 THEN '2025' ELSE '2026' END AS nombre_actividad
    FROM public.periodos p
)
INSERT INTO public.actividad_boletas (actividad_id, numero, socio_id, pagada, fecha_pago, transaccion_id, notas)
SELECT a.id,
       lpad(row_number() OVER (PARTITION BY a.id ORDER BY t.fecha_pago, t.id)::text, 3, '0'),
       t.socio_id::int,
       true,
       t.fecha_pago,
       t.id::int,
       'Aportó $' || replace(to_char(t.valor, 'FM999,999,999'), ',', '.')
  FROM public.transacciones t
  JOIN per ON per.id = t.periodo_id
  JOIN public.actividades a ON a.nombre = per.nombre_actividad
 WHERE t.concepto = 'RIFA_CHANCE'
   AND NOT EXISTS (SELECT 1 FROM public.actividad_boletas b WHERE b.actividad_id = a.id);

-- Verificación: boletas y total por actividad contra los pagos de rifa del periodo.
SELECT a.nombre, a.estado,
       count(b.id) AS boletas,
       sum(t.valor) AS total_boletas,
       (SELECT sum(x.valor) FROM public.transacciones x JOIN public.periodos p ON p.id = x.periodo_id
         WHERE x.concepto = 'RIFA_CHANCE'
           AND 'Rifa polla ' || lower(p.nombre) || ' ' || CASE WHEN p.orden = 1 THEN '2025' ELSE '2026' END = a.nombre) AS total_pagos
  FROM public.actividades a
  JOIN public.actividad_boletas b ON b.actividad_id = a.id
  JOIN public.transacciones t ON t.id = b.transaccion_id
 WHERE a.nombre LIKE 'Rifa polla %'
 GROUP BY a.id, a.nombre, a.estado, a.fecha_evento
 ORDER BY a.fecha_evento;
