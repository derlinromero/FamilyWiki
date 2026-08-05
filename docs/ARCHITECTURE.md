# ARCHITECTURE — FamilyWiki

## Visión Arquitectónica

FamilyWiki sigue una arquitectura web de tres capas:

- Presentación: SPA React en `frontend/`.
- API y aplicación: FastAPI en `backend/`.
- Datos: PostgreSQL, normalmente provisto por Neon en este proyecto, accedido mediante SQLAlchemy y migrado con Alembic.
- Archivos: object storage compatible con S3 para fotos de personas.

La arquitectura actual usa `relationships` como fuente de verdad para filiación. El modelo soporta uno o dos fundadores por árbol y hasta dos progenitores por persona. La UI principal mantiene un canvas enfocado en descendencia desde el núcleo fundador.

## Capas Del Sistema

### Frontend

- `pages/`: pantallas principales como dashboard, árbol, branch page y vistas compartidas.
- `components/`: componentes reutilizables y modales.
- `services/`: cliente HTTP y funciones hacia la API.
- `context/`: estado global de autenticación.

Componentes clave:

- `TreePage`: administración del árbol, fundadores, ramas, exportación, agregar hijos y editor principal.
- `BranchPage`: flujo público de colaboración por rama con autosave, edición mobile-first y preview editable.
- `SharedTreePage`: vista pública compartida del árbol.
- `FamilyTree`: renderizado visual del árbol con `@xyflow/react`.
- Componentes de foto: carga, recorte, avatar circular y estado de foto no disponible.

### Backend

- `app/routes/`: definición de endpoints.
- `app/models/`: modelos SQLAlchemy.
- `app/schemas/`: esquemas Pydantic.
- `app/services/`: lógica de dominio compartida, como estadísticas de descendencia.
- `app/utils/`: autenticación y utilidades comunes.
- `database.py`: sesión y base de SQLAlchemy.
- `startup.py`: lógica de arranque y migraciones en contenedor.

Rutas clave:

- `auth`: registro, login y `me`.
- `trees`: creación, detalle, fundadores, exportación y ramas del árbol.
- `persons`: CRUD de personas por árbol y creación de hijos desde persona existente.
- `share`: acceso compartido de solo lectura.
- `branches`: links de rama, borradores, preview y publicación.
- Rutas de fotos: generación de URLs firmadas y persistencia de referencias a foto.

### Datos

Modelos principales:

- `User`
- `Tree`
- `Person`
- `Relationship`
- `BranchLink`
- `BranchDraftPerson`
- `BranchDraftRelationship`

## Modelo Genealógico

### Tree

Campos relevantes:

- `founder_person_1_id`
- `founder_person_2_id`
- `root_person_id`, si existe, queda como compatibilidad transitoria y no debe ser la regla funcional principal.

Reglas:

- Un árbol puede existir con cero fundadores mientras el administrador lo prepara.
- Un árbol operativo para descendencia debe tener uno o dos fundadores.
- Ambos fundadores deben pertenecer al mismo árbol.
- Los fundadores no pueden ser la misma persona.
- Los fundadores no pueden tener progenitores.

### Person

Campos relevantes:

- `name`
- `gender`
- `birth_date`
- `photo_url` o referencia equivalente a foto persistida.

Reglas:

- `gender` se limita a `male` y `female`.
- `birth_date` se almacena como fecha completa.
- `photo_url` es opcional.
- Una persona auxiliar/no conectada puede existir sin progenitores.

### Relationship

`relationships` es la fuente de verdad para progenitores.

Reglas:

- Cada fila representa una relación `parent_id -> child_id`.
- Un `child_id` puede tener máximo dos filas.
- No se permite duplicado `child_id + parent_id`.
- Los progenitores deben pertenecer al mismo árbol que el hijo.
- Una persona no puede ser progenitor de sí misma.
- Si una persona tiene dos progenitores, ambos deben tener géneros distintos.
- Las validaciones deben impedir ciclos.

### Branch Draft

El borrador colaborativo no escribe en `persons` ni `relationships` hasta publicar.

Campos relevantes:

- `BranchDraftPerson.birth_date`
- `BranchDraftPerson.photo_url`
- `BranchDraftPerson.photo_unavailable`
- `BranchDraftRelationship`

Reglas:

