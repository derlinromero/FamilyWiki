# PRD — FamilyWiki

## Resumen Ejecutivo

FamilyWiki es una aplicacion web para crear, editar, visualizar y compartir arboles genealogicos. Su objetivo es permitir que una familia construya y mantenga su historia comun en una interfaz accesible, con visualizacion interactiva y un flujo de colaboracion por rama para delegar partes del arbol a otros familiares.

## Problema

- Muchas familias conservan su historia en notas dispersas, mensajes o archivos aislados.
- Construir un arbol familiar completo suele depender de una sola persona, lo que vuelve lenta la recoleccion de informacion.
- Compartir el avance con otros familiares no siempre implica permitirles colaborar de manera ordenada y segura.

## Objetivos

- Permitir que un usuario autenticado cree y administre multiples arboles genealogicos.
- Facilitar la gestion de personas y relaciones familiares desde una UI visual.
- Permitir compartir arboles de forma publica en modo lectura.
- Permitir colaboracion controlada por rama sin exigir cuenta al colaborador.
- Mantener una experiencia suficientemente simple para usuarios no tecnicos.

## Alcance Actual

### Incluido

- Registro e inicio de sesion de usuarios.
- Creacion y gestion de arboles genealogicos.
- Creacion, edicion y eliminacion de personas.
- Visualizacion del arbol con React Flow.
- Compartir arboles por token publico.
- Definicion de raiz del arbol.
- Panel de ramas principales por hijo directo de la raiz.
- Generacion de links privados por rama.
- Borradores colaborativos por token.
- Vista previa editable de la rama colaborativa.
- Autosave y guardado manual de borradores.
- Publicacion transaccional de ramas al arbol final.
- Exportacion del arbol en TXT y PDF visual.

### Fuera De Alcance Actual

- Parejas, matrimonios o multiples padres.
- Cuentas para colaboradores anonimos.
- Resolucion global de duplicados entre ramas.
- Reapertura colaborativa de ramas ya publicadas.
- Auditoria detallada de cambios por usuario.
- Importacion desde CSV o Excel.

## Usuarios

- Administrador del arbol: crea arboles, define raiz, gestiona personas, genera links de rama y corrige el resultado final.
- Colaborador de rama: accede por token, agrega descendientes, revisa preview y publica su rama.
- Visitante compartido: visualiza un arbol compartido en modo lectura.

## Propuesta De Valor

- Centraliza la informacion genealogica en una sola aplicacion.
- Reduce la carga del administrador principal delegando ramas especificas.
- Permite colaborar sin introducir friccion de registro para familiares invitados.
- Mantiene una vista visual y una experiencia guiada para que el proceso sea entendible.

## Criterios De Exito

- Un administrador puede crear un arbol y definir su raiz.
- Puede generar un link de colaboracion para un hijo directo de la raiz.
- Un colaborador puede completar una rama sin iniciar sesion.
- La rama puede publicarse y reflejarse en el arbol final.
- El administrador puede revisar, bloquear y exportar el resultado.
