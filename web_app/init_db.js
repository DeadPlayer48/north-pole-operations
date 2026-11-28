const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const useSsl = String(process.env.DB_SSL || '').toLowerCase() === 'true';

function buildConnectionConfig() {
  if (process.env.DATABASE_URL) {
    return {
      uri: process.env.DATABASE_URL,
      multipleStatements: true,
      charset: 'utf8mb4',
      ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    };
  }
  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'north_pole_db',
    multipleStatements: true,
    charset: 'utf8mb4',
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

function extractProdSchemaStatements(schemaSql) {
  // Tomar únicamente la parte 2 (north_pole_db) y omitir DROP/CREATE DATABASE y USE
  const marker = '-- PARTE 2:';
  const idx = schemaSql.indexOf(marker);
  const section = idx >= 0 ? schemaSql.slice(idx) : schemaSql;

  return section
    .split(/;\s*\n/)
    .map((stmt) => stmt.trim())
    .filter((stmt) => {
      if (!stmt) return false;
      const upper = stmt.replace(/--.*$/gm, '').trim().toUpperCase();
      if (!upper) return false;
      return (
        !upper.startsWith('DROP DATABASE') &&
        !upper.startsWith('CREATE DATABASE') &&
        !upper.startsWith('USE ')
      );
    });
}

function extractProcedureSql(procFileSql) {
  const start = procFileSql.indexOf('CREATE PROCEDURE sp_procesar_entrega');
  const end = procFileSql.indexOf('END$$');
  if (start === -1 || end === -1) return null;
  return procFileSql.slice(start, end) + 'END';
}

async function initCloudDatabase({ forceReset = false } = {}) {
  const conn = await mysql.createConnection(buildConnectionConfig());
  try {
    // Verificar si ya existen tablas pobladas
    const [tables] = await conn.query("SHOW TABLES LIKE 'talleres'");
    if (tables.length > 0 && !forceReset) {
      const [[countRow]] = await conn.query('SELECT COUNT(*) AS total FROM talleres');
      if (countRow.total > 0) {
        console.log('[init_db] La base de datos ya está inicializada y poblada. Omitiendo carga.');
        return { initialized: false, reason: 'already_populated' };
      }
    }

    console.log('[init_db] Inicializando tablas 3FN en la base de datos destino...');
    if (forceReset) {
      await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      await conn.query(
        'DROP TABLE IF EXISTS entregas_logistica, trineo_carga, cartas_deseos, regalos, ninos, duendes, talleres'
      );
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    }

    const sqlDir = path.join(__dirname, '..', 'sql');
    const schemaSql = fs.readFileSync(path.join(sqlDir, '01_schema_3fn.sql'), 'utf8');
    const schemaStatements = extractProdSchemaStatements(schemaSql);

    for (const stmt of schemaStatements) {
      await conn.query(stmt);
    }

    console.log('[init_db] Cargando 7,070 registros desde sql/02_seed_data.sql...');
    const seedSql = fs
      .readFileSync(path.join(sqlDir, '02_seed_data.sql'), 'utf8')
      .replace(/^\s*USE\s+north_pole_db\s*;\s*$/gim, '');
    await conn.query(seedSql);

    console.log('[init_db] Creando procedimiento almacenado sp_procesar_entrega...');
    const procFileSql = fs.readFileSync(path.join(sqlDir, '04_realtime_delivery.sql'), 'utf8');
    const procSql = extractProcedureSql(procFileSql);
    if (procSql) {
      try {
        await conn.query('DROP PROCEDURE IF EXISTS sp_procesar_entrega');
        await conn.query(procSql);
      } catch (procErr) {
        console.warn('[init_db] Aviso al crear stored procedure:', procErr.message);
      }
    }

    const [[summary]] = await conn.query(
      'SELECT (SELECT COUNT(*) FROM ninos) AS ninos, (SELECT COUNT(*) FROM entregas_logistica) AS entregas'
    );
    console.log(
      `[init_db] Base de datos lista: ${summary.ninos} niños y ${summary.entregas} entregas cargadas.`
    );
    return { initialized: true, summary };
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  const forceReset = process.argv.includes('--reset');
  initCloudDatabase({ forceReset })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[init_db] Error:', err.message);
      process.exit(1);
    });
}

module.exports = { initCloudDatabase };