- Una persona del draft puede mantener una o dos relaciones parentales dentro del borrador según el caso.
- El colaborador trabaja sobre su rama, no sobre personas existentes fuera de ella.
- La publicación copia datos válidos al árbol final en una transacción.
- `photo_unavailable` permite publicar una persona sin foto cuando el colaborador declara que no la tiene.
- `photo_unavailable` no se convierte en campo de la persona final.

## Contratos De API

### PersonCreate

Campos conceptuales:

- `name`
- `gender`
- `birth_date`
- `photo_url`
- `progenitor_ids`

Reglas:

- `progenitor_ids` acepta cero, uno o dos ids en payload bruto.
- El backend valida si cero progenitores aplica al caso: fundador, persona auxiliar/no conectada o estado preparatorio del árbol.
- Si existe compatibilidad con `parent_id`, debe normalizarse internamente como `progenitor_ids = [parent_id]`.
- Si llegan `progenitor_ids` y `parent_id`, `progenitor_ids` tiene prioridad.

### PersonUpdate

La edición normal desde UI admin actualiza datos básicos como `name`, `gender`, `birth_date` y foto. No debe reemplazar progenitores por defecto, para evitar borrar relaciones avanzadas creadas vía API.

Si una operación especializada reemplaza progenitores, debe pasar por las validaciones centrales de relaciones.

### PersonResponse

Debe exponer:

- `progenitor_ids`
- `children_ids`, si se mantiene como comodidad transitoria.
- `birth_date`
- `photo_url`
- estadísticas de descendencia cuando apliquen.

`parent_id` no debe ser el campo principal. Si se devuelve por compatibilidad, debe derivarse desde `progenitor_ids` y no usarse como fuente de verdad.

### TreeResponse

Debe exponer:

- `founder_person_1_id`
- `founder_person_2_id`
- personas y relaciones necesarias para renderizar el árbol.
- estadísticas del núcleo fundador.

## Construcción De Grafo

Las estructuras internas recomendadas son:

- `parents_by_child: dict[int, list[int]]`
- `children_by_parent: dict[int, list[int]]`

Estas estructuras deben usarse en:

- validación de ciclos.
- validación de fundadores.
- validación de progenitores.
- cálculo de alcance del núcleo fundador.
- serialización de respuestas.
- estadísticas de descendencia.

El frontend nuevo debe derivar hijos desde `progenitor_ids`. `children_ids` puede existir como respuesta derivada o compatibilidad, pero no debe guiar código nuevo.

## Flujos Principales

### Administración Del Árbol

1. Usuario autenticado crea un árbol.
2. Agrega personas iniciales o auxiliares.
3. Define uno o dos fundadores.
4. Gestiona ramas principales desde hijos directos del núcleo fundador.
5. Agrega hijos desde personas existentes mediante un flujo simple.
6. Para hijos directos de dos fundadores, el frontend envía ambos fundadores como progenitores.
7. Para hijos desde no fundadores, el frontend envía la persona seleccionada como único progenitor.

### Colaboración Por Rama

1. Admin genera link privado para una rama.
2. Colaborador abre `/branch/:token`.
3. Backend entrega metadata y borrador actual.
4. Frontend permite completar la persona actual, agregar descendientes y navegar subramas.
5. El borrador se guarda por autosave o guardado manual.
6. El colaborador revisa preview, corrige pendientes y publica.
7. Backend valida el borrador y copia los datos al árbol final en transacción.
8. Una rama publicada queda en modo solo lectura.

### Compartición Pública

1. Admin genera un token de árbol compartido.
2. Visitante abre la ruta pública.
3. El árbol se muestra en modo lectura con fechas, fotos y estadísticas cuando apliquen.

## Decisiones Técnicas Relevantes

- FastAPI: API tipada y clara con validación integrada.
- SQLAlchemy + Alembic: persistencia relacional y migraciones controladas.
- React + Vite: desarrollo rápido y SPA moderna.
- React Flow: visualización interactiva del árbol.
- Colaboración por token: menor fricción para familiares invitados.
- Preview principalmente en frontend: mejor respuesta interactiva en el flujo colaborativo.
- Publicación transaccional: evita escrituras parciales en el árbol final.
- Cloudflare R2: object storage recomendado para fotos por costo, simplicidad y compatibilidad S3.

