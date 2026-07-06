# ARCHITECTURE — FamilyWiki

## Vision Arquitectonica

FamilyWiki sigue una arquitectura web de tres capas:

- Presentacion: SPA React en `frontend/`.
- API y aplicacion: FastAPI en `backend/`.
- Datos: PostgreSQL, normalmente provisto por Neon en este proyecto, accedido mediante SQLAlchemy y migrado con Alembic.

## Capas Del Sistema

### Frontend

- `pages/`: pantallas principales como dashboard, arbol, branch page y vistas compartidas.
- `components/`: componentes reutilizables y modales.
- `services/`: cliente HTTP y funciones hacia la API.
- `context/`: estado global de autenticacion.

Componentes clave:

- `TreePage`: administracion del arbol, raiz, ramas, exportacion y editor principal.
- `BranchPage`: flujo publico de colaboracion por rama con autosave y preview editable.
- `SharedTreePage`: vista publica compartida del arbol.
- `FamilyTree`: renderizado visual del arbol con `@xyflow/react`.

### Backend

- `app/routes/`: definicion de endpoints.
- `app/models/`: modelos SQLAlchemy.
- `app/schemas/`: esquemas Pydantic.
- `app/utils/`: autenticacion y utilidades comunes.
- `database.py`: sesion y base de SQLAlchemy.
- `startup.py`: logica de arranque y migraciones en contenedor.

Rutas clave:

- `auth`: registro, login y `me`.
- `trees`: creacion, detalle, raiz, exportacion y ramas del arbol.
- `persons`: CRUD de personas por arbol.
- `share`: acceso compartido de solo lectura.
- `branches`: links de rama, borradores, preview y publicacion.

### Datos

Modelos principales:

- `User`
- `Tree`
- `Person`
- `Relationship`
- `BranchLink`
- `BranchDraftPerson`
- `BranchDraftRelationship`

## Flujos Principales

### Administracion Del Arbol

1. Usuario autenticado crea un arbol.
2. Agrega personas y relaciones.
3. Define `root_person_id`.
4. Gestiona ramas principales desde hijos directos de la raiz.

### Colaboracion Por Rama

1. Admin genera link privado para una rama.
2. Colaborador abre `/branch/:token`.
3. Backend entrega metadata y borrador actual.
4. Frontend permite agregar descendientes en borrador.
5. El borrador se guarda por autosave o guardado manual.
6. El colaborador revisa preview, corrige y publica.
7. Backend copia los datos al arbol final en transaccion.

### Comparticion Publica

1. Admin genera un token de arbol compartido.
2. Visitante abre la ruta publica.
3. El arbol se muestra en modo lectura.

## Decisiones Tecnicas Relevantes

- FastAPI: API tipada y clara con validacion integrada.
- SQLAlchemy + Alembic: persistencia relacional y migraciones controladas.
- React + Vite: desarrollo rapido y SPA moderna.
- React Flow: visualizacion interactiva del arbol.
- Colaboracion por token: menor friccion para familiares invitados.
- Preview principalmente en frontend: mejor respuesta interactiva en el flujo colaborativo.
- Publicacion transaccional: evita escrituras parciales en el arbol final.

## Riesgos Tecnicos Actuales

- Dependencia de Neon PostgreSQL puede introducir fallos de conectividad o sesiones SSL inestables en entornos locales.
- El dominio genealogico esta simplificado y no cubre uniones complejas.
- El crecimiento del arbol puede afectar legibilidad del PDF o del grafo completo.
