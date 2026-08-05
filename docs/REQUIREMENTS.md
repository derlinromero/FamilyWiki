# REQUIREMENTS — FamilyWiki

## Requerimientos Funcionales

### Autenticación Y Árboles

- RF-01: El sistema debe permitir registro e inicio de sesión de usuarios.
- RF-02: El sistema debe permitir crear múltiples árboles por usuario autenticado.
- RF-03: El sistema debe permitir listar y abrir árboles del usuario autenticado.
- RF-04: El sistema debe permitir crear un árbol temporalmente sin fundadores mientras el administrador prepara datos iniciales.
- RF-05: El sistema debe permitir definir uno o dos fundadores del árbol.
- RF-06: El sistema debe impedir que dos fundadores sean la misma persona.
- RF-07: El sistema debe impedir que una persona fundadora tenga progenitores.

### Personas Y Relaciones

- RF-08: El sistema debe permitir crear, editar y eliminar personas dentro de un árbol.
- RF-09: El sistema debe permitir crear personas auxiliares/no conectadas con cero progenitores.
- RF-10: El sistema debe permitir relacionar personas mediante progenitores, con máximo dos progenitores por persona.
- RF-11: El sistema debe permitir que un descendiente tenga uno o dos progenitores.
- RF-12: El sistema debe validar que dos progenitores de una misma persona tengan géneros distintos.
- RF-13: El sistema debe impedir ciclos genealógicos.
- RF-14: El sistema debe impedir relaciones entre personas de árboles distintos.
- RF-15: El administrador debe poder agregar un hijo desde una persona existente en la vista admin.
- RF-16: La UI admin actual debe agregar hijos desde tarjeta sin exponer selección manual de segundo progenitor.
- RF-17: Al agregar un hijo directo desde cualquiera de dos fundadores, la UI admin debe enviar ambos fundadores como progenitores.
- RF-18: Al agregar un hijo desde una persona no fundadora, la UI admin debe enviar esa persona como único progenitor.
- RF-19: El backend debe conservar soporte para segundo progenitor existente o creado inline vía API.
- RF-20: La edición normal de datos básicos desde admin no debe borrar relaciones avanzadas creadas vía API.

### Visualización Y Compartición

- RF-21: El sistema debe visualizar el árbol en una interfaz interactiva basada en nodos.
- RF-22: El canvas principal debe priorizar descendencia desde el núcleo fundador.
- RF-23: El canvas principal no debe mostrar progenitores externos posteriores a fundadores.
- RF-24: Las personas realmente sueltas deben mostrarse como `Sin conectar`.
- RF-25: El sistema debe permitir compartir un árbol por medio de un token público de solo lectura.
- RF-26: La vista pública de árbol debe mostrar el árbol en modo lectura con información disponible de persona.

### Ramas Colaborativas

- RF-27: El sistema debe identificar ramas principales como hijos directos del núcleo fundador.
- RF-28: El administrador debe poder generar o regenerar un link privado por rama principal.
- RF-29: El sistema debe exponer una página pública `/branch/:token` para colaboración sin login.
- RF-30: El colaborador debe poder guardar manualmente un borrador de descendientes sin modificar el árbol final.
- RF-31: El sistema debe autosalvar el borrador de una rama en estado `draft` después de un breve período de inactividad, sin eliminar la opción de guardado manual.
- RF-32: El colaborador debe poder editar su rama mientras el link esté en estado `draft`.
- RF-33: El colaborador debe poder agregar descendientes y eliminar una persona del borrador junto con su subárbol.
- RF-34: El colaborador debe poder revisar una vista previa visual antes de publicar.
- RF-35: El colaborador no debe poder enlazar libremente personas existentes fuera de su rama.
- RF-36: El sistema debe validar duplicados bajo el mismo progenitor dentro del borrador.
- RF-37: El sistema debe publicar una rama válida al árbol final en una operación transaccional.
- RF-38: El sistema debe impedir edición pública de ramas en estado `published` o `locked`.
- RF-39: El administrador debe poder bloquear y desbloquear ramas publicadas.

### Fechas, Fotos Y Exportación

