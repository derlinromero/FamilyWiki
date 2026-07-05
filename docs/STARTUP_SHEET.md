# STARTUP SHEET — FamilyWiki

## Prerequisitos

- Docker y Docker Compose
- O bien Python 3.8+ y Node.js 18+ para ejecucion local sin Docker
- Credenciales validas de PostgreSQL, normalmente una base alojada en Neon

## Variables De Entorno

### Backend `backend/.env`

```env
DATABASE_URL=postgresql://user:password@host.neon.tech:5432/database?sslmode=require
SECRET_KEY=tu_clave_secreta
```

### Frontend `frontend/.env`

```env
VITE_API_URL=http://localhost:8000
```

## Arranque Rapido Con Docker

Desde la raiz del proyecto:

```bash
docker compose up --build -d
```

Verificaciones:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:8000`
- Swagger: `http://localhost:8000/docs`

Logs utiles:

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

## Flujo Minimo De Prueba

1. Abrir `http://localhost:5173`.
2. Registrar usuario o iniciar sesion.
3. Crear un arbol.
4. Agregar la primera persona.
5. Definir la raiz del arbol.
6. Agregar un hijo directo de la raiz.
7. Generar un link de rama.
8. Abrir `/branch/:token` y probar colaboracion.

## Validaciones Rapidas Recomendadas

- `backend`: `http://localhost:8000/docs` responde `200`
- `frontend`: la pagina de login o dashboard carga
- `docker compose ps`: backend y frontend aparecen en `Up`
- El backend no muestra errores de migracion al iniciar

## Notas

- El contenedor backend ejecuta migraciones automaticamente por medio de `startup.py`.
- En este proyecto la base suele estar alojada en Neon, por lo que errores de SSL o cortes de conexion pueden venir de la sesion remota y no necesariamente del contenedor.
- En desarrollo local conviene permitir tanto `localhost` como `127.0.0.1` para evitar problemas de CORS entre frontend y backend.
- Para el flujo de ramas colaborativas, el administrador necesita login; el colaborador no.
