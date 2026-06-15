#!/usr/bin/env python3
import subprocess
import sys

from sqlalchemy import create_engine, inspect
from database import DATABASE_URL


def check_alembic_version():
    """Verifica si la tabla alembic_version existe."""
    engine = create_engine(DATABASE_URL)
    inspector = inspect(engine)
    return "alembic_version" in inspector.get_table_names()


def check_tables_exist():
    """Verifica si las tablas de la aplicación ya existen."""
    engine = create_engine(DATABASE_URL)
    inspector = inspect(engine)
    tables = inspector.get_table_names()
    return "users" in tables and "trees" in tables


def run_command(cmd):
    """Ejecuta un comando y retorna su código de salida."""
    result = subprocess.run(cmd, shell=True)
    return result.returncode


def main():
    if check_alembic_version():
        print("[startup] Tabla alembic_version encontrada. Ejecutando upgrade...")
        code = run_command("alembic upgrade head")
        if code != 0:
            sys.exit(code)
    elif check_tables_exist():
        print("[startup] Tablas existen pero alembic_version no está. Marcando migración como aplicada...")
        code = run_command("alembic stamp head")
        if code != 0:
            sys.exit(code)
    else:
        print("[startup] Base de datos nueva. Ejecutando migraciones...")
        code = run_command("alembic upgrade head")
        if code != 0:
            sys.exit(code)

    print("[startup] Iniciando Uvicorn...")
    # Usar os.execvp para reemplazar el proceso actual con Uvicorn
    # (como hace exec en shell, sin crear un proceso hijo)
    sys.stdout.flush()
    sys.stderr.flush()
    os.execvp("uvicorn", ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"])


if __name__ == "__main__":
    import os
    main()