- RF-40: El sistema debe almacenar `birth_date` como fecha completa.
- RF-41: El sistema debe impedir fechas de nacimiento futuras, incompletas o inválidas.
- RF-42: La fecha de nacimiento debe capturarse con control de fecha y mostrarse en formulario, preview, árbol admin y árbol público cuando aplique.
- RF-43: El sistema debe permitir foto opcional por persona.
- RF-44: El sistema debe aceptar imágenes `image/jpeg` y `image/png` para fotos de persona.
- RF-45: El sistema debe mostrar fotos o avatar con iniciales en formulario, preview, árbol admin y árbol público.
- RF-46: El flujo colaborativo debe permitir marcar `No tengo foto de esta persona` cuando no se pueda aportar foto.
- RF-47: El sistema debe permitir exportar el árbol final completo como TXT jerárquico.
- RF-48: El sistema debe permitir exportar un PDF visual del árbol desde la vista admin.

### Estadísticas

- RF-49: El sistema debe calcular la descendencia total del fundador o núcleo fundador sin duplicar personas.
- RF-50: El sistema debe exponer estadísticas de descendencia por generación para cada persona dentro del núcleo fundador.
- RF-51: La vista pública de árbol debe mostrar estadísticas de descendencia en modo solo lectura.
- RF-52: El export TXT debe incluir información global de descendencia cuando esté disponible.

## Requerimientos No Funcionales

- RNF-01: El frontend debe funcionar en desktop y mobile.
- RNF-02: La colaboración debe priorizar una experiencia mobile-first.
- RNF-03: El backend debe exponer una API REST validada con Pydantic/FastAPI.
- RNF-04: Las rutas administrativas deben requerir autenticación válida.
- RNF-05: Las rutas públicas por token no deben requerir autenticación.
- RNF-06: El sistema debe poder ejecutarse localmente con Docker Compose.
- RNF-07: El backend debe aplicar migraciones automáticamente al iniciar contenedor.
- RNF-08: El frontend debe compilar correctamente para producción con `npm run build`.
- RNF-09: Los flujos críticos deben contar con cobertura automatizada y QA manual complementario.
- RNF-10: El borrador colaborativo no debe tocar `persons` ni `relationships` hasta publicar.
- RNF-11: La UI de colaboración debe ser utilizable sin requerir manipulación directa del grafo.
- RNF-12: La vista pública de colaboración debe advertir antes de abandonar la página si hay cambios locales sin persistir.
- RNF-13: El backend debe ser la fuente oficial de conteos de descendencia y debe calcularlos desde relaciones actuales.
- RNF-14: Las fotos deben almacenarse en object storage, no como binarios en la base de datos.
- RNF-15: El layout visual del árbol debe reajustarse ante cambios de datos o tamaño de pantalla.

## Restricciones De Dominio

- RD-01: Cada persona puede tener máximo dos progenitores en backend.
- RD-02: Una persona fundadora puede tener cero progenitores.
- RD-03: Una persona auxiliar/no conectada puede tener cero progenitores.
- RD-04: Toda persona descendiente del núcleo fundador debe tener uno o dos progenitores.
- RD-05: Si una persona tiene dos progenitores, ambos deben tener géneros distintos.
- RD-06: `gender` solo permite `male` y `female`.
- RD-07: La UI principal solo representa pareja visible para los fundadores.
- RD-08: No se modelan matrimonios como entidad formal.
- RD-09: Las parejas/progenitores externos posteriores quedan fuera de la UI admin actual y solo disponibles vía API.
- RD-10: Una persona externa usada vía API como segundo progenitor no cuenta como descendiente si no desciende del núcleo fundador.
- RD-11: Las ramas colaborativas se vinculan a una sola persona, no a una pareja.
- RD-12: El colaborador solo puede trabajar sobre descendientes nuevos de su rama.
- RD-13: La comparación de duplicados se limita a siblings bajo el mismo progenitor dentro del borrador.
- RD-14: Personas auxiliares, sueltas o progenitores externos fuera del núcleo fundador no muestran estadísticas de descendencia.
- RD-15: Una persona alcanzable por varias rutas se cuenta una sola vez, en la generación más cercana.
- RD-16: `children_ids` puede existir como compatibilidad o dato derivado, pero el código nuevo debe derivar hijos desde `progenitor_ids`.
- RD-17: `parent_id` no debe tratarse como modelo principal; si existe, es compatibilidad temporal.
