# syntax=docker/dockerfile:1
FROM python:3.13-slim

WORKDIR /app

# Instalar dependencias del sistema necesarias para psycopg2-binary
RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 \
    && rm -rf /var/lib/apt/lists/*

# Copiar e instalar dependencias de Python
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copiar el código del backend
COPY . .

# Exponer el puerto de Uvicorn
EXPOSE 8000

# Usar el script de inicio en Python
CMD ["python3", "startup.py"]
