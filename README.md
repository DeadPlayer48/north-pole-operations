# 🛷 North Pole Operations Engine

Sistema Full-Stack de gestión logística, inventario de talleres y despacho transaccional ACID para Nochebuena, construido sobre **MySQL 8.0+ (3FN)**, **Python** (generación masiva de datos) y **Node.js + Express + Tailwind CSS**.

---

## 📁 Estructura del Proyecto

```text
north_pole_operations/
├── sql/
│   ├── 01_schema_3fn.sql        # Tabla plana staging + esquema definitivo en 3FN (north_pole_db)
│   ├── 02_seed_data.sql         # +7,000 registros generados por lotes (bulk inserts)
│   ├── 03_queries_santa.sql     # 5 consultas estratégicas (JOIN/HAVING, TRIM/COALESCE, UNION, EXCEPT, CASE)
│   └── 04_realtime_delivery.sql # Transacción ACID con SELECT ... FOR UPDATE, SAVEPOINT y sp_procesar_entrega
├── scripts/
│   └── generate_seed.py         # Generador determinista de datos y casos borde
├── web_app/
│   ├── public/
│   │   ├── index.html           # Panel de control del Polo Norte (Tailwind CSS)
│   │   └── app.js               # Controlador frontend en tiempo real
│   ├── db.js                    # Pool de conexiones MySQL2
│   ├── server.js                # API REST + Simulador ACID + Alerta de Emergencia
│   ├── package.json
│   └── .env.example
├── docs/
│   └── informe_arquitectonico.md # Normalización formal 1FN->3FN y análisis ACID vs NoSQL
└── README.md
```

---

## ⚙️ Requisitos Previos

- **MySQL Server 8.0+** (o MariaDB 10.6+ compatible)
- **Python 3.9+** (solo para regenerar el seed si se desea)
- **Node.js 18+** y **npm**

---

## 🚀 Instalación y Ejecución Paso a Paso

### 1. Generar (opcional) e importar la Base de Datos en MySQL

El archivo `sql/02_seed_data.sql` ya se encuentra generado con **7,070 registros**. Si deseas regenerarlo:

```bash
python3 scripts/generate_seed.py
```

Ejecuta los scripts SQL en orden dentro de MySQL:

```bash
mysql -u root -p < sql/01_schema_3fn.sql
mysql -u root -p < sql/02_seed_data.sql
mysql -u root -p < sql/04_realtime_delivery.sql
```

Para probar las 5 consultas estratégicas desde consola:

```bash
mysql -u root -p < sql/03_queries_santa.sql
```

### 2. Configurar y levantar la Aplicación Web

```bash
cd web_app
cp .env.example .env
```

Edita `web_app/.env` con tus credenciales reales de MySQL:

```env
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=tu_password_mysql
DB_NAME=north_pole_db
```

Instala dependencias e inicia el servidor:

```bash
npm install
npm start
```

Abre en tu navegador: **http://localhost:3000**

---

## ☁️ Despliegue Gratuito en la Nube (Sin pagar dominio y sin tener tu PC prendido)

El repositorio incluye [render.yaml](render.yaml) y el inicializador automático [web_app/init_db.js](web_app/init_db.js) (`AUTO_INIT_DB=true`), por lo que la app crea sus tablas y carga los 7,070 registros automáticamente en el primer arranque:

1. **Crea una base de datos MySQL 8.0 gratuita** en **Aiven for MySQL (Free Plan)** o **TiDB Cloud Serverless** y copia `HOST`, `PORT`, `USER`, `PASSWORD` y `DB_NAME` (ej. `defaultdb`).
2. **Sube la carpeta `north_pole_operations/` a un repositorio de GitHub** (el `.gitignore` ya excluye `node_modules` y `.env`).
3. **Despliega en Render (plan Free, URL `https://tu-app.onrender.com`):**
   - Crea un **New Web Service** conectando tu repositorio (o usando **Blueprint** con `render.yaml`).
   - **Root Directory:** `web_app` · **Build Command:** `npm install` · **Start Command:** `npm start`
   - Configura las variables de entorno: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`, `AUTO_INIT_DB=true`.
   - Al terminar el primer deploy, abre tu URL `.onrender.com` y la aplicación estará conectada y poblada lista para que la abra el docente.

---

## 🧪 Módulos Incluidos en la Web App

1. **📊 Dashboard en Tiempo Real:** KPIs globales (`ninos`, `regalos`, entregas exitosas/fallidas/pendientes), barras de progreso por estado logístico y clasificación de peso del trineo con `CASE WHEN`.
2. **🧩 CRUD en Caliente:** Alta, búsqueda, edición y borrado de `ninos` (mostrando el nombre crudo vs `UPPER(TRIM(...))` y `Entrega por Ventana` cuando `coordenadas_gps` es `NULL`) y actualización en caliente de stock/empaque en `regalos`. Demuestra integridad `ON DELETE RESTRICT`.
3. **⚛️ Simulador de Entregas ACID:** Ejecuta una transacción real sobre `north_pole_db` (`SET autocommit = 0`, `START TRANSACTION`, `SELECT ... FOR UPDATE`, `SAVEPOINT regalo_depositado`, `ROLLBACK TO SAVEPOINT` o `COMMIT`) mostrando la bitácora SQL paso a paso y bloqueando entregas duplicadas.
4. **🚨 Alerta de Emergencia de Santa:** Filtros en vivo (`zona_horaria`, `pais`, `prioridad_comportamiento` mínima) que ejecutan la consulta Top 5 de ciudades críticas con `COALESCE(observaciones, 'Ruta Navideña despejada')` y muestran la sentencia SQL ejecutada.
5. **📜 Consultas de Santa:** Ejecución interactiva de las 5 consultas de `sql/03_queries_santa.sql`.
