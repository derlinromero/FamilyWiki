#!/usr/bin/env python3
import os
import subprocess
import sys

from sqlalchemy import create_engine, inspect
from database import DATABASE_URL


def get_engine():
    """Crea un engine SQLAlchemy a partir de la configuración actual."""
    return create_engine(DATABASE_URL)


def get_table_names(engine):
    """Obtiene los nombres de tablas visibles en la base de datos actual."""
    inspector = inspect(engine)
    return inspector.get_table_names()


def has_alembic_version_table(engine):
    """Verifica si la tabla alembic_version existe."""
    table_names = get_table_names(engine)
    return "alembic_version" in table_names


def has_app_tables(engine):
    """Verifica si las tablas principales de la aplicación ya existen."""
    table_names = get_table_names(engine)
    return "users" in table_names and "trees" in table_names


def run_command(cmd):
    """Ejecuta un comando y retorna su código de salida."""
    result = subprocess.run(cmd, check=False)
    return result.returncode


def ensure_database_schema(engine):
    """Decide cómo sincronizar el esquema antes de arrancar la API."""
    if has_alembic_version_table(engine):
        print("[startup] Tabla alembic_version encontrada. Ejecutando upgrade...")
        return run_command(["alembic", "upgrade", "head"])

    if has_app_tables(engine):
        print("[startup] Tablas existen pero alembic_version no está. Marcando migración como aplicada...")
        return run_command(["alembic", "stamp", "head"])

    print("[startup] Base de datos nueva. Ejecutando migraciones...")
    return run_command(["alembic", "upgrade", "head"])


def exec_uvicorn():
    """Reemplaza el proceso actual con Uvicorn."""
    host = os.getenv("HOST", "0.0.0.0")
    port = os.getenv("PORT", "8000")
    print("[startup] Iniciando Uvicorn...")
    sys.stdout.flush()
    sys.stderr.flush()
    os.execvp("uvicorn", ["uvicorn", "main:app", "--host", host, "--port", port])


def main():
    engine = get_engine()
    code = ensure_database_schema(engine)
    if code != 0:
        sys.exit(code)

    exec_uvicorn()


if __name__ == "__main__":
    main()
