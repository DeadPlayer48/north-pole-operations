-- ============================================================================
-- NORTH POLE OPERATIONS ENGINE - ESQUEMA RELACIONAL EN 3FN (MySQL 8.0+)
-- ============================================================================
-- Incluye:
--   1. Base temporal `north_pole_staging` con la tabla plana no normalizada
--      `operaciones_polo_plana` (punto de partida antes de 1FN, 2FN y 3FN).
--   2. Base productiva `north_pole_db` completamente normalizada en 3FN.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PARTE 1: TABLA PLANA INICIAL (DEMOSTRACIÓN DE PARTIDA NO NORMALIZADA)
-- ----------------------------------------------------------------------------
CREATE DATABASE IF NOT EXISTS north_pole_staging
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE north_pole_staging;

DROP TABLE IF EXISTS operaciones_polo_plana;

-- Esta tabla viola 1FN (grupos repetitivos en regalos_solicitados_lista),
-- 2FN (atributos del taller y del duende dependen solo de parte de la clave)
-- y 3FN (dependencias transitivas como ciudad -> pais, zona_horaria).
CREATE TABLE operaciones_polo_plana (
    registro_id INT AUTO_INCREMENT PRIMARY KEY,
    -- Datos mezclados del niño (dependencias transitivas y falta de atomicidad)
    nino_id_legacy INT,
    nombre_nino VARCHAR(150),
    pais_nino VARCHAR(80),
    ciudad_nino VARCHAR(80),
    zona_horaria_ciudad VARCHAR(50),
    coordenadas_gps VARCHAR(60),
    comportamiento VARCHAR(20),
    prioridad_comportamiento INT,
    -- Violación de 1FN: lista multivaluada separada por comas
    regalos_solicitados_lista TEXT,
    -- Violación de 2FN/3FN: datos redundantes de carta, regalo, taller y duende
    canal_recepcion VARCHAR(50),
    fecha_envio VARCHAR(40),
    nombre_juguete VARCHAR(150),
    categoria_juguete VARCHAR(80),
    materiales_requeridos VARCHAR(255),
    stock_disponible INT,
    peso_kg DECIMAL(8,2),
    volumen_cm3 INT,
    taller_nombre VARCHAR(100),
    taller_especialidad VARCHAR(50),
    taller_capacidad INT,
    taller_supervisor VARCHAR(120),
    duende_asignado VARCHAR(120),
    duende_rol VARCHAR(50),
    duende_eficiencia DECIMAL(5,2),
    -- Datos logísticos mezclados en la misma fila
    sector_trineo VARCHAR(50),
    ruta_renos VARCHAR(80),
    estado_paquete VARCHAR(50),
    observaciones VARCHAR(255),
    fecha_entrega DATETIME
) ENGINE=InnoDB;


-- ----------------------------------------------------------------------------
-- PARTE 2: ESQUEMA DEFINITIVO EN TERCERA FORMA NORMAL (3FN)
-- ----------------------------------------------------------------------------
DROP DATABASE IF EXISTS north_pole_db;
CREATE DATABASE north_pole_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE north_pole_db;

-- 1. Tabla `talleres`: Unidades productivas del Polo Norte
CREATE TABLE talleres (
    taller_id INT AUTO_INCREMENT PRIMARY KEY,
    nombre_taller VARCHAR(100) NOT NULL,
    especialidad VARCHAR(50) NOT NULL,
    capacidad_diaria INT NOT NULL DEFAULT 100,
    supervisor VARCHAR(120) NOT NULL,
    CONSTRAINT uq_talleres_nombre UNIQUE (nombre_taller),
    CONSTRAINT chk_talleres_especialidad CHECK (
        especialidad IN ('Carpintería', 'Electrónica', 'Empaque', 'Control de Calidad')
    ),
    CONSTRAINT chk_talleres_capacidad CHECK (capacidad_diaria > 0)
) ENGINE=InnoDB;

