const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { pool, testConnection, dbConfig } = require('./db');
const { initCloudDatabase } = require('./init_db');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// 1. HEALTH CHECK
// ---------------------------------------------------------------------------
app.get('/api/health', async (req, res) => {
  try {
    const info = await testConnection();
    res.json({ ok: true, mysql: info, config: dbConfig });
  } catch (err) {
    res.status(503).json({
      ok: false,
      error: err.message,
      code: err.code,
      config: dbConfig,
    });
  }
});

// ---------------------------------------------------------------------------
// 2. DASHBOARD KPIs & MÉTRICAS EN TIEMPO REAL
// ---------------------------------------------------------------------------
app.get('/api/dashboard', async (req, res) => {
  try {
    const [[ninosStats]] = await pool.query(`
      SELECT
        COUNT(*) AS total_ninos,
        SUM(CASE WHEN comportamiento = 'Nice' THEN 1 ELSE 0 END) AS total_nice,
        SUM(CASE WHEN comportamiento = 'Naughty' THEN 1 ELSE 0 END) AS total_naughty,
        SUM(CASE WHEN coordenadas_gps IS NULL THEN 1 ELSE 0 END) AS sin_chimenea
      FROM ninos
    `);

    const [[regalosStats]] = await pool.query(`
      SELECT
        COUNT(*) AS total_modelos_regalo,
        COALESCE(SUM(stock_disponible), 0) AS stock_total
      FROM regalos
    `);

    const [[entregasStats]] = await pool.query(`
      SELECT
        COUNT(*) AS total_entregas,
        SUM(CASE WHEN estado_paquete = 'Entregado en Chimenea' THEN 1 ELSE 0 END) AS exitosas,
        SUM(CASE WHEN estado_paquete = 'Fallido por Alarma o Mascota' THEN 1 ELSE 0 END) AS fallidas,
        SUM(CASE WHEN estado_paquete IN ('En Taller', 'Cargado en Trineo', 'Reintento') THEN 1 ELSE 0 END) AS pendientes
      FROM entregas_logistica
    `);

    const [[operacionStats]] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM talleres) AS total_talleres,
        (SELECT COUNT(*) FROM duendes) AS total_duendes,
        (SELECT COUNT(*) FROM cartas_deseos) AS total_cartas
    `);

    const [porEstado] = await pool.query(`
      SELECT estado_paquete, COUNT(*) AS cantidad
      FROM entregas_logistica
      GROUP BY estado_paquete
      ORDER BY cantidad DESC
    `);

    const [porSector] = await pool.query(`
      SELECT
        tc.sector_trineo,
        COUNT(tc.carga_id) AS paquetes,
        ROUND(SUM(r.peso_kg), 2) AS peso_kg,
        CASE
          WHEN SUM(r.peso_kg) > 1820 OR SUM(r.volumen_cm3) > 6100000 THEN 'Requiere Impulso de Rudolf'
          WHEN SUM(r.peso_kg) >= 1700 OR SUM(r.volumen_cm3) >= 5700000 THEN 'Carga Pesada'
          ELSE 'Carga Ligera'
        END AS clasificacion
      FROM trineo_carga tc
      INNER JOIN regalos r ON r.regalo_id = tc.regalo_id
      GROUP BY tc.sector_trineo
      ORDER BY peso_kg DESC
    `);

    res.json({
      ok: true,
      kpis: {
        ...ninosStats,
        ...regalosStats,
        ...entregasStats,
        ...operacionStats,
      },
      porEstado,
      porSector,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 3. CRUD EN CALIENTE (NIÑOS, REGALOS Y CATÁLOGO DE TALLERES)
// ---------------------------------------------------------------------------
app.get('/api/talleres', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT taller_id, nombre_taller, especialidad, capacidad_diaria, supervisor FROM talleres ORDER BY taller_id ASC'
    );
    res.json({ ok: true, data: rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/ninos', async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    const comportamiento = (req.query.comportamiento || '').trim();
    const limit = Math.min(Number(req.query.limit || 40), 200);

    const conditions = [];
    const params = [];

    if (search) {
      conditions.push('(UPPER(TRIM(nombre_completo)) LIKE ? OR ciudad LIKE ? OR pais LIKE ?)');
      const like = `%${search.toUpperCase()}%`;
      params.push(like, `%${search}%`, `%${search}%`);
    }
    if (comportamiento === 'Nice' || comportamiento === 'Naughty') {
      conditions.push('comportamiento = ?');
      params.push(comportamiento);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT nino_id, nombre_completo, UPPER(TRIM(nombre_completo)) AS nombre_limpio,
              pais, ciudad, coordenadas_gps, zona_horaria, comportamiento, prioridad_comportamiento
       FROM ninos
       ${where}
       ORDER BY nino_id DESC
       LIMIT ?`,
      [...params, limit]
    );
    res.json({ ok: true, data: rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/ninos', async (req, res) => {
  try {
    const {
      nombre_completo,
      pais,
      ciudad,
      coordenadas_gps,
      zona_horaria,
      comportamiento = 'Nice',
      prioridad_comportamiento = 8,
    } = req.body;

    if (!nombre_completo || !pais || !ciudad || !zona_horaria) {
      return res.status(400).json({ ok: false, error: 'Nombre, país, ciudad y zona horaria son obligatorios.' });
    }

    const [result] = await pool.query(
      `INSERT INTO ninos (nombre_completo, pais, ciudad, coordenadas_gps, zona_horaria, comportamiento, prioridad_comportamiento)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        nombre_completo,
        pais.trim(),
        ciudad.trim(),
        coordenadas_gps && coordenadas_gps.trim() ? coordenadas_gps.trim() : null,
        zona_horaria.trim(),
        comportamiento,
        Number(prioridad_comportamiento),
      ]
    );

    res.status(201).json({ ok: true, nino_id: result.insertId });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.put('/api/ninos/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const {
      nombre_completo,
      pais,
      ciudad,
      coordenadas_gps,
      zona_horaria,
      comportamiento,
      prioridad_comportamiento,
    } = req.body;

    const [result] = await pool.query(
      `UPDATE ninos
       SET nombre_completo = ?, pais = ?, ciudad = ?, coordenadas_gps = ?,
           zona_horaria = ?, comportamiento = ?, prioridad_comportamiento = ?
       WHERE nino_id = ?`,
      [
        nombre_completo,
        pais,
        ciudad,
        coordenadas_gps && String(coordenadas_gps).trim() ? String(coordenadas_gps).trim() : null,
        zona_horaria,
        comportamiento,
        Number(prioridad_comportamiento),
        id,
      ]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ ok: false, error: 'Niño no encontrado.' });
    }
    res.json({ ok: true, updated: id });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.delete('/api/ninos/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [result] = await pool.query('DELETE FROM ninos WHERE nino_id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ ok: false, error: 'Niño no encontrado.' });
    }
    res.json({ ok: true, deleted: id });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.errno === 1451) {
      return res.status(409).json({
        ok: false,
        error:
          'Integridad Referencial (ON DELETE RESTRICT): No se puede eliminar este niño porque tiene cartas o paquetes asociados.',
      });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/regalos', async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    const limit = Math.min(Number(req.query.limit || 40), 200);
    const where = search ? 'WHERE r.nombre_juguete LIKE ? OR r.categoria LIKE ?' : '';
    const params = search ? [`%${search}%`, `%${search}%`, limit] : [limit];

    const [rows] = await pool.query(
      `SELECT r.*, t.nombre_taller
       FROM regalos r
       INNER JOIN talleres t ON t.taller_id = r.taller_origen_id
       ${where}
       ORDER BY r.regalo_id DESC
       LIMIT ?`,
      params
    );
    res.json({ ok: true, data: rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/regalos', async (req, res) => {
  try {
    const {
      nombre_juguete,
      categoria,
      materiales_requeridos,
      stock_disponible,
      peso_kg,
      volumen_cm3,
      estado_empaque = 'Empacado',
      taller_origen_id,
    } = req.body;

    const [result] = await pool.query(
      `INSERT INTO regalos
       (nombre_juguete, categoria, materiales_requeridos, stock_disponible, peso_kg, volumen_cm3, estado_empaque, taller_origen_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        nombre_juguete,
        categoria,
        materiales_requeridos,
        Number(stock_disponible),
        Number(peso_kg),
        Number(volumen_cm3),
        estado_empaque,
        Number(taller_origen_id),
      ]
    );
    res.status(201).json({ ok: true, regalo_id: result.insertId });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.put('/api/regalos/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { stock_disponible, estado_empaque } = req.body;
    const [result] = await pool.query(
      'UPDATE regalos SET stock_disponible = ?, estado_empaque = ? WHERE regalo_id = ?',
      [Number(stock_disponible), estado_empaque, id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ ok: false, error: 'Regalo no encontrado.' });
    }
    res.json({ ok: true, updated: id });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 4. MÓDULO SIMULADOR DE ENTREGAS ACID (START TRANSACTION / SAVEPOINT / ROLLBACK)
// ---------------------------------------------------------------------------
app.get('/api/simulator/packages', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        tc.carga_id,
        tc.sector_trineo,
        el.entrega_id,
        el.ruta_renos,
        el.estado_paquete,
        el.observaciones,
        el.fecha_entrega,
        UPPER(TRIM(n.nombre_completo)) AS nombre_nino,
        n.ciudad,
        n.pais,
        r.regalo_id,
        r.nombre_juguete,
        r.stock_disponible
      FROM trineo_carga tc
      INNER JOIN entregas_logistica el ON el.carga_id = tc.carga_id
      INNER JOIN ninos n ON n.nino_id = tc.nino_id
      INNER JOIN regalos r ON r.regalo_id = tc.regalo_id
      ORDER BY
        CASE
          WHEN el.estado_paquete IN ('Cargado en Trineo', 'Reintento', 'En Taller') THEN 0
          WHEN el.estado_paquete = 'Fallido por Alarma o Mascota' THEN 1
          ELSE 2
        END,
        tc.carga_id ASC
      LIMIT 60
    `);
    res.json({ ok: true, data: rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/simulator/deliver', async (req, res) => {
  const cargaId = Number(req.body.carga_id);
  const despertoMascota = Boolean(req.body.desperto_mascota);

  if (!cargaId) {
    return res.status(400).json({ ok: false, error: 'carga_id inválido.' });
  }

  const sqlLog = [];
  const logStep = (sql, detail, status = 'info') => {
    sqlLog.push({
      step: sqlLog.length + 1,
      timestamp: new Date().toISOString().split('T')[1].slice(0, 12),
      sql,
      detail,
      status,
    });
  };

  let conn;
  try {
    conn = await pool.getConnection();

    await conn.query('SET autocommit = 0');
    logStep('SET autocommit = 0;', 'Modo transaccional manual activado en la sesión MySQL.');

    await conn.query('START TRANSACTION');
    logStep('START TRANSACTION;', 'Transacción ACID iniciada.');

    const [lockedRows] = await conn.query(
      `SELECT tc.carga_id, tc.regalo_id, el.estado_paquete, r.nombre_juguete, r.stock_disponible
       FROM trineo_carga tc
       INNER JOIN entregas_logistica el ON el.carga_id = tc.carga_id
       INNER JOIN regalos r ON r.regalo_id = tc.regalo_id
       WHERE tc.carga_id = ?
       FOR UPDATE`,
      [cargaId]
    );
    logStep(
      `SELECT tc.carga_id, tc.regalo_id, el.estado_paquete, r.stock_disponible FROM trineo_carga tc ... WHERE tc.carga_id = ${cargaId} FOR UPDATE;`,
      'Bloqueo pesimista adquirido sobre la carga, logística e inventario del regalo.'
    );

    if (lockedRows.length === 0) {
      await conn.query('ROLLBACK');
      logStep('ROLLBACK;', `No existe el carga_id=${cargaId}. Transacción abortada.`, 'error');
      return res.status(404).json({ ok: false, error: 'Paquete no encontrado.', sql_log: sqlLog });
    }

    const pkg = lockedRows[0];
    const estadoBefore = pkg.estado_paquete;
    const stockBefore = pkg.stock_disponible;

    if (estadoBefore === 'Entregado en Chimenea') {
      await conn.query('ROLLBACK');
      logStep(
        'ROLLBACK;',
        `BLOQUEO DE DUPLICIDAD: El paquete carga_id=${cargaId} ya tiene estado 'Entregado en Chimenea'. Se aborta para impedir entrega duplicada y doble descuento de stock.`,
        'error'
      );
      return res.status(409).json({
        ok: false,
        outcome: 'DUPLICATE_BLOCKED',
        message: `Bloqueo ACID: El paquete #${cargaId} ya fue entregado anteriormente. Entrega duplicada rechazada.`,
        estado_before: estadoBefore,
        estado_after: estadoBefore,
        stock_before: stockBefore,
        stock_after: stockBefore,
        sql_log: sqlLog,
      });
    }

    if (stockBefore <= 0) {
      await conn.query('ROLLBACK');
      logStep('ROLLBACK;', `Stock insuficiente (${stockBefore}) para regalo_id=${pkg.regalo_id}.`, 'error');
      return res.status(409).json({
        ok: false,
        outcome: 'OUT_OF_STOCK',
        message: 'Stock agotado para este regalo.',
        sql_log: sqlLog,
      });
    }

    await conn.query(
      `UPDATE entregas_logistica
       SET observaciones = 'Descenso en chimenea iniciado (bloqueo ACID activo)'
       WHERE carga_id = ?`,
      [cargaId]
    );
    logStep(
      `UPDATE entregas_logistica SET observaciones = 'Descenso en chimenea iniciado...' WHERE carga_id = ${cargaId};`,
      'Registro operativo previo al punto de guardado.'
    );

    await conn.query('SAVEPOINT regalo_depositado');
    logStep(
      'SAVEPOINT regalo_depositado;',
      'Punto de salvaguarda creado antes de descontar stock y confirmar entrega.',
      'warning'
    );

    await conn.query(
      'UPDATE regalos SET stock_disponible = stock_disponible - 1 WHERE regalo_id = ?',
      [pkg.regalo_id]
    );
    logStep(
      `UPDATE regalos SET stock_disponible = stock_disponible - 1 WHERE regalo_id = ${pkg.regalo_id};`,
      `Stock descontado tentativamente (${stockBefore} -> ${stockBefore - 1}).`
    );

    await conn.query(
      `UPDATE entregas_logistica
       SET estado_paquete = 'Entregado en Chimenea',
           fecha_entrega = NOW(),
           observaciones = 'Depósito ejecutado en chimenea; verificando sensores'
       WHERE carga_id = ?`,
      [cargaId]
    );
    logStep(
      `UPDATE entregas_logistica SET estado_paquete = 'Entregado en Chimenea', fecha_entrega = NOW() WHERE carga_id = ${cargaId};`,
      'Estado actualizado tentativamente a Entregado en Chimenea.'
    );

    if (despertoMascota) {
      await conn.query('ROLLBACK TO SAVEPOINT regalo_depositado');
      logStep(
        'ROLLBACK TO SAVEPOINT regalo_depositado;',
        `¡Alarma/Mascota detectada! Reversión parcial ejecutada: el stock vuelve a ${stockBefore} y se anula la entrega tentativa.`,
        'warning'
      );

      await conn.query(
        `UPDATE entregas_logistica
         SET estado_paquete = 'Fallido por Alarma o Mascota',
             fecha_entrega = NULL,
             observaciones = 'ROLLBACK TO SAVEPOINT: Mascota despierta o alarma sonora; programado para Reintento'
         WHERE carga_id = ?`,
        [cargaId]
      );
      logStep(
        `UPDATE entregas_logistica SET estado_paquete = 'Fallido por Alarma o Mascota', fecha_entrega = NULL WHERE carga_id = ${cargaId};`,
        'Paquete marcado como Fallido por Alarma o Mascota para reintento seguro.'
      );

      await conn.query('COMMIT');
      logStep('COMMIT;', 'Transacción confirmada manteniendo el inventario intacto.', 'warning');

      const [[afterRow]] = await conn.query(
        `SELECT el.estado_paquete, r.stock_disponible
         FROM entregas_logistica el
         INNER JOIN trineo_carga tc ON tc.carga_id = el.carga_id
         INNER JOIN regalos r ON r.regalo_id = tc.regalo_id
         WHERE el.carga_id = ?`,
        [cargaId]
      );

      return res.json({
        ok: true,
        outcome: 'ROLLED_BACK_TO_SAVEPOINT',
        message: `Incidente detectado en carga #${cargaId}: se ejecutó ROLLBACK TO SAVEPOINT regalo_depositado. Stock preservado en ${afterRow.stock_disponible}.`,
        carga_id: cargaId,
        regalo: pkg.nombre_juguete,
        estado_before: estadoBefore,
        estado_after: afterRow.estado_paquete,
        stock_before: stockBefore,
        stock_after: afterRow.stock_disponible,
        sql_log: sqlLog,
      });
    }

    await conn.query(
      `UPDATE entregas_logistica
       SET observaciones = 'Entrega confirmada sin incidentes (ACID COMMIT)'
       WHERE carga_id = ?`,
      [cargaId]
    );
    await conn.query('COMMIT');
    logStep(
      'COMMIT;',
      `Entrega confirmada en firme. Stock definitivo: ${stockBefore - 1}.`,
      'success'
    );

    const [[afterRow]] = await conn.query(
      `SELECT el.estado_paquete, r.stock_disponible
       FROM entregas_logistica el
       INNER JOIN trineo_carga tc ON tc.carga_id = el.carga_id
       INNER JOIN regalos r ON r.regalo_id = tc.regalo_id
       WHERE el.carga_id = ?`,
      [cargaId]
    );

    return res.json({
      ok: true,
      outcome: 'COMMITTED',
      message: `Entrega #${cargaId} confirmada (COMMIT). Stock actualizado: ${stockBefore} → ${afterRow.stock_disponible}.`,
      carga_id: cargaId,
      regalo: pkg.nombre_juguete,
      estado_before: estadoBefore,
      estado_after: afterRow.estado_paquete,
      stock_before: stockBefore,
      stock_after: afterRow.stock_disponible,
      sql_log: sqlLog,
    });
  } catch (err) {
    if (conn) {
      try {
        await conn.query('ROLLBACK');
        logStep('ROLLBACK;', `Error inesperado: ${err.message}`, 'error');
      } catch (_) {}
    }
    res.status(500).json({ ok: false, error: err.message, sql_log: sqlLog });
  } finally {
    if (conn) {
      try {
        await conn.query('SET autocommit = 1');
      } catch (_) {}
      conn.release();
    }
  }
});

