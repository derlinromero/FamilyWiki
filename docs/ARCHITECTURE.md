# ARCHITECTURE — FamilyWiki

## Visión Arquitectónica

FamilyWiki sigue una arquitectura web de tres capas:

- Presentación: SPA React en `frontend/`.
- API y aplicación: FastAPI en `backend/`.
- Datos: PostgreSQL, normalmente provisto por Neon en este proyecto, accedido mediante SQLAlchemy y migrado con Alembic.

## Capas Del Sistema

### Frontend

- `pages/`: pantallas principales como dashboard, árbol, branch page y vistas compartidas.
- `components/`: componentes reutilizables y modales.
- `services/`: cliente HTTP y funciones hacia la API.
- `context/`: estado global de autenticación.

Componentes clave:

- `TreePage`: administración del árbol, fundadores, ramas, exportación, agregar hijos y editor principal.
- `BranchPage`: flujo público de colaboración por rama con autosave y preview editable.
- `SharedTreePage`: vista pública compartida del árbol.
- `FamilyTree`: renderizado visual del árbol con `@xyflow/react`.

### Backend

- `app/routes/`: definición de endpoints.
- `app/models/`: modelos SQLAlchemy.
- `app/schemas/`: esquemas Pydantic.
- `app/utils/`: autenticación y utilidades comunes.
- `database.py`: sesión y base de SQLAlchemy.
- `startup.py`: lógica de arranque y migraciones en contenedor.

Rutas clave:

- `auth`: registro, login y `me`.
- `trees`: creación, detalle, fundadores, exportación y ramas del árbol.
- `persons`: CRUD de personas por árbol.
- `share`: acceso compartido de solo lectura.
- `branches`: links de rama, borradores, preview y publicación.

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

### Administración Del Árbol

1. Usuario autenticado crea un árbol.
2. Agrega personas y relaciones.
3. Define uno o dos fundadores.
4. Gestiona ramas principales desde hijos directos del núcleo fundador.
5. Agrega hijos desde personas existentes mediante un flujo simple.

### Colaboración Por Rama

1. Admin genera link privado para una rama.
2. Colaborador abre `/branch/:token`.
3. Backend entrega metadata y borrador actual.
4. Frontend permite agregar descendientes en borrador.
5. El borrador se guarda por autosave o guardado manual.
6. El colaborador revisa preview, corrige y publica.
7. Backend copia los datos al árbol final en transacción.

### Compartición Pública

1. Admin genera un token de árbol compartido.
2. Visitante abre la ruta pública.
3. El árbol se muestra en modo lectura.

## Decisiones Técnicas Relevantes

- FastAPI: API tipada y clara con validación integrada.
- SQLAlchemy + Alembic: persistencia relacional y migraciones controladas.
- React + Vite: desarrollo rápido y SPA moderna.
- React Flow: visualización interactiva del árbol.
- Colaboración por token: menor fricción para familiares invitados.
- Preview principalmente en frontend: mejor respuesta interactiva en el flujo colaborativo.
- Publicación transaccional: evita escrituras parciales en el árbol final.

### Política Visual Del Grafo

El backend puede almacenar hasta dos progenitores por persona. Sin embargo, el grafo principal actual prioriza la descendencia desde fundadores.

- La pareja visible del producto actual es la pareja fundadora, cuando existen dos fundadores.
- Los progenitores externos posteriores a fundadores no se dibujan como nodos del canvas.
- Si un hijo tiene un progenitor visible del núcleo descendiente y otro progenitor externo oculto, el hijo se muestra bajo el progenitor visible.
- Las personas realmente sueltas siguen apareciendo como `Sin conectar`.
- Los modos avanzados de segundo progenitor quedan disponibles vía API para una posible reactivación futura.

### Estadísticas De Descendencia

El backend es la fuente oficial para estadísticas de descendencia. Los conteos se calculan en vivo desde `relationships`, no desde `children_ids`, por medio de `app/services/descendant_stats.py`.

- `descendants_total` cuenta todos los descendientes alcanzables sin límite de generaciones.
- `descendants_by_generation` agrupa por distancia generacional: hijos, nietos, bisnietos, tataranietos, choznos y generaciones posteriores.
- Si una persona es alcanzable por más de una ruta, se cuenta una sola vez en la generación más cercana.
- Para dos fundadores, la estadística del árbol representa la unión de descendientes alcanzables desde cualquiera de los fundadores.
- Las personas fuera del núcleo fundador devuelven `descendants_total = null` y no muestran sección de descendencia en UI.
- No hay cache persistido en base de datos; el servicio queda encapsulado para permitir cache futuro si el tamaño o tráfico del árbol lo requiere.

## Riesgos Técnicos Actuales

- Dependencia de Neon PostgreSQL puede introducir fallos de conectividad o sesiones SSL inestables en entornos locales.
- El backend soporta progenitores secundarios, pero la UI principal los oculta por decisión de producto. Si se reactivan visualmente en el futuro, habrá que rediseñar la experiencia del canvas y los paneles.
- El crecimiento del árbol puede afectar legibilidad del PDF o del grafo completo.
