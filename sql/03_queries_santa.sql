-- ============================================================================
-- NORTH POLE OPERATIONS ENGINE - CONSULTAS ESTRATÉGICAS DE SANTA (MySQL 8.0+)
-- ============================================================================
USE north_pole_db;

-- ----------------------------------------------------------------------------
-- CONSULTA 1 (JOINs y Agregación):
-- Total de regalos producidos/asignados por taller y promedio de eficiencia de
-- los duendes asignados, usando INNER JOIN, GROUP BY y HAVING para filtrar
-- talleres de alta producción.
-- ----------------------------------------------------------------------------
SELECT
    t.taller_id,
    t.nombre_taller,
    t.especialidad,
    t.capacidad_diaria,
    COUNT(DISTINCT d.duende_id) AS total_duendes,
    ROUND(AVG(d.nivel_eficiencia), 2) AS promedio_eficiencia_duendes,
    COUNT(DISTINCT r.regalo_id) AS modelos_regalo_catalogo,
    COUNT(DISTINCT tc.carga_id) AS total_regalos_asignados_trineo
FROM talleres t
INNER JOIN duendes d
    ON d.taller_id = t.taller_id
INNER JOIN regalos r
    ON r.taller_origen_id = t.taller_id
INNER JOIN trineo_carga tc
    ON tc.regalo_id = r.regalo_id
GROUP BY
    t.taller_id,
    t.nombre_taller,
    t.especialidad,
    t.capacidad_diaria
HAVING
    COUNT(DISTINCT tc.carga_id) >= 55
    AND AVG(d.nivel_eficiencia) >= 75.00
ORDER BY
    total_regalos_asignados_trineo DESC,
    promedio_eficiencia_duendes DESC;


-- ----------------------------------------------------------------------------
-- CONSULTA 2 (Transformación y Nulos):
-- Reporte de niños con cartas procesadas, limpiando nombres con UPPER(TRIM(...)),
-- formateando fechas heterogéneas con STR_TO_DATE + DATE_FORMAT y reemplazando
-- coordenadas nulas con COALESCE(coordenadas_gps, 'Entrega por Ventana').
-- ----------------------------------------------------------------------------
SELECT
    cd.carta_id,
    n.nino_id,
    UPPER(TRIM(n.nombre_completo)) AS nombre_nino_limpio,
    n.pais,
    n.ciudad,
    COALESCE(n.coordenadas_gps, 'Entrega por Ventana') AS punto_entrega,
    r.nombre_juguete,
    cd.canal_recepcion,
    cd.fecha_envio AS fecha_raw,
    DATE_FORMAT(
        COALESCE(
            STR_TO_DATE(cd.fecha_envio, '%Y-%m-%d %H:%i:%s'),
            STR_TO_DATE(cd.fecha_envio, '%d/%m/%Y %H:%i:%s'),
            STR_TO_DATE(cd.fecha_envio, '%Y/%m/%d %H:%i:%s')
        ),
        '%d/%m/%Y %H:%i'
    ) AS fecha_formateada
FROM cartas_deseos cd
INNER JOIN ninos n
    ON n.nino_id = cd.nino_id
INNER JOIN regalos r
    ON r.regalo_id = cd.regalo_id
WHERE cd.procesada = TRUE
ORDER BY cd.carta_id ASC
LIMIT 100;


-- ----------------------------------------------------------------------------
-- CONSULTA 3 (Operaciones de Conjuntos):
-- Unificación del catálogo general de entregas solicitadas en 'App Polo Norte'
-- y entregas recibidas por 'Correo Postal' sin duplicar niños usando UNION.
-- ----------------------------------------------------------------------------
SELECT
    n.nino_id,
    UPPER(TRIM(n.nombre_completo)) AS nombre_nino,
    n.pais,
    n.ciudad,
    n.comportamiento
FROM ninos n
INNER JOIN cartas_deseos cd
    ON cd.nino_id = n.nino_id
WHERE cd.canal_recepcion = 'App Polo Norte'

UNION

SELECT
    n.nino_id,
    UPPER(TRIM(n.nombre_completo)) AS nombre_nino,
    n.pais,
    n.ciudad,
    n.comportamiento
FROM ninos n
INNER JOIN cartas_deseos cd
    ON cd.nino_id = n.nino_id
WHERE cd.canal_recepcion = 'Correo Postal'
ORDER BY nino_id ASC;


-- ----------------------------------------------------------------------------
-- CONSULTA 4 (Diferencia de Conjuntos):
-- Identificación de niños clasificados como 'Nice' que solicitaron regalo
-- pero que AÚN NO tienen su paquete cargado en trineo_carga.
-- ----------------------------------------------------------------------------

-- Versión A (Universal - Compatible con todas las versiones de MySQL 8.0+):
SELECT DISTINCT
    n.nino_id,
    UPPER(TRIM(n.nombre_completo)) AS nombre_nino,
    n.pais,
    n.ciudad,
    n.prioridad_comportamiento
FROM ninos n
INNER JOIN cartas_deseos cd
    ON cd.nino_id = n.nino_id
LEFT JOIN trineo_carga tc
    ON tc.nino_id = n.nino_id
WHERE n.comportamiento = 'Nice'
  AND tc.carga_id IS NULL
ORDER BY n.prioridad_comportamiento DESC, n.nino_id ASC;

/*
-- Versión B (Operador EXCEPT nativo - Compatible con MySQL 8.0.31+ / MariaDB 10.3+):
SELECT
    n.nino_id,
    UPPER(TRIM(n.nombre_completo)) AS nombre_nino,
    n.pais,
    n.ciudad,
    n.prioridad_comportamiento
FROM ninos n
INNER JOIN cartas_deseos cd
    ON cd.nino_id = n.nino_id
WHERE n.comportamiento = 'Nice'

EXCEPT

SELECT
    n.nino_id,
    UPPER(TRIM(n.nombre_completo)) AS nombre_nino,
    n.pais,
    n.ciudad,
    n.prioridad_comportamiento
FROM ninos n
INNER JOIN trineo_carga tc
    ON tc.nino_id = n.nino_id
ORDER BY prioridad_comportamiento DESC, nino_id ASC;
*/


-- ----------------------------------------------------------------------------
-- CONSULTA 5 (Lógica Condicional):
-- Clasificación de la carga del trineo por sector según el peso y volumen
-- total de los regalos usando CASE WHEN.
-- ----------------------------------------------------------------------------
SELECT
    tc.sector_trineo,
    COUNT(tc.carga_id) AS total_paquetes,
    ROUND(SUM(r.peso_kg), 2) AS peso_total_kg,
    SUM(r.volumen_cm3) AS volumen_total_cm3,
    CASE
        WHEN SUM(r.peso_kg) > 1820 OR SUM(r.volumen_cm3) > 6100000
            THEN 'Requiere Impulso de Rudolf'
        WHEN SUM(r.peso_kg) >= 1700 OR SUM(r.volumen_cm3) >= 5700000
            THEN 'Carga Pesada'
        ELSE 'Carga Ligera'
    END AS clasificacion_carga
FROM trineo_carga tc
INNER JOIN regalos r
    ON r.regalo_id = tc.regalo_id
GROUP BY tc.sector_trineo
ORDER BY peso_total_kg DESC;
