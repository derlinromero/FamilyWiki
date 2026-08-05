# Despliegue a Produccion

Esta guia asume frontend en Vercel, backend en Render, PostgreSQL externo y fotos en Cloudflare R2.

## Backend en Render

Opcion recomendada: usar el `render.yaml` de la raiz del repo como Blueprint.

Render debe construir el backend con:

- Runtime: Docker
- Dockerfile: `./backend/Dockerfile`
- Docker context: `./backend`
- Health check path: `/healthz`

Variables requeridas en Render:

```env
DATABASE_URL=postgresql://user:password@host:5432/database?sslmode=require
SECRET_KEY=<generada por Render o una cadena larga propia>
CORS_ORIGINS=https://tu-frontend.vercel.app,https://tu-dominio.com
R2_ENDPOINT_URL=https://<account_id>.r2.cloudflarestorage.com
R2_ACCESS_KEY_ID=<access_key_id>
R2_SECRET_ACCESS_KEY=<secret_access_key>
R2_BUCKET_NAME=familywiki-photos
R2_PUBLIC_BASE_URL=https://media.tu-dominio.com
R2_UPLOAD_URL_TTL_SECONDS=300
```

Notas:

- Render inyecta `PORT`; `backend/startup.py` lo respeta al iniciar Uvicorn.
- El contenedor ejecuta migraciones Alembic antes de arrancar la API.
- `CORS_ORIGINS` debe incluir exactamente el origen del frontend, sin path y separado por comas si hay mas de uno.

## Frontend en Vercel

Configurar el proyecto de Vercel con:

- Root Directory: `frontend`
- Install Command: `npm ci`
- Build Command: `npm run build`
- Output Directory: `dist`
- Node.js: 22.x

Variable requerida en Vercel:

```env
VITE_API_URL=https://tu-backend.onrender.com
```

`frontend/vercel.json` reescribe las rutas a `index.html` para que React Router funcione al refrescar URLs como `/dashboard`, `/tree/:id`, `/share/:token` y `/branch/:token`.

## Cloudflare R2

El frontend sube fotos directo a R2 usando URLs firmadas, asi que el bucket debe permitir CORS desde el dominio de Vercel.

Ejemplo de CORS para el bucket:

```json
[
  {
    "AllowedOrigins": [
      "https://tu-frontend.vercel.app",
      "https://tu-dominio.com"
    ],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type", "x-amz-content-sha256"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

El dominio configurado en `R2_PUBLIC_BASE_URL` debe servir los objetos publicamente y coincidir con las URLs que el backend valida.

## Verificacion antes de publicar

Desde la raiz del repo:

```bash
cd frontend
npm test
npm run build

cd ../backend
./venv/bin/python -m pytest
python -m compileall -q app alembic startup.py main.py database.py
```

Despues de desplegar:

- `GET https://tu-backend.onrender.com/healthz` responde `{"status":"ok"}`.
- `GET https://tu-backend.onrender.com/docs` carga Swagger.
- El frontend inicia sesion/registro contra el backend de Render.
- Refrescar `/dashboard`, `/share/<token>` y `/branch/<token>` en Vercel no devuelve 404.
- Subir una foto hace `PUT` exitoso a R2 y luego guarda la URL en la API.
