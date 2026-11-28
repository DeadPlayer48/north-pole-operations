-- ============================================================================
-- NORTH POLE OPERATIONS ENGINE - ENTREGA TRANSACCIONAL ACID EN TIEMPO REAL
-- ============================================================================
-- Demuestra control de concurrencia pesimista (SELECT ... FOR UPDATE),
-- atomicidad de inventario, SAVEPOINT y reversión parcial controlada
-- ante imprevistos en chimenea (alarma o mascota).
-- ============================================================================

USE north_pole_db;

-- ----------------------------------------------------------------------------
-- SECCIÓN 1: PROCEDIMIENTO ALMACENADO PARA EJECUCIÓN DESDE LA WEB O CLI
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS sp_procesar_entrega;

DELIMITER $$

CREATE PROCEDURE sp_procesar_entrega(
    IN p_carga_id INT,
    IN p_desperto_mascota BOOLEAN
)
BEGIN
    DECLARE v_regalo_id INT DEFAULT NULL;
    DECLARE v_estado_actual VARCHAR(50) DEFAULT NULL;
    DECLARE v_stock_actual INT DEFAULT 0;

    -- Handler ante errores inesperados de SQL: revierte todo y propaga error
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    SET autocommit = 0;
    START TRANSACTION;

    -- 1. Bloqueo pesimista sobre el paquete y su asignación en trineo
    SELECT
        tc.regalo_id,
        el.estado_paquete
    INTO
        v_regalo_id,
        v_estado_actual
    FROM trineo_carga tc
    INNER JOIN entregas_logistica el
        ON el.carga_id = tc.carga_id
    WHERE tc.carga_id = p_carga_id
    FOR UPDATE;

    -- Validar existencia del registro
    IF v_regalo_id IS NULL THEN
        ROLLBACK;
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'ERROR: El carga_id especificado no existe en trineo_carga / entregas_logistica.';
    END IF;

    -- 2. Prevención estricta de entregas duplicadas
    IF v_estado_actual = 'Entregado en Chimenea' THEN
        ROLLBACK;
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'BLOQUEO ACID: El paquete ya fue marcado como Entregado en Chimenea. Entrega duplicada rechazada.';
    END IF;

    -- 3. Bloqueo de inventario del regalo y validación de stock disponible
    SELECT stock_disponible
    INTO v_stock_actual
    FROM regalos
    WHERE regalo_id = v_regalo_id
    FOR UPDATE;

    IF v_stock_actual <= 0 THEN
        ROLLBACK;
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'ERROR ACID: Stock insuficiente para despachar el regalo.';
    END IF;

    -- 4. Registro previo al descenso + SAVEPOINT para poder revertir descuento y entrega
    UPDATE entregas_logistica
    SET observaciones = 'Descenso iniciado hacia chimenea (bloqueo activo)'
    WHERE carga_id = p_carga_id;

    SAVEPOINT regalo_depositado;

    -- 5. Descuento atómico de stock y marcado tentativo de entrega
    UPDATE regalos
    SET stock_disponible = stock_disponible - 1
    WHERE regalo_id = v_regalo_id;

    UPDATE entregas_logistica
    SET
        estado_paquete = 'Entregado en Chimenea',
        fecha_entrega = NOW(),
        observaciones = 'Depósito ejecutado en chimenea; verificando sensores'
    WHERE carga_id = p_carga_id;

    -- 6. Evaluación condicional de incidente en chimenea
    IF p_desperto_mascota = TRUE THEN
        -- Reversión parcial al SAVEPOINT: recupera stock y revierte estado tentativo
        ROLLBACK TO SAVEPOINT regalo_depositado;

        -- Se registra intento fallido para reintento y se confirma la transacción
        UPDATE entregas_logistica
        SET
            estado_paquete = 'Fallido por Alarma o Mascota',
            fecha_entrega = NULL,
            observaciones = 'ROLLBACK TO SAVEPOINT: Mascota despierta o alarma sonora; pasa a Reintento'
        WHERE carga_id = p_carga_id;

        COMMIT;

        SELECT
            p_carga_id AS carga_id,
            v_regalo_id AS regalo_id,
            'Fallido por Alarma o Mascota' AS estado_final,
            'ROLLBACK TO SAVEPOINT regalo_depositado -> COMMIT' AS flujo_acid,
            (SELECT stock_disponible FROM regalos WHERE regalo_id = v_regalo_id) AS stock_restante;
    ELSE
        -- Confirmación definitiva de entrega y descuento de stock
        UPDATE entregas_logistica
        SET observaciones = 'Entrega confirmada sin incidentes (ACID COMMIT)'
        WHERE carga_id = p_carga_id;

        COMMIT;

        SELECT
            p_carga_id AS carga_id,
            v_regalo_id AS regalo_id,
            'Entregado en Chimenea' AS estado_final,
            'SAVEPOINT regalo_depositado -> COMMIT' AS flujo_acid,
            (SELECT stock_disponible FROM regalos WHERE regalo_id = v_regalo_id) AS stock_restante;
    END IF;

    SET autocommit = 1;
END$$

DELIMITER ;


-- ----------------------------------------------------------------------------
-- SECCIÓN 2: SCRIPT TRANSACCIONAL DIRECTO (DEMOSTRACIÓN PASO A PASO EN CLI)
-- ----------------------------------------------------------------------------
/*
-- Ejemplo ejecutable directamente en consola MySQL para un carga_id pendiente:
SET autocommit = 0;
START TRANSACTION;

-- 1) Bloqueo pesimista para evitar concurrencia/duplicidad sobre carga_id = 1
SELECT tc.carga_id, tc.regalo_id, el.estado_paquete, r.stock_disponible
FROM trineo_carga tc
INNER JOIN entregas_logistica el ON el.carga_id = tc.carga_id
INNER JOIN regalos r ON r.regalo_id = tc.regalo_id
WHERE tc.carga_id = 1
FOR UPDATE;

-- 2) Preparar punto de salvaguarda antes de descontar inventario y entregar
UPDATE entregas_logistica
SET observaciones = 'Descenso iniciado hacia chimenea'
WHERE carga_id = 1 AND estado_paquete <> 'Entregado en Chimenea';

SAVEPOINT regalo_depositado;

-- 3) Descontar inventario y marcar entrega tentativa
UPDATE regalos r
INNER JOIN trineo_carga tc ON tc.regalo_id = r.regalo_id
SET r.stock_disponible = r.stock_disponible - 1
WHERE tc.carga_id = 1 AND r.stock_disponible > 0;

UPDATE entregas_logistica
SET estado_paquete = 'Entregado en Chimenea',
    fecha_entrega = NOW()
WHERE carga_id = 1 AND estado_paquete <> 'Entregado en Chimenea';

-- 4A) Escenario A: Despertó la mascota (reversión parcial al SAVEPOINT recupera stock)
ROLLBACK TO SAVEPOINT regalo_depositado;
UPDATE entregas_logistica
SET estado_paquete = 'Fallido por Alarma o Mascota',
    fecha_entrega = NULL,
    observaciones = 'Reintento requerido: alarma o mascota detectada'
WHERE carga_id = 1;
COMMIT;

-- 4B) Escenario B: Entrega limpia sin incidentes
-- COMMIT;

-- Restaurar autocommit al finalizar sesión interactiva
SET autocommit = 1;
*/