app.post('/api/simulator/requeue', async (req, res) => {
  try {
    const cargaId = Number(req.body.carga_id);
    const [result] = await pool.query(
      `UPDATE entregas_logistica
       SET estado_paquete = 'Reintento',
           observaciones = 'Reprogramado manualmente para segundo sobrevuelo'
       WHERE carga_id = ? AND estado_paquete = 'Fallido por Alarma o Mascota'`,
      [cargaId]
    );
    if (result.affectedRows === 0) {
      return res.status(400).json({
        ok: false,
        error: 'Solo los paquetes en estado Fallido por Alarma o Mascota pueden pasar a Reintento.',
      });
    }
    res.json({ ok: true, carga_id: cargaId });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 5. ALERTA DE EMERGENCIA DE SANTA (PARÁMETROS EN VIVO)
// ---------------------------------------------------------------------------
app.get('/api/emergency/filters', async (req, res) => {
  try {
    const [zonas] = await pool.query(
      'SELECT DISTINCT zona_horaria FROM ninos ORDER BY zona_horaria ASC'
    );
    const [paises] = await pool.query('SELECT DISTINCT pais FROM ninos ORDER BY pais ASC');
    res.json({
      ok: true,
      zonas_horarias: zonas.map((z) => z.zona_horaria),
      paises: paises.map((p) => p.pais),
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/emergency/alert', async (req, res) => {
  try {
    const zonaHoraria = (req.query.zona_horaria || '').trim();
    const pais = (req.query.pais || '').trim();
    const minPrioridad = Number(req.query.min_prioridad || 1);

    const sqlTemplate = `WITH top_ciudades AS (
    SELECT
        n.ciudad,
        n.pais,
        COUNT(el.entrega_id) AS total_pendientes_ciudad,
        MAX(n.prioridad_comportamiento) AS max_prioridad_ciudad
    FROM entregas_logistica el
    INNER JOIN trineo_carga tc ON tc.carga_id = el.carga_id
    INNER JOIN ninos n ON n.nino_id = tc.nino_id
    WHERE n.comportamiento = 'Nice'
      AND el.estado_paquete IN ('En Taller', 'Cargado en Trineo', 'Fallido por Alarma o Mascota', 'Reintento')
      AND (? = '' OR n.zona_horaria = ?)
      AND (? = '' OR n.pais = ?)
      AND n.prioridad_comportamiento >= ?
    GROUP BY n.ciudad, n.pais
    ORDER BY total_pendientes_ciudad DESC, max_prioridad_ciudad DESC
    LIMIT 5
)
SELECT
    tc_top.ciudad,
    tc_top.pais,
    tc_top.total_pendientes_ciudad,
    n.prioridad_comportamiento,
    UPPER(TRIM(n.nombre_completo)) AS nombre_nino,
    r.nombre_juguete AS nombre_regalo,
    t.nombre_taller AS taller_origen,
    el.estado_paquete,
    COALESCE(el.observaciones, 'Ruta Navideña despejada') AS observaciones
FROM top_ciudades tc_top
INNER JOIN ninos n ON n.ciudad = tc_top.ciudad AND n.pais = tc_top.pais
INNER JOIN trineo_carga tc ON tc.nino_id = n.nino_id
INNER JOIN regalos r ON r.regalo_id = tc.regalo_id
INNER JOIN talleres t ON t.taller_id = r.taller_origen_id
INNER JOIN entregas_logistica el ON el.carga_id = tc.carga_id
WHERE n.comportamiento = 'Nice'
  AND el.estado_paquete IN ('En Taller', 'Cargado en Trineo', 'Fallido por Alarma o Mascota', 'Reintento')
  AND (? = '' OR n.zona_horaria = ?)
  AND (? = '' OR n.pais = ?)
  AND n.prioridad_comportamiento >= ?
ORDER BY
    tc_top.total_pendientes_ciudad DESC,
    n.prioridad_comportamiento DESC,
    tc_top.ciudad ASC
LIMIT 75`;

    const filterParams = [zonaHoraria, zonaHoraria, pais, pais, minPrioridad];
    const [rows] = await pool.query(sqlTemplate, [...filterParams, ...filterParams]);

    // Resumen Top 5 ciudades único para tarjetas de cabecera
    const [topCities] = await pool.query(
      `SELECT
          n.ciudad,
          n.pais,
          COUNT(el.entrega_id) AS total_pendientes_ciudad,
          MAX(n.prioridad_comportamiento) AS max_prioridad_ciudad
       FROM entregas_logistica el
       INNER JOIN trineo_carga tc ON tc.carga_id = el.carga_id
       INNER JOIN ninos n ON n.nino_id = tc.nino_id
       WHERE n.comportamiento = 'Nice'
         AND el.estado_paquete IN ('En Taller', 'Cargado en Trineo', 'Fallido por Alarma o Mascota', 'Reintento')
         AND (? = '' OR n.zona_horaria = ?)
         AND (? = '' OR n.pais = ?)
         AND n.prioridad_comportamiento >= ?
       GROUP BY n.ciudad, n.pais
       ORDER BY total_pendientes_ciudad DESC, max_prioridad_ciudad DESC
       LIMIT 5`,
      filterParams
    );

    const renderedSql = sqlTemplate
      .replace(/\(\? = '' OR n\.zona_horaria = \?\)/g, zonaHoraria ? `'${zonaHoraria}' = n.zona_horaria` : '1 = 1 /* todas las zonas */')
      .replace(/\(\? = '' OR n\.pais = \?\)/g, pais ? `'${pais}' = n.pais` : '1 = 1 /* todos los países */')
      .replace(/n\.prioridad_comportamiento >= \?/g, `n.prioridad_comportamiento >= ${minPrioridad}`);

    res.json({
      ok: true,
      top_cities: topCities,
      rows,
      sql_executed: renderedSql,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 6. EJECUTOR EN VIVO DE LAS 5 CONSULTAS DE SANTA (03_queries_santa.sql)
// ---------------------------------------------------------------------------
const SANTA_QUERIES = {
  q1: {
    title: 'Consulta 1: Producción por Taller y Eficiencia (INNER JOIN + GROUP BY + HAVING)',
    sql: `SELECT
    t.taller_id,
    t.nombre_taller,
    t.especialidad,
    t.capacidad_diaria,
    COUNT(DISTINCT d.duende_id) AS total_duendes,
    ROUND(AVG(d.nivel_eficiencia), 2) AS promedio_eficiencia_duendes,
    COUNT(DISTINCT r.regalo_id) AS modelos_regalo_catalogo,
    COUNT(DISTINCT tc.carga_id) AS total_regalos_asignados_trineo
FROM talleres t
INNER JOIN duendes d ON d.taller_id = t.taller_id
INNER JOIN regalos r ON r.taller_origen_id = t.taller_id
INNER JOIN trineo_carga tc ON tc.regalo_id = r.regalo_id
GROUP BY t.taller_id, t.nombre_taller, t.especialidad, t.capacidad_diaria
HAVING COUNT(DISTINCT tc.carga_id) >= 55 AND AVG(d.nivel_eficiencia) >= 75.00
ORDER BY total_regalos_asignados_trineo DESC, promedio_eficiencia_duendes DESC`,
  },
  q2: {
    title: 'Consulta 2: Limpieza, Fechas y Nulos (UPPER/TRIM + DATE_FORMAT + COALESCE)',
    sql: `SELECT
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
INNER JOIN ninos n ON n.nino_id = cd.nino_id
INNER JOIN regalos r ON r.regalo_id = cd.regalo_id
WHERE cd.procesada = TRUE
ORDER BY cd.carta_id ASC
LIMIT 30`,
  },
  q3: {
    title: 'Consulta 3: Unificación de Canales sin Duplicados (UNION)',
    sql: `SELECT n.nino_id, UPPER(TRIM(n.nombre_completo)) AS nombre_nino, n.pais, n.ciudad, n.comportamiento
FROM ninos n
INNER JOIN cartas_deseos cd ON cd.nino_id = n.nino_id
WHERE cd.canal_recepcion = 'App Polo Norte'
UNION
SELECT n.nino_id, UPPER(TRIM(n.nombre_completo)) AS nombre_nino, n.pais, n.ciudad, n.comportamiento
FROM ninos n
INNER JOIN cartas_deseos cd ON cd.nino_id = n.nino_id
WHERE cd.canal_recepcion = 'Correo Postal'
ORDER BY nino_id ASC
LIMIT 30`,
  },
  q4: {
    title: "Consulta 4: Niños 'Nice' con Carta pero Sin Carga en Trineo (Diferencia de Conjuntos)",
    sql: `SELECT DISTINCT
    n.nino_id,
    UPPER(TRIM(n.nombre_completo)) AS nombre_nino,
    n.pais,
    n.ciudad,
    n.prioridad_comportamiento
FROM ninos n
INNER JOIN cartas_deseos cd ON cd.nino_id = n.nino_id
LEFT JOIN trineo_carga tc ON tc.nino_id = n.nino_id
WHERE n.comportamiento = 'Nice'
  AND tc.carga_id IS NULL
ORDER BY n.prioridad_comportamiento DESC, n.nino_id ASC
LIMIT 30`,
  },
  q5: {
    title: 'Consulta 5: Clasificación de Carga del Trineo (CASE WHEN)',
    sql: `SELECT
    tc.sector_trineo,
    COUNT(tc.carga_id) AS total_paquetes,
    ROUND(SUM(r.peso_kg), 2) AS peso_total_kg,
    SUM(r.volumen_cm3) AS volumen_total_cm3,
    CASE
        WHEN SUM(r.peso_kg) > 1820 OR SUM(r.volumen_cm3) > 6100000 THEN 'Requiere Impulso de Rudolf'
        WHEN SUM(r.peso_kg) >= 1700 OR SUM(r.volumen_cm3) >= 5700000 THEN 'Carga Pesada'
        ELSE 'Carga Ligera'
    END AS clasificacion_carga
FROM trineo_carga tc
INNER JOIN regalos r ON r.regalo_id = tc.regalo_id
GROUP BY tc.sector_trineo
ORDER BY peso_total_kg DESC`,
  },
};

app.get('/api/queries/:key', async (req, res) => {
  const def = SANTA_QUERIES[req.params.key];
  if (!def) {
    return res.status(404).json({ ok: false, error: 'Consulta no encontrada.' });
  }
  try {
    const [rows] = await pool.query(def.sql);
    res.json({ ok: true, title: def.title, sql: def.sql, rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message, sql: def.sql });
  }
});

// Fallback SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

async function startServer() {
  if (String(process.env.AUTO_INIT_DB || '').toLowerCase() === 'true') {
    try {
      await initCloudDatabase();
    } catch (err) {
      console.error('[AUTO_INIT_DB] No se pudo inicializar automáticamente la BD:', err.message);
    }
  }

  app.listen(PORT, () => {
    console.log(`North Pole Operations Engine escuchando en http://localhost:${PORT}`);
  });
}

startServer();
