# FamilyWiki

Creador de árboles genealógicos interactivos. Diseña, visualiza y comparte la historia de tu familia a través de diagramas interactivos y colaborativos.

## Características

- **Gestión de árboles genealógicos**: Crea múltiples árboles familiares.
- **Gestión de personas**: Añade, edita y elimina personas en cada árbol.
- **Visualización interactiva**: Explora el árbol genealógico con un diagrama interactivo basado en nodos (XYFlow/React Flow).
- **Compartir árboles**: Comparte tus árboles genealógicos con otros usuarios.
- **Autenticación de usuarios**: Registro e inicio de sesión seguro.

## Documentación

- [docs/PRD.md](docs/PRD.md): Resume el problema, objetivos, alcance y valor del producto.
- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md): Lista los requerimientos funcionales, no funcionales y restricciones del dominio.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): Describe la arquitectura general del sistema, sus capas y flujos principales.
- [docs/STARTUP_SHEET.md](docs/STARTUP_SHEET.md): Sirve como hoja rápida de arranque para levantar y probar el proyecto.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Checklist para desplegar frontend en Vercel y backend en Render.

## Tech Stack

**Backend:**
- Python 3
- FastAPI
- SQLAlchemy
- PostgreSQL, normalmente alojado en Neon
- JWT Authentication

**Frontend:**
- React 19
- Vite
- Tailwind CSS
- React Router DOM
- XYFlow (React Flow) - Diagramas interactivos
- Axios

## Estructura del Proyecto

```
FamilyWiki/
├── backend/                 # API REST con FastAPI
│   ├── app/
│   │   ├── models/         # Modelos SQLAlchemy (User, Tree, Person, Relationship)
│   │   ├── routes/         # Endpoints de la API (auth, trees, persons, share)
│   │   ├── schemas/        # Pydantic schemas para validación
│   │   └── utils/          # Utilidades (autenticación)
│   ├── alembic/            # Migraciones de base de datos
│   ├── database.py         # Configuración de SQLAlchemy
│   ├── main.py             # Punto de entrada de FastAPI
│   ├── requirements.txt    # Dependencias de Python
│   ├── Dockerfile          # Imagen Docker del backend
│   └── startup.py          # Script de inicio del contenedor
├── frontend/               # Aplicación React
│   ├── src/
│   │   ├── components/     # Componentes reutilizables
│   │   ├── pages/          # Páginas principales
│   │   ├── services/       # Llamadas a la API
│   │   └── context/        # Contextos de React (Auth)
│   ├── package.json
│   └── Dockerfile          # Imagen Docker del frontend
├── docker-compose.yml      # Orquestación de servicios
└── README.md
```

## Requisitos Previos

- [Docker](https://docs.docker.com/get-docker/) y Docker Compose
- PostgreSQL (o cuenta en [Neon](https://neon.tech/))

> **Alternativa:** Si prefieres no usar Docker, necesitarás Python 3.8+ y Node.js 18+. Ver sección [Desarrollo sin Docker](#desarrollo-sin-docker).

## Instalación y Ejecución

### 1. Clonar el repositorio

```bash
git clone https://github.com/tu-usuario/FamilyWiki.git
cd FamilyWiki
```

### 2. Configurar variables de entorno

```bash
# Backend
cd backend
cp .env.example .env
# Editar .env con tus credenciales de base de datos
```

**Variables de entorno del backend (`backend/.env`):**
```env
DATABASE_URL=postgresql://user:password@host.neon.tech:5432/database?sslmode=require
SECRET_KEY=tu_clave_secreta_jwt
R2_ENDPOINT_URL=https://<account_id>.r2.cloudflarestorage.com
R2_ACCESS_KEY_ID=tu_access_key_id
R2_SECRET_ACCESS_KEY=tu_secret_access_key
R2_BUCKET_NAME=familywiki-photos
R2_PUBLIC_BASE_URL=https://media.tu-dominio.com
R2_UPLOAD_URL_TTL_SECONDS=300
```

### 3. Levantar con Docker

Desde la raíz del proyecto:

```bash
# Construir imágenes y levantar contenedores
docker compose up --build

# O en segundo plano
docker compose up --build -d
```

**Accesos:**
- **Backend:** http://localhost:8000
- **Frontend:** http://localhost:5173
- **Documentación API:** http://localhost:8000/docs

**Comandos útiles:**
```bash
# Ver logs
docker compose logs -f

# Ver logs solo del backend
docker compose logs -f backend

# Detener contenedores
docker compose down

# Detener y eliminar volúmenes (datos locales)
docker compose down -v
```

**Nota sobre migraciones:** El backend incluye [Alembic](https://alembic.sqlalchemy.org/). Al iniciar el contenedor, se ejecuta automáticamente un script (`startup.py`) que detecta si la base de datos necesita migraciones o si las tablas ya existen (por ejemplo, si ya las creaste manualmente antes).

---

## Desarrollo sin Docker

Si prefieres ejecutar el proyecto directamente en tu máquina:

### Backend

```bash
cd backend

# Crear entorno virtual
python -m venv venv

# Activar entorno virtual
# Linux/Mac:
source venv/bin/activate
# Windows:
venv\Scripts\activate

# Instalar dependencias
pip install -r requirements.txt

# Crear archivo de variables de entorno
cp .env.example .env
# Editar .env con tus credenciales
```

```bash
# Iniciar el servidor
uvicorn main:app --reload
```

El backend estará disponible en `http://localhost:8000`.

### Frontend

```bash
cd frontend

# Instalar dependencias
npm install

# Crear archivo de variables de entorno
cp .env.example .env
# Editar .env si es necesario
```

**Variables de entorno del frontend (`frontend/.env`):**
```env
VITE_API_URL=http://localhost:8000
```

```bash
# Iniciar servidor de desarrollo
npm run dev
```

El frontend estará disponible en `http://localhost:5173`.

## Scripts Disponibles

### Backend

| Comando | Descripción |
|---------|-------------|
| `python -m backend.main` | Iniciar servidor FastAPI |
| `uvicorn main:app --reload` | Iniciar con hot-reload (desde /backend) |

### Frontend

| Comando | Descripción |
|---------|-------------|
| `npm run dev` | Iniciar servidor de desarrollo (Vite) |
| `npm run build` | Compilar para producción |
| `npm run preview` | Previsualizar build de producción |
| `npm run lint` | Ejecutar ESLint |

## API Endpoints

La API está documentada automáticamente con Swagger en `/docs` y ReDoc en `/redoc`.

**Rutas principales:**
- `POST /auth/register` - Registro de usuario
- `POST /auth/login` - Inicio de sesión
- `GET /trees` - Listar árboles del usuario
- `POST /trees` - Crear nuevo árbol
- `GET /trees/{id}` - Obtener árbol específico
- `GET /persons` - Listar personas
- `POST /persons` - Crear persona
- `GET /share/{token}` - Acceder a árbol compartido
