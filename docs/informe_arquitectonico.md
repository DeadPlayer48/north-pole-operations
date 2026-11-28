# Informe Arquitectónico: North Pole Operations Engine

**Autor:** Ingeniería Senior de Bases de Datos Relacionales  
**Motor:** MySQL 8.0+ (InnoDB)  
**Objetivo:** Diseño normalizado en 3FN y control transaccional ACID para la operación logística de Nochebuena.

---

## 1. Justificación Formal del Proceso de Normalización (Tabla Plana $\rightarrow$ 1FN $\rightarrow$ 2FN $\rightarrow$ 3FN)

El punto de partida documentado en `north_pole_staging.operaciones_polo_plana` concentra en una sola relación atributos heterogéneos de niños, cartas de deseos, juguetes, talleres, duendes, carga del trineo y logística de entrega. Mantener dicha tabla plana introduce graves anomalías operativas:

- **Anomalía de Inserción:** No es posible registrar un nuevo taller o un duende recién contratado hasta que exista al menos un niño con un regalo asignado y una ruta en el trineo.
- **Anomalía de Actualización:** Si cambia el supervisor de un taller o la zona horaria de un niño, debe actualizarse la información en cientos o miles de filas redundantes; una actualización parcial genera inconsistencias.
- **Anomalía de Borrado:** Al eliminar el registro de una entrega cancelada de un niño, puede perderse el último rastro del juguete fabricado o del duende asignado.

### Paso 1: Primera Forma Normal (1FN) — Atomicidad y Eliminación de Grupos Repetitivos
En la tabla plana original, el campo `regalos_solicitados_lista` almacena múltiples juguetes separados por comas en una misma celda, lo cual impide indexar demandas individuales o validar integridad referencial sobre stock.
- **Transformación aplicada:** Se descompone todo atributo multivaluado en filas atómicas y se define una clave primaria única por entidad. La relación muchos-a-muchos entre niños y regalos solicitados se materializa en la tabla `cartas_deseos(carta_id, nino_id, regalo_id, canal_recepcion, fecha_envio, procesada)`, garantizando que cada celda contenga un único valor escalar.

### Paso 2: Segunda Forma Normal (2FN) — Eliminación de Dependencias Parciales
Para relaciones con claves compuestas o asociaciones entre entidades (`cartas_deseos` y `trineo_carga` respecto a la pareja `(nino_id, regalo_id)`), todo atributo no clave debe depender funcionalmente de la clave completa y no de solo una fracción de ella.
- **Transformación aplicada:**
  - Atributos propios del niño (`nombre_completo`, `pais`, `ciudad`, `coordenadas_gps`, `zona_horaria`, `comportamiento`, `prioridad_comportamiento`) dependen exclusivamente de `nino_id` y se aíslan en `ninos`.
  - Atributos propios del juguete (`nombre_juguete`, `categoria`, `materiales_requeridos`, `stock_disponible`, `peso_kg`, `volumen_cm3`, `estado_empaque`, `taller_origen_id`) dependen exclusivamente de `regalo_id` y pasan a `regalos`.
  - Las entidades de asignación logística se separan en `trineo_carga(carga_id, ...)` y `entregas_logistica(entrega_id, carga_id UNIQUE, ...)`.

### Paso 3: Tercera Forma Normal (3FN) — Eliminación de Dependencias Transitivas
Una relación en 2FN está en 3FN si ningún atributo no clave depende transitivamente de la clave primaria a través de otro atributo no clave ($PK \rightarrow A \rightarrow B$).
- **Transformación aplicada:**
  - En la tabla plana, `duende_id` o `regalo_id` arrastraban atributos del taller (`nombre_taller`, `especialidad`, `capacidad_diaria`, `supervisor`). Se extrae la entidad independiente `talleres(taller_id, ...)` y tanto `duendes.taller_id` como `regalos.taller_origen_id` referencian `talleres(taller_id)` mediante llaves foráneas con reglas `ON UPDATE CASCADE ON DELETE RESTRICT`.
  - Los atributos logísticos de ruta y estado (`ruta_renos`, `estado_paquete`, `observaciones`, `fecha_entrega`) se separan de la carga física del trineo (`trineo_carga`) hacia `entregas_logistica`, imponiendo una restricción `UNIQUE(carga_id)` que garantiza cardinalidad 1:1 estricta sin duplicación de entregas.
  - Se conservan `pais`, `ciudad` y `zona_horaria` en `ninos` debido a que el nombre de una ciudad no determina unívocamente al país ni a su huso horario en todas las jurisdicciones globales, manteniendo consultas geográficas directas sin joins adicionales y con índices compuestos (`idx_ninos_comportamiento_geo`).

