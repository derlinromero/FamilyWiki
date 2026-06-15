# FamilyWiki

Creador de árboles genealógicos interactivos. Diseña, visualiza y comparte la historia de tu familia a través de diagramas interactivos y colaborativos.

## Características

- **Gestión de árboles genealógicos**: Crea múltiples árboles familiares.
- **Gestión de personas**: Añade, edita y elimina personas en cada árbol.
- **Visualización interactiva**: Explora el árbol genealógico con un diagrama interactivo basado en nodos (XYFlow/React Flow).
- **Compartir árboles**: Comparte tus árboles genealógicos con otros usuarios.
- **Autenticación de usuarios**: Registro e inicio de sesión seguro.

## Tech Stack

**Backend:**
- Python 3
- FastAPI
- SQLAlchemy
- PostgreSQL (Neon)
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
│   ├── database.py         # Configuración de SQLAlchemy
│   ├── main.py             # Punto de entrada de FastAPI
│   └── requirements.txt    # Dependencias de Python
├── frontend/               # Aplicación React
│   ├── src/
│   │   ├── components/     # Componentes reutilizables
│   │   ├── pages/          # Páginas principales
│   │   ├── services/       # Llamadas a la API
│   │   └── context/        # Contextos de React (Auth)
│   └── package.json
└── README.md
```

## Requisitos Previos

- Python 3.8+
- Node.js 18+
- PostgreSQL (o cuenta en [Neon](https://neon.tech/))

## Instalación y Ejecución

### 1. Clonar el repositorio

```bash
git clone https://github.com/tu-usuario/FamilyWiki.git
cd FamilyWiki
```

### 2. Configurar el Backend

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

**Variables de entorno del backend (.env):**
```env
DATABASE_URL=postgresql://user:password@host:port/database
SECRET_KEY=tu_clave_secreta_jwt
```

**Nota:** La base de datos debe estar creada previamente. SQLAlchemy creará las tablas automáticamente al iniciar la aplicación.

```bash
# Iniciar el servidor
cd .. && python -m backend.main
# o desde la raíz del backend:
uvicorn main:app --reload
```

El backend estará disponible en `http://localhost:8000`.

Documentación interactiva de la API: `http://localhost:8000/docs`

### 3. Configurar el Frontend

```bash
cd frontend

# Instalar dependencias
npm install

# Crear archivo de variables de entorno
cp .env.example .env
# Editar .env si es necesario
```

**Variables de entorno del frontend (.env):**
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
