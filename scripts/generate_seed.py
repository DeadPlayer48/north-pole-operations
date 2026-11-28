#!/usr/bin/env python3
"""Generador masivo de datos determinista para North Pole Operations Engine.

Produce `sql/02_seed_data.sql` con mas de 7,000 registros distribuidos
logicamente usando INSERT por lotes (bulk inserts) y sembrando todos los
casos borde exigidos para pruebas de limpieza, nulos, conjuntos y ACID.
"""

from __future__ import annotations

import os
import random
from datetime import datetime, timedelta
from pathlib import Path

SEED = 20261224
BATCH_SIZE = 250


def sql_str(value: str | None) -> str:
    """Escapa cadenas para literales SQL seguros o retorna NULL."""
    if value is None:
        return "NULL"
    escaped = value.replace("\\", "\\\\").replace("'", "''")
    return f"'{escaped}'"


def write_bulk_insert(
    fh,
    table: str,
    columns: list[str],
    rows: list[tuple[str, ...]],
    batch_size: int = BATCH_SIZE,
) -> None:
    """Escribe sentencias INSERT INTO ... VALUES (...) en lotes."""
    col_list = ", ".join(columns)
    for idx in range(0, len(rows), batch_size):
        chunk = rows[idx : idx + batch_size]
        values_sql = ",\n    ".join(f"({', '.join(r)})" for r in chunk)
        fh.write(f"INSERT INTO {table} ({col_list}) VALUES\n    {values_sql};\n\n")


def messy_name(rng: random.Random, full_name: str, probability: float = 0.28) -> str:
    """Introduce espacios basura y mayusculas/minusculas mezcladas."""
    if rng.random() >= probability:
        return full_name
    mixed_chars = [
        ch.upper() if i % 2 == 0 else ch.lower()
        for i, ch in enumerate(full_name)
    ]
    left_spaces = " " * rng.randint(1, 3)
    right_spaces = " " * rng.randint(1, 3)
    return f"{left_spaces}{''.join(mixed_chars)}{right_spaces}"