---

## 2. Estrategia de Consistencia ACID vs. NoSQL

Durante la ventana crítica de Nochebuena, el sistema procesa miles de operaciones concurrentes de descarga de trineo y actualización de inventario. Elegir el paradigma de persistencia correcto depende de la naturaleza de cada flujo de datos:

### Por qué MySQL (ACID) es Indispensable para Inventario y Entregas
El núcleo transaccional de `north_pole_db` exige garantías estrictas **ACID** sobre el motor **InnoDB**:

1. **Atomicidad (`START TRANSACTION` / `SAVEPOINT` / `ROLLBACK TO SAVEPOINT`):**  
   El descuento de inventario en `regalos` y la confirmación de entrega en `entregas_logistica` deben ocurrir como una unidad indivisible. Si durante el descenso por la chimenea se activa una alarma o despierta una mascota (`p_desperto_mascota = TRUE`), el uso de `ROLLBACK TO SAVEPOINT regalo_depositado` revierte automáticamente la deducción de stock y el estado tentativo `'Entregado en Chimenea'`, registrando `'Fallido por Alarma o Mascota'` antes del `COMMIT`. Así nunca se pierde stock ni se reportan falsos positivos.
2. **Consistencia e Integridad Referencial (`CHECK`, `UNIQUE`, `FK`):**  
   Las restricciones `CHECK (stock_disponible >= 0)`, `UNIQUE (carga_id)` en `entregas_logistica` y `ON DELETE RESTRICT` garantizan a nivel de motor que la base nunca transicione a un estado inválido (stock negativo o doble entrega de un mismo `carga_id`), sin depender únicamente de validaciones en la capa web.
3. **Aislamiento y Bloqueo Pesimista (`SELECT ... FOR UPDATE`):**  
   Si dos procesos o duendes de despacho consultan simultáneamente el mismo `carga_id`, `SELECT ... FOR UPDATE` bloquea la fila en InnoDB hasta finalizar la transacción en curso. El segundo hilo queda serializado y, al leer el estado ya actualizado a `'Entregado en Chimenea'`, aborta de inmediato impidiendo entregas duplicadas.
4. **Durabilidad:**  
   Una vez ejecutado `COMMIT`, los *redo logs* de InnoDB aseguran la persistencia de cada entrega confirmada incluso ante fallos eléctricos en el Polo Norte.

### Cuándo Utilizar NoSQL (Consistencia Eventual) como Complemento
Un motor NoSQL (p. ej., **MongoDB**, **Cassandra** o **Redis Streams** bajo el modelo **BASE / consistencia eventual**) **no** es adecuado para el libro mayor de entregas ni el control de stock porque:
- La ausencia de bloqueos multi-fila o transacciones estrictas de baja latencia favorece condiciones de carrera (*race conditions*), provocando doble despacho de un mismo regalo o descuadres de inventario.
- No obstante, una arquitectura híbrida en producción utilizaría **NoSQL / Series Temporales** exclusivamente para **telemetría masiva de rastreo GPS del trineo** (altitud, velocidad de los renos, temperatura del aire cada 100 ms), donde perder o retrasar milisegundos un punto de coordenada no afecta la integridad financiera ni logística, mientras **MySQL 8.0 ACID** gobierna el 100% de las órdenes, inventario y entregas confirmadas.
