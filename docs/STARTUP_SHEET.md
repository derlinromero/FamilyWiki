# STARTUP SHEET — FamilyWiki

## Prerrequisitos

- Docker y Docker Compose
- O bien Python 3.8+ y Node.js 18+ para ejecución local sin Docker
- Credenciales válidas de PostgreSQL, normalmente una base alojada en Neon

## Variables De Entorno

### Backend `backend/.env`

```env
DATABASE_URL=postgresql://user:password@host.neon.tech:5432/database?sslmode=require
SECRET_KEY=tu_clave_secreta
R2_ENDPOINT_URL=https://<account_id>.r2.cloudflarestorage.com
R2_ACCESS_KEY_ID=tu_access_key_id
R2_SECRET_ACCESS_KEY=tu_secret_access_key
R2_BUCKET_NAME=familywiki-photos
R2_PUBLIC_BASE_URL=https://media.tu-dominio.com
R2_UPLOAD_URL_TTL_SECONDS=300
```

### Frontend `frontend/.env`

```env
VITE_API_URL=http://localhost:8000
```

## Arranque Rápido Con Docker

Desde la raíz del proyecto:

```bash
docker compose up --build -d
```

Verificaciones:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:8000`
- Swagger: `http://localhost:8000/docs`

Logs útiles:

```bash
docker compose logs -f
docker compose logs -f backend
docker compose logs -f frontend
```

## Arranque Local Sin Docker

### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

## Flujo Mínimo De Prueba

1. Abrir `http://localhost:5173`.
2. Registrar usuario o iniciar sesión.
3. Crear un árbol.
4. Agregar uno o dos candidatos a fundadores.
5. Definir fundador 1 y, opcionalmente, fundador 2.
6. Agregar un hijo desde una tarjeta del árbol.
7. Verificar que el árbol muestra la descendencia desde fundadores.
8. Verificar que la tarjeta de descendencia del fundador o núcleo fundador muestra total y desglose generacional.
9. Seleccionar una persona dentro del núcleo fundador y verificar su detalle de descendencia.
10. Abrir `/share/:shareToken`, seleccionar una persona y confirmar que el detalle público muestra descendencia en modo lectura.
11. Exportar el árbol como TXT y confirmar que incluye la línea global de descendencia.
12. Generar un link de rama.
13. Abrir `/branch/:token` y probar colaboración.

## Validaciones Rápidas Recomendadas

- `backend`: `http://localhost:8000/docs` responde `200`
- `frontend`: la página de login o dashboard carga
- `docker compose ps`: backend y frontend aparecen en `Up`
- El backend no muestra errores de migración al iniciar

## Notas

- El contenedor backend ejecuta migraciones automáticamente por medio de `startup.py`.
- En este proyecto la base suele estar alojada en Neon, por lo que errores de SSL o cortes de conexión pueden venir de la sesión remota y no necesariamente del contenedor.
- En desarrollo local conviene permitir tanto `localhost` como `127.0.0.1` para evitar problemas de CORS entre frontend y backend.
- Para el flujo de ramas colaborativas, el administrador necesita login; el colaborador no.
