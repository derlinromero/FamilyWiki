# STARTUP SHEET — FamilyWiki

## Prerrequisitos

- Docker y Docker Compose
- O bien Python 3.8+ y Node.js 18+ para ejecución local sin Docker
- Credenciales válidas de PostgreSQL, normalmente una base alojada en Neon

## Variables De Entorno

### Backend `backend/.env`

Mínimo para API y base:

```env
DATABASE_URL=postgresql://user:password@host.neon.tech:5432/database?sslmode=require
SECRET_KEY=tu_clave_secreta
```

Para fotos de personas con Cloudflare R2:

```env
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
4. Agregar uno o dos candidatos a fundadores con fecha de nacimiento.
5. Definir fundador 1 y, opcionalmente, fundador 2.
6. Agregar un hijo desde una tarjeta fundadora.
7. Si existen dos fundadores, verificar que el hijo queda asociado a ambos progenitores.
8. Agregar un hijo desde una persona no fundadora y verificar que queda bajo esa persona.
9. Crear una persona auxiliar/no conectada y confirmar que aparece como `Sin conectar`.
10. Verificar que el árbol muestra la descendencia desde fundadores.
11. Verificar que la tarjeta de descendencia del fundador o núcleo fundador muestra total y desglose generacional.
12. Seleccionar una persona dentro del núcleo fundador y verificar su detalle de descendencia.
13. Subir o cambiar una foto de persona y confirmar que aparece en formulario y árbol.
14. Abrir `/share/:shareToken`, seleccionar una persona y confirmar que el detalle público muestra descendencia en modo lectura.
15. Exportar el árbol como TXT y confirmar que incluye la línea global de descendencia.
16. Exportar PDF visual desde la vista admin.
17. Generar un link de rama.
18. Abrir `/branch/:token` y completar una rama desde vista móvil o responsive.
19. En colaboración, agregar hijos, guardar borrador, revisar preview y publicar.
20. Confirmar que una rama publicada queda en modo solo lectura.

## Validaciones Rápidas Recomendadas

- `backend`: `http://localhost:8000/docs` responde `200`
- `frontend`: la página de login o dashboard carga
- `docker compose ps`: backend y frontend aparecen en `Up`
- El backend no muestra errores de migración al iniciar
- La creación de fundadores rechaza fundadores duplicados o con progenitores.
- La creación de relaciones rechaza más de dos progenitores y ciclos.
- Los hijos directos de dos fundadores no se duplican en el árbol ni en conteos.
- Los progenitores externos creados vía API no aparecen en el canvas principal si no descienden del núcleo fundador.
- La publicación colaborativa se bloquea si faltan datos obligatorios.
- La publicación colaborativa permite falta de foto solo cuando se marca `No tengo foto de esta persona`.
- La vista pública muestra árbol, fotos, fechas y estadísticas en modo lectura.
- `npm run build` compila el frontend.
- `npm run test` ejecuta pruebas frontend.
- Desde `backend/`, `python -m unittest discover tests` ejecuta pruebas backend.

## Notas

- El contenedor backend ejecuta migraciones automáticamente por medio de `startup.py`.
- En este proyecto la base suele estar alojada en Neon, por lo que errores de SSL o cortes de conexión pueden venir de la sesión remota y no necesariamente del contenedor.
- En desarrollo local conviene permitir tanto `localhost` como `127.0.0.1` para evitar problemas de CORS entre frontend y backend.
- Para el flujo de ramas colaborativas, el administrador necesita login; el colaborador no.
- Las fotos usan object storage; si las variables `R2_*` faltan o son inválidas, los flujos de carga de fotos pueden fallar aunque el resto de la app funcione.
- El backend es la fuente oficial de estadísticas de descendencia; si el frontend muestra conteos inesperados, revisar primero la respuesta de API.
- `parent_id`, si aparece en respuestas o payloads antiguos, debe tratarse como compatibilidad temporal. El flujo nuevo debe usar `progenitor_ids`.
