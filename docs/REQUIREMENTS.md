# REQUIREMENTS — FamilyWiki

## Requerimientos Funcionales

- RF-01: El sistema debe permitir registro e inicio de sesión de usuarios.
- RF-02: El sistema debe permitir crear múltiples árboles por usuario autenticado.
- RF-03: El sistema debe permitir listar y abrir árboles del usuario autenticado.
- RF-04: El sistema debe permitir crear, editar y eliminar personas dentro de un árbol.
- RF-05: El sistema debe permitir relacionar personas mediante progenitores, con máximo dos progenitores por persona.
- RF-06: El sistema debe visualizar el árbol en una interfaz interactiva basada en nodos.
- RF-07: El sistema debe permitir compartir un árbol por medio de un token público de solo lectura.
- RF-08: El sistema debe permitir definir uno o dos fundadores del árbol.
- RF-09: El sistema debe identificar ramas principales como hijos directos del núcleo fundador.
- RF-10: El administrador debe poder generar o regenerar un link privado por rama principal.
- RF-11: El sistema debe exponer una página pública `/branch/:token` para colaboración sin login.
- RF-12: El colaborador debe poder guardar manualmente un borrador de descendientes sin modificar el árbol final.
- RF-13: El colaborador debe poder editar nombres, agregar hijos y eliminar subárboles desde una vista previa.
- RF-14: El sistema debe validar duplicados bajo el mismo padre dentro del borrador.
- RF-15: El sistema debe publicar una rama válida al árbol final en una operación transaccional.
- RF-16: El sistema debe impedir edición pública de ramas en estado `published` o `locked`.
- RF-17: El administrador debe poder bloquear y desbloquear ramas publicadas.
- RF-18: El sistema debe permitir exportar el árbol final completo como TXT jerárquico.
- RF-19: El sistema debe permitir exportar un PDF visual del árbol desde la vista admin.
- RF-20: El sistema debe autosalvar el borrador de una rama en estado `draft` después de un breve período de inactividad, sin eliminar la opción de guardado manual.
- RF-21: El administrador debe poder agregar un hijo desde una persona existente en la vista admin.
- RF-22: La UI admin actual debe agregar hijos desde tarjeta sin exponer selección de segundo progenitor.
- RF-23: El backend debe conservar soporte para segundo progenitor existente o creado inline vía API.
- RF-24: El canvas principal no debe mostrar progenitores externos posteriores a fundadores.
- RF-25: El sistema debe calcular la descendencia total del fundador o núcleo fundador sin duplicar personas.
- RF-26: El sistema debe exponer estadísticas de descendencia por generación para cada persona dentro del núcleo fundador.
- RF-27: La vista pública de árbol debe mostrar estadísticas de descendencia en modo solo lectura.

## Requerimientos No Funcionales

- RNF-01: El frontend debe funcionar en desktop y mobile.
- RNF-02: El backend debe exponer una API REST validada con Pydantic/FastAPI.
- RNF-03: Las rutas administrativas deben requerir autenticación válida.
- RNF-04: Las rutas públicas por token no deben requerir autenticación.
- RNF-05: El sistema debe poder ejecutarse localmente con Docker Compose.
- RNF-06: El backend debe aplicar migraciones automáticamente al iniciar contenedor.
- RNF-07: El frontend debe compilar correctamente para producción con `npm run build`.
- RNF-08: Los flujos críticos deben contar con cobertura automatizada y QA manual complementario.
- RNF-09: El borrador colaborativo no debe tocar `persons` ni `relationships` hasta publicar.
- RNF-10: La UI de colaboración debe ser utilizable sin requerir manipulación directa del grafo.
- RNF-11: La vista pública de colaboración debe advertir antes de abandonar la página si hay cambios locales sin persistir.
- RNF-12: El backend debe ser la fuente oficial de conteos de descendencia y debe calcularlos desde relaciones actuales.

## Restricciones De Dominio

- RD-01: Cada persona puede tener máximo dos progenitores en backend.
- RD-02: La UI principal solo representa pareja visible para los fundadores.
- RD-03: No se modelan matrimonios como entidad formal.
- RD-04: Las parejas/progenitores externos posteriores quedan fuera de la UI admin actual y solo disponibles vía API.
- RD-05: `name` es el único dato obligatorio en el flujo colaborativo.
- RD-06: El colaborador solo puede trabajar sobre descendientes nuevos de su rama.
- RD-07: La comparación de duplicados se limita a siblings bajo el mismo padre dentro del borrador.
- RD-08: Personas auxiliares, sueltas o progenitores externos fuera del núcleo fundador no muestran estadísticas de descendencia.
- RD-09: Una persona alcanzable por varias rutas se cuenta una sola vez, en la generación más cercana.
