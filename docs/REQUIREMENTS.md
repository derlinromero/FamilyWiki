# REQUIREMENTS — FamilyWiki

## Requerimientos Funcionales

- RF-01: El sistema debe permitir registro e inicio de sesion de usuarios.
- RF-02: El sistema debe permitir crear multiples arboles por usuario autenticado.
- RF-03: El sistema debe permitir listar y abrir arboles del usuario autenticado.
- RF-04: El sistema debe permitir crear, editar y eliminar personas dentro de un arbol.
- RF-05: El sistema debe permitir relacionar personas en estructura padre-hijo.
- RF-06: El sistema debe visualizar el arbol en una interfaz interactiva basada en nodos.
- RF-07: El sistema debe permitir compartir un arbol por medio de un token publico de solo lectura.
- RF-08: El sistema debe permitir definir una persona raiz del arbol.
- RF-09: El sistema debe identificar ramas principales como hijos directos de la raiz definida.
- RF-10: El administrador debe poder generar o regenerar un link privado por rama principal.
- RF-11: El sistema debe exponer una pagina publica `/branch/:token` para colaboracion sin login.
- RF-12: El colaborador debe poder guardar manualmente un borrador de descendientes sin modificar el arbol final.
- RF-13: El colaborador debe poder editar nombres, agregar hijos y eliminar subarboles desde una vista previa.
- RF-14: El sistema debe validar duplicados bajo el mismo padre dentro del borrador.
- RF-15: El sistema debe publicar una rama valida al arbol final en una operacion transaccional.
- RF-16: El sistema debe impedir edicion publica de ramas en estado `published` o `locked`.
- RF-17: El administrador debe poder bloquear y desbloquear ramas publicadas.
- RF-18: El sistema debe permitir exportar el arbol final completo como TXT jerarquico.
- RF-19: El sistema debe permitir exportar un PDF visual del arbol desde la vista admin.
- RF-20: El sistema debe autosalvar el borrador de una rama en estado `draft` despues de un breve periodo de inactividad, sin eliminar la opcion de guardado manual.

## Requerimientos No Funcionales

- RNF-01: El frontend debe funcionar en desktop y mobile.
- RNF-02: El backend debe exponer una API REST validada con Pydantic/FastAPI.
- RNF-03: Las rutas administrativas deben requerir autenticacion valida.
- RNF-04: Las rutas publicas por token no deben requerir autenticacion.
- RNF-05: El sistema debe poder ejecutarse localmente con Docker Compose.
- RNF-06: El backend debe aplicar migraciones automaticamente al iniciar contenedor.
- RNF-07: El frontend debe compilar correctamente para produccion con `npm run build`.
- RNF-08: Los flujos criticos deben contar con cobertura automatizada y QA manual complementario.
- RNF-09: El borrador colaborativo no debe tocar `persons` ni `relationships` hasta publicar.
- RNF-10: La UI de colaboracion debe ser utilizable sin requerir manipulacion directa del grafo.
- RNF-11: La vista publica de colaboracion debe advertir antes de abandonar la pagina si hay cambios locales sin persistir.

## Restricciones De Dominio

- RD-01: Cada persona tiene como maximo un padre o madre logico en la UI.
- RD-02: No se modelan parejas ni matrimonios.
- RD-03: `name` es el unico dato obligatorio en el flujo colaborativo.
- RD-04: El colaborador solo puede trabajar sobre descendientes nuevos de su rama.
- RD-05: La comparacion de duplicados se limita a siblings bajo el mismo padre dentro del borrador.