### Política Visual Del Grafo

El backend puede almacenar hasta dos progenitores por persona. Sin embargo, el grafo principal actual prioriza la descendencia desde fundadores.

- La pareja visible del producto actual es la pareja fundadora, cuando existen dos fundadores.
- Los progenitores externos posteriores a fundadores no se dibujan como nodos del canvas.
- Si un hijo tiene un progenitor visible del núcleo descendiente y otro progenitor externo oculto, el hijo se muestra bajo el progenitor visible.
- Las personas realmente sueltas siguen apareciendo como `Sin conectar`.
- Los modos avanzados de segundo progenitor quedan disponibles vía API para una posible reactivación futura.
- El mismo layout genealógico debe mantenerse en admin, colaboración y público.
- El árbol debe reajustar `fitView` cuando cambian nodos, edges o tamaño del contenedor.
- La separación vertical debe considerar tarjetas más altas por fecha, foto, acciones admin, badge de fundador, estado desconectado y conteos.

### Fotos

No se guardan binarios en Neon/PostgreSQL. Las fotos se almacenan en object storage y la base guarda una referencia como `photo_url` o `photo_key`.

Flujo:

1. Frontend solicita URL firmada al backend.
2. Frontend sube imagen al storage.
3. Backend guarda la referencia de foto.
4. Frontend renderiza la foto en formularios, preview y árboles.

Restricciones:

- Aceptar `image/jpeg` y `image/png`.
- Limitar peso máximo.
- Recortar en cliente con relación tipo perfil/carnet.
- Exportar una versión reducida antes de subir cuando aplique.
- Mostrar avatar con iniciales cuando no haya foto.

### Estadísticas De Descendencia

El backend es la fuente oficial para estadísticas de descendencia. Los conteos se calculan en vivo desde `relationships`, no desde `children_ids`, por medio de `app/services/descendant_stats.py`.

- `descendants_total` cuenta todos los descendientes alcanzables sin límite de generaciones.
- `descendants_by_generation` agrupa por distancia generacional: hijos, nietos, bisnietos, tataranietos, choznos y generaciones posteriores.
- Si una persona es alcanzable por más de una ruta, se cuenta una sola vez en la generación más cercana.
- Para dos fundadores, la estadística del árbol representa la unión de descendientes alcanzables desde cualquiera de los fundadores.
- Las personas fuera del núcleo fundador devuelven `descendants_total = null` y no muestran sección de descendencia en UI.
- No hay cache persistido en base de datos; el servicio queda encapsulado para permitir cache futuro si el tamaño o tráfico del árbol lo requiere.

Helpers conceptuales:

- `get_descendant_ids_for_person(person_id)`
- `get_descendant_ids_for_founders(founder_ids)`

Ambos deben usar un `visited set`.

## Pruebas Relevantes

Backend:

- Validación de fundadores y progenitores.
- Rechazo de ciclos.
- Creación de hijo con progenitor único y con segundo progenitor vía API.
- Publicación colaborativa transaccional.
- Bloqueo de publicación cuando faltan datos obligatorios.
- Publicación permitida cuando `photo_unavailable` está marcado.
- Cálculo de descendientes sin duplicados.

Frontend:

- Visualización V2 de uno o dos fundadores.
- Agregar hijos desde tarjetas admin.
- Ocultar progenitores externos posteriores a fundadores.
- Flujo colaborativo mobile-first.
- Preview colaborativo navegable.
- Rama publicada read-only.
- Layout dinámico del árbol con acciones admin y tarjetas de distinta altura.

## Riesgos Técnicos Actuales

- Dependencia de Neon PostgreSQL puede introducir fallos de conectividad o sesiones SSL inestables en entornos locales.
- El backend soporta progenitores secundarios, pero la UI principal los oculta por decisión de producto. Si se reactivan visualmente en el futuro, habrá que rediseñar la experiencia del canvas y los paneles.
- No se debe convertir `parent_id` en compatibilidad permanente; el modelo principal debe seguir siendo `progenitor_ids` y `relationships`.
- El crecimiento del árbol puede afectar legibilidad del PDF o del grafo completo.
- Intentar que el colaborador vincule personas existentes fuera de su rama aumenta mucho el riesgo de cruzar ramas o generar relaciones difíciles de validar.