-- 2. Tabla `duendes`: Personal asignado a un taller específico (FK -> talleres)
CREATE TABLE duendes (
    duende_id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL,
    rol VARCHAR(50) NOT NULL,
    nivel_eficiencia DECIMAL(5,2) NOT NULL DEFAULT 80.00,
    taller_id INT NOT NULL,
    CONSTRAINT chk_duendes_rol CHECK (
        rol IN ('Carpintería', 'Electrónica', 'Empaque', 'Control de Calidad')
    ),
    CONSTRAINT chk_duendes_eficiencia CHECK (nivel_eficiencia >= 1 AND nivel_eficiencia <= 100),
    CONSTRAINT fk_duendes_taller FOREIGN KEY (taller_id)
        REFERENCES talleres (taller_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 3. Tabla `ninos`: Destinatarios globales (coordenadas_gps NULL = sin chimenea)
CREATE TABLE ninos (
    nino_id INT AUTO_INCREMENT PRIMARY KEY,
    nombre_completo VARCHAR(150) NOT NULL,
    pais VARCHAR(80) NOT NULL,
    ciudad VARCHAR(80) NOT NULL,
    coordenadas_gps VARCHAR(60) NULL DEFAULT NULL,
    zona_horaria VARCHAR(50) NOT NULL,
    comportamiento VARCHAR(20) NOT NULL DEFAULT 'Nice',
    prioridad_comportamiento INT NOT NULL DEFAULT 5,
    CONSTRAINT chk_ninos_comportamiento CHECK (comportamiento IN ('Nice', 'Naughty')),
    CONSTRAINT chk_ninos_prioridad CHECK (prioridad_comportamiento BETWEEN 1 AND 10)
) ENGINE=InnoDB;

-- 4. Tabla `regalos`: Catálogo de juguetes e inventario por taller de origen
CREATE TABLE regalos (
    regalo_id INT AUTO_INCREMENT PRIMARY KEY,
    nombre_juguete VARCHAR(150) NOT NULL,
    categoria VARCHAR(80) NOT NULL,
    materiales_requeridos VARCHAR(255) NOT NULL,
    stock_disponible INT NOT NULL DEFAULT 0,
    peso_kg DECIMAL(8,2) NOT NULL,
    volumen_cm3 INT NOT NULL,
    estado_empaque VARCHAR(30) NOT NULL DEFAULT 'Pendiente',
    taller_origen_id INT NOT NULL,
    CONSTRAINT chk_regalos_stock CHECK (stock_disponible >= 0),
    CONSTRAINT chk_regalos_peso CHECK (peso_kg > 0),
    CONSTRAINT chk_regalos_volumen CHECK (volumen_cm3 > 0),
    CONSTRAINT chk_regalos_estado_empaque CHECK (
        estado_empaque IN ('Pendiente', 'Empacado', 'Controlado')
    ),
    CONSTRAINT fk_regalos_taller FOREIGN KEY (taller_origen_id)
        REFERENCES talleres (taller_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 5. Tabla `cartas_deseos`: Relación N:M descompuesta entre niños y regalos
--    `fecha_envio` usa VARCHAR(40) para aceptar formatos heterogéneos y normalizarlos luego.
CREATE TABLE cartas_deseos (
    carta_id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    regalo_id INT NOT NULL,
    canal_recepcion VARCHAR(30) NOT NULL,
    fecha_envio VARCHAR(40) NOT NULL,
    procesada BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT chk_cartas_canal CHECK (
        canal_recepcion IN ('App Polo Norte', 'Correo Postal')
    ),
    CONSTRAINT fk_cartas_nino FOREIGN KEY (nino_id)
        REFERENCES ninos (nino_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_cartas_regalo FOREIGN KEY (regalo_id)
        REFERENCES regalos (regalo_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 6. Tabla `trineo_carga`: Asignación física de regalos a sectores del trineo
CREATE TABLE trineo_carga (
    carga_id INT AUTO_INCREMENT PRIMARY KEY,
    regalo_id INT NOT NULL,
    nino_id INT NOT NULL,
    sector_trineo VARCHAR(50) NOT NULL,
    fecha_carga DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_carga_regalo FOREIGN KEY (regalo_id)
        REFERENCES regalos (regalo_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_carga_nino FOREIGN KEY (nino_id)
        REFERENCES ninos (nino_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 7. Tabla `entregas_logistica`: Seguimiento transaccional 1:1 por carga_id (UNIQUE)
CREATE TABLE entregas_logistica (
    entrega_id INT AUTO_INCREMENT PRIMARY KEY,
    carga_id INT NOT NULL,
    ruta_renos VARCHAR(80) NOT NULL,
    estado_paquete VARCHAR(50) NOT NULL DEFAULT 'Cargado en Trineo',
    observaciones VARCHAR(255) NULL DEFAULT NULL,
    fecha_entrega DATETIME NULL DEFAULT NULL,
    CONSTRAINT uq_entregas_carga UNIQUE (carga_id),
    CONSTRAINT chk_entregas_estado CHECK (
        estado_paquete IN (
            'En Taller',
            'Cargado en Trineo',
            'Entregado en Chimenea',
            'Fallido por Alarma o Mascota',
            'Reintento'
        )
    ),
    CONSTRAINT fk_entregas_carga FOREIGN KEY (carga_id)
        REFERENCES trineo_carga (carga_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- ÍNDICES DE OPTIMIZACIÓN PARA CONSULTAS OPERATIVAS Y ALERTA DE EMERGENCIA
-- ----------------------------------------------------------------------------
CREATE INDEX idx_duendes_taller ON duendes (taller_id);
CREATE INDEX idx_ninos_comportamiento_geo ON ninos (comportamiento, pais, zona_horaria, ciudad, prioridad_comportamiento);
CREATE INDEX idx_regalos_taller ON regalos (taller_origen_id);
CREATE INDEX idx_cartas_nino_canal ON cartas_deseos (nino_id, canal_recepcion, procesada);
CREATE INDEX idx_carga_nino_sector ON trineo_carga (nino_id, sector_trineo);
CREATE INDEX idx_carga_regalo ON trineo_carga (regalo_id);
CREATE INDEX idx_entregas_estado ON entregas_logistica (estado_paquete);