def main() -> None:
    rng = random.Random(SEED)

    base_dir = Path(__file__).resolve().parent.parent
    out_path = base_dir / "sql" / "02_seed_data.sql"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    especialidades = [
        "Carpintería",
        "Electrónica",
        "Empaque",
        "Control de Calidad",
    ]

    # 1. 20 Talleres
    talleres_rows: list[tuple[str, ...]] = []
    talleres_nombres = [
        "Taller Aurora Boreal",
        "Taller Pino Dorado",
        "Taller Circuito Polar",
        "Taller Lazo Carmesí",
        "Taller Estrella Glacial",
        "Taller Roble Mágico",
        "Taller Microchips Árticos",
        "Taller Papel y Brillo",
        "Taller Sello Real",
        "Taller Trineo Norte",
        "Taller Engranajes Nevados",
        "Taller Drones de Invierno",
        "Taller Cinta Plateada",
        "Taller Inspección Estelar",
        "Taller Cedro Encantado",
        "Taller Robótica Duende",
        "Taller Cajas Mágicas",
        "Taller Calidad Suprema",
        "Taller Carpintería Fina",
        "Taller Laboratorio Rudolf",
    ]
    supervisores = [
        "Bernard El Jefe",
        "Alabaster Snowball",
        "Pepper Minstix",
        "Bushy Evergreen",
        "Shinny Upatree",
        "Wunorse Openslae",
        "Sugarplum Mary",
        "Tinsel McJingles",
        "Frosty Cogsworth",
        "Holly Sparkle",
    ]
    taller_especialidades: list[str] = []
    for i, nombre in enumerate(talleres_nombres, start=1):
        esp = especialidades[(i - 1) % len(especialidades)]
        taller_especialidades.append(esp)
        capacidad = rng.randint(120, 480)
        supervisor = supervisores[(i - 1) % len(supervisores)]
        talleres_rows.append(
            (
                str(i),
                sql_str(nombre),
                sql_str(esp),
                str(capacidad),
                sql_str(supervisor),
            )
        )

    # 2. 300 Duendes
    first_names_elf = [
        "Pippin", "Jingle", "Bramble", "Nutmeg", "Twinkle", "Sparky",
        "Clover", "Crumpet", "Fizz", "Gingersnap", "Lumi", "Mistle",
        "Pebble", "Sprout", "Truffle", "Waffle", "Zuzu", "Cinnamon",
        "Fletcher", "Garland",
    ]
    last_names_elf = [
        "Snowfoot", "Bellringer", "Pinecone", "Frostgear", "Candycane",
        "Starlight", "Icicle", "Tinker", "Glacier", "Winterborn",
        "Mitten", "Oakenshield", "Giftwrap", "Sleighmaker", "Northwind",
    ]
    duendes_rows: list[tuple[str, ...]] = []
    for i in range(1, 301):
        taller_id = ((i - 1) % 20) + 1
        # Mayoría alineada a la especialidad del taller, con algunos multifunción
        rol = (
            taller_especialidades[taller_id - 1]
            if rng.random() < 0.8
            else rng.choice(especialidades)
        )
        raw_name = f"{rng.choice(first_names_elf)} {rng.choice(last_names_elf)}"
        nombre = messy_name(rng, raw_name, probability=0.25)
        eficiencia = round(rng.uniform(58.0, 99.8), 2)
        duendes_rows.append(
            (
                str(i),
                sql_str(nombre),
                sql_str(rol),
                f"{eficiencia:.2f}",
                str(taller_id),
            )
        )

    # 3. 2,000 Niños
    cities = [
        ("España", "Madrid", "Europe/Madrid", 40.4168, -3.7038),
        ("España", "Barcelona", "Europe/Madrid", 41.3874, 2.1686),
        ("Colombia", "Bogotá", "America/Bogota", 4.7110, -74.0721),
        ("Colombia", "Medellín", "America/Bogota", 6.2442, -75.5812),
        ("México", "Ciudad de México", "America/Mexico_City", 19.4326, -99.1332),
        ("México", "Monterrey", "America/Monterrey", 25.6866, -100.3161),
        ("Argentina", "Buenos Aires", "America/Argentina/Buenos_Aires", -34.6037, -58.3816),
        ("Chile", "Santiago", "America/Santiago", -33.4489, -70.6693),
        ("Perú", "Lima", "America/Lima", -12.0464, -77.0428),
        ("Estados Unidos", "Nueva York", "America/New_York", 40.7128, -74.0060),
        ("Estados Unidos", "Chicago", "America/Chicago", 41.8781, -87.6298),
        ("Canadá", "Toronto", "America/Toronto", 43.6532, -79.3832),
        ("Reino Unido", "Londres", "Europe/London", 51.5072, -0.1276),
        ("Francia", "París", "Europe/Paris", 48.8566, 2.3522),
        ("Alemania", "Berlín", "Europe/Berlin", 52.5200, 13.4050),
        ("Japón", "Tokio", "Asia/Tokyo", 35.6762, 139.6503),
        ("Australia", "Sídney", "Australia/Sydney", -33.8688, 151.2093),
        ("Brasil", "São Paulo", "America/Sao_Paulo", -23.5505, -46.6333),
    ]
    child_first = [
        "Sofía", "Mateo", "Valentina", "Santiago", "Lucía", "Sebastián",
        "Emma", "Lucas", "María", "Juan", "Camila", "Daniel", "Isabella",
        "Alejandro", "Martina", "Liam", "Noah", "Olivia", "Hugo", "Elena",
        "Gabriel", "Victoria", "Diego", "Valeria", "Emiliano", "Aitana",
    ]
    child_last = [
        "García", "Rodríguez", "Martínez", "López", "González", "Pérez",
        "Sánchez", "Ramírez", "Torres", "Flores", "Rivera", "Gómez",
        "Díaz", "Morales", "Vargas", "Castro", "Ortiz", "Silva",
        "Mendoza", "Rojas", "Smith", "Johnson", "Martin", "Yamamoto",
    ]

    # Pesos para generar hotspots realistas de ciudades (muy util en Top 5 Alerta)
    city_weights = [
        10, 5, 11, 6, 12, 5, 8, 6, 7, 10, 5, 6, 8, 7, 6, 9, 5, 7
    ]

    ninos_rows: list[tuple[str, ...]] = []
    # 1..1700 = 'Nice', 1701..2000 = 'Naughty'
    for i in range(1, 2001):
        pais, ciudad, tz, base_lat, base_lon = rng.choices(
            cities, weights=city_weights, k=1
        )[0]
        raw_name = f"{rng.choice(child_first)} {rng.choice(child_last)}"
        # Sembrar casos explícitos muy reconocibles al principio
        if i == 1:
            nombre = "  juan perez  "
        elif i == 2:
            nombre = "  mArIa gOmEz "
        elif i == 3:
            nombre = "   sOfIa mArTiNeZ   "
        else:
            nombre = messy_name(rng, raw_name, probability=0.30)

        # ~15% NULL en coordenadas_gps (niños sin chimenea)
        if rng.random() < 0.15:
            gps = None
        else:
            lat = round(base_lat + rng.uniform(-0.08, 0.08), 5)
            lon = round(base_lon + rng.uniform(-0.08, 0.08), 5)
            gps = f"{lat:.5f}, {lon:.5f}"

        if i <= 1700:
            comportamiento = "Nice"
            prioridad = rng.randint(6, 10)
        else:
            comportamiento = "Naughty"
            prioridad = rng.randint(1, 4)

        ninos_rows.append(
            (
                str(i),
                sql_str(nombre),
                sql_str(pais),
                sql_str(ciudad),
                sql_str(gps),
                sql_str(tz),
                sql_str(comportamiento),
                str(prioridad),
            )
        )

    # 4. 150 Regalos (alto stock para transacciones ACID)
    toy_prefixes = [
        "Tren Eléctrico", "Set LEGO", "Bicicleta Montaña", "Robot Programable",
        "Casa de Muñecas", "Telescopio Astronómico", "Dron Polar", "Patinete Turbo",
        "Piano Electrónico", "Kit Química Infantil", "Pista Carreras", "Oso Polar Peluche",
        "Consola Portátil", "Juego Ajedrez Madera", "Guitarra Acústica Mini",
    ]
    toy_suffixes = [
        "Edición Ártica", "Pro", "Clásico", "Deluxe", "Estelar",
        "2026", "Eco Madera", "Láser", "Aventura", "Magia",
    ]
    categorias = [
        "Construcción", "Tecnología", "Deportes", "Madera Artesanal",
        "Ciencia", "Música", "Peluches", "Juegos de Mesa",
    ]
    materiales_pool = [
        "Madera de pino certificado, pintura no tóxica",
        "Plástico ABS reciclado, microcontrolador ARM",
        "Aleación aluminio ligero, caucho natural",
        "Algodón orgánico, fibra hipoalergénica",
        "Componentes electrónicos, batería Li-Ion segura",
        "Cedro canadiense, barniz ecológico",
    ]
    estados_empaque = ["Pendiente", "Empacado", "Controlado"]

    regalos_rows: list[tuple[str, ...]] = []
    for i in range(1, 151):
        prefix = toy_prefixes[(i - 1) % len(toy_prefixes)]
        suffix = toy_suffixes[((i - 1) // len(toy_prefixes)) % len(toy_suffixes)]
        nombre_juguete = f"{prefix} {suffix} #{i:03d}"
        categoria = categorias[(i - 1) % len(categorias)]
        materiales = materiales_pool[(i - 1) % len(materiales_pool)]
        stock = rng.randint(400, 1800)
        peso = round(rng.uniform(0.35, 14.50), 2)
        volumen = rng.randint(1200, 48000)
        estado_empaque = rng.choices(estados_empaque, weights=[15, 35, 50], k=1)[0]
        taller_origen_id = ((i - 1) % 20) + 1
        regalos_rows.append(
            (
                str(i),
                sql_str(nombre_juguete),
                sql_str(categoria),
                sql_str(materiales),
                str(stock),
                f"{peso:.2f}",
                str(volumen),
                sql_str(estado_empaque),
                str(taller_origen_id),
            )
        )

    # 5. 2,200 Cartas de Deseos
    # - Niños 1..1700 (Nice): 1 carta cada uno (1,700)
    # - Niños 1..300 (Nice): segunda carta por el otro canal para probar UNION (300)
    # - Niños 1701..1900 (Naughty): 1 carta cada uno (200)
    # Total = 2,200 cartas
    cartas_rows: list[tuple[str, ...]] = []
    base_dt = datetime(2026, 11, 15, 8, 0, 0)
    carta_id = 1

    def format_diverse_date(dt: datetime, idx: int) -> str:
        mode = idx % 3
        if mode == 0:
            return dt.strftime("%Y-%m-%d %H:%M:%S")
        if mode == 1:
            return dt.strftime("%d/%m/%Y %H:%M:%S")
        return dt.strftime("%Y/%m/%d %H:%M:%S")

    nino_primary_regalo: dict[int, int] = {}

    for nino_id in range(1, 1701):
        regalo_id = rng.randint(1, 150)
        nino_primary_regalo[nino_id] = regalo_id
        canal = "App Polo Norte" if nino_id % 2 == 0 else "Correo Postal"
        dt = base_dt + timedelta(hours=rng.randint(0, 850), minutes=rng.randint(0, 59))
        fecha_str = format_diverse_date(dt, carta_id)
        procesada = "TRUE" if rng.random() < 0.94 else "FALSE"
        cartas_rows.append(
            (
                str(carta_id),
                str(nino_id),
                str(regalo_id),
                sql_str(canal),
                sql_str(fecha_str),
                procesada,
            )
        )
        carta_id += 1

    # Segundas cartas en el canal opuesto para niños 1..300 (UNION)
    for nino_id in range(1, 301):
        regalo_id = rng.randint(1, 150)
        canal = "Correo Postal" if nino_id % 2 == 0 else "App Polo Norte"
        dt = base_dt + timedelta(hours=rng.randint(100, 900), minutes=rng.randint(0, 59))
        fecha_str = format_diverse_date(dt, carta_id)
        cartas_rows.append(
            (
                str(carta_id),
                str(nino_id),
                str(regalo_id),
                sql_str(canal),
                sql_str(fecha_str),
                "TRUE",
            )
        )
        carta_id += 1

    # Cartas de niños 'Naughty' (1701..1900)
    for nino_id in range(1701, 1901):
        regalo_id = rng.randint(1, 150)
        canal = rng.choice(["App Polo Norte", "Correo Postal"])
        dt = base_dt + timedelta(hours=rng.randint(0, 850), minutes=rng.randint(0, 59))
        fecha_str = format_diverse_date(dt, carta_id)
        cartas_rows.append(
            (
                str(carta_id),
                str(nino_id),
                str(regalo_id),
                sql_str(canal),
                sql_str(fecha_str),
                "TRUE",
            )
        )
        carta_id += 1

    # 6. 1,200 Cargas en Trineo (solo para niños 'Nice' 1..1000, dejando 1001..1700 sin cargar)
    sectores = [
        "Sector A - Proa Norte",
        "Sector B - Ala Este",
        "Sector C - Ala Oeste",
        "Sector D - Bodega Central",
        "Sector E - Popa Express",
    ]
    trineo_rows: list[tuple[str, ...]] = []
    carga_dt_base = datetime(2026, 12, 23, 6, 0, 0)

    for carga_id in range(1, 1201):
        if carga_id <= 1000:
            nino_id = carga_id
            regalo_id = nino_primary_regalo[nino_id]
        else:
            nino_id = carga_id - 1000  # segunda carga para niños 1..200
            regalo_id = rng.randint(1, 150)

        sector = sectores[(carga_id - 1) % len(sectores)]
        dt = carga_dt_base + timedelta(minutes=carga_id)
        trineo_rows.append(
            (
                str(carga_id),
                str(regalo_id),
                str(nino_id),
                sql_str(sector),
                sql_str(dt.strftime("%Y-%m-%d %H:%M:%S")),
            )
        )

    # 7. 1,200 Entregas Logística (1:1 con trineo_carga, ~40% observaciones NULL)
    rutas = [
        "Ruta Estelar Europa-Atlántico",
        "Ruta Andina Sudamérica",
        "Ruta Norteamérica Express",
        "Ruta Pacífico-Asia",
        "Ruta Polar Transcontinental",
    ]
    obs_pendientes = [
        "Chimenea estrecha verificada",
        "Zona de vientos polares moderados",
        "Acceso por azotea confirmado",
        "Dejar junto al árbol principal",
    ]
    obs_entregado = [
        "Entregado sin ruido; galletas consumidas",
        "Entrega silenciosa confirmada por sensor",
        "Depósito perfecto bajo el árbol",
    ]
    obs_fallido = [
        "Perro guardián activó sensor térmico",
        "Alarma residencial activada al descenso",
        "Gato curioso bloqueó acceso a chimenea",
    ]

    entregas_rows: list[tuple[str, ...]] = []
    entrega_dt_base = datetime(2026, 12, 24, 21, 0, 0)

    for carga_id in range(1, 1201):
        ruta = rutas[(carga_id - 1) % len(rutas)]
        roll = rng.random()
        if roll < 0.40:
            estado = "Cargado en Trineo"
            fecha_entrega = None
            obs = None if rng.random() < 0.45 else rng.choice(obs_pendientes)
        elif roll < 0.52:
            estado = "En Taller"
            fecha_entrega = None
            obs = None if rng.random() < 0.45 else "Esperando último control de calidad"
        elif roll < 0.88:
            estado = "Entregado en Chimenea"
            dt = entrega_dt_base + timedelta(seconds=carga_id * 15)
            fecha_entrega = dt.strftime("%Y-%m-%d %H:%M:%S")
            obs = None if rng.random() < 0.40 else rng.choice(obs_entregado)
        elif roll < 0.95:
            estado = "Fallido por Alarma o Mascota"
            fecha_entrega = None
            obs = None if rng.random() < 0.25 else rng.choice(obs_fallido)
        else:
            estado = "Reintento"
            fecha_entrega = None
            obs = None if rng.random() < 0.40 else "Reprogramado para segundo sobrevuelo"

        entregas_rows.append(
            (
                str(carga_id),
                str(carga_id),
                sql_str(ruta),
                sql_str(estado),
                sql_str(obs),
                sql_str(fecha_entrega),
            )
        )

    total_records = (
        len(talleres_rows)
        + len(duendes_rows)
        + len(ninos_rows)
        + len(regalos_rows)
        + len(cartas_rows)
        + len(trineo_rows)
        + len(entregas_rows)
    )

    with out_path.open("w", encoding="utf-8") as fh:
        fh.write("-- ============================================================================\n")
        fh.write("-- NORTH POLE OPERATIONS ENGINE - SEED MASIVO DETERMINISTA\n")
        fh.write(f"-- Generado por scripts/generate_seed.py | Total registros: {total_records}\n")
        fh.write("-- ============================================================================\n\n")
        fh.write("USE north_pole_db;\n")
        fh.write("SET FOREIGN_KEY_CHECKS = 0;\n")
        fh.write("TRUNCATE TABLE entregas_logistica;\n")
        fh.write("TRUNCATE TABLE trineo_carga;\n")
        fh.write("TRUNCATE TABLE cartas_deseos;\n")
        fh.write("TRUNCATE TABLE regalos;\n")
        fh.write("TRUNCATE TABLE ninos;\n")
        fh.write("TRUNCATE TABLE duendes;\n")
        fh.write("TRUNCATE TABLE talleres;\n")
        fh.write("SET FOREIGN_KEY_CHECKS = 1;\n\n")
        fh.write("START TRANSACTION;\n\n")

        write_bulk_insert(
            fh,
            "talleres",
            ["taller_id", "nombre_taller", "especialidad", "capacidad_diaria", "supervisor"],
            talleres_rows,
        )
        write_bulk_insert(
            fh,
            "duendes",
            ["duende_id", "nombre", "rol", "nivel_eficiencia", "taller_id"],
            duendes_rows,
        )
        write_bulk_insert(
            fh,
            "ninos",
            [
                "nino_id",
                "nombre_completo",
                "pais",
                "ciudad",
                "coordenadas_gps",
                "zona_horaria",
                "comportamiento",
                "prioridad_comportamiento",
            ],
            ninos_rows,
        )
        write_bulk_insert(
            fh,
            "regalos",
            [
                "regalo_id",
                "nombre_juguete",
                "categoria",
                "materiales_requeridos",
                "stock_disponible",
                "peso_kg",
                "volumen_cm3",
                "estado_empaque",
                "taller_origen_id",
            ],
            regalos_rows,
        )
        write_bulk_insert(
            fh,
            "cartas_deseos",
            ["carta_id", "nino_id", "regalo_id", "canal_recepcion", "fecha_envio", "procesada"],
            cartas_rows,
        )
        write_bulk_insert(
            fh,
            "trineo_carga",
            ["carga_id", "regalo_id", "nino_id", "sector_trineo", "fecha_carga"],
            trineo_rows,
        )
        write_bulk_insert(
            fh,
            "entregas_logistica",
            [
                "entrega_id",
                "carga_id",
                "ruta_renos",
                "estado_paquete",
                "observaciones",
                "fecha_entrega",
            ],
            entregas_rows,
        )

        fh.write("COMMIT;\n")

    print(f"Generado {out_path} con {total_records} registros totales:")
    print(f"  - talleres:           {len(talleres_rows)}")
    print(f"  - duendes:            {len(duendes_rows)}")
    print(f"  - ninos:              {len(ninos_rows)}")
    print(f"  - regalos:            {len(regalos_rows)}")
    print(f"  - cartas_deseos:      {len(cartas_rows)}")
    print(f"  - trineo_carga:       {len(trineo_rows)}")
    print(f"  - entregas_logistica: {len(entregas_rows)}")


if __name__ == "__main__":
    main()
