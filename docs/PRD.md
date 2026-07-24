# PRD — FamilyWiki

## Resumen Ejecutivo

FamilyWiki es una aplicación web para crear, editar, visualizar y compartir árboles genealógicos. Su objetivo es permitir que una familia construya y mantenga su historia común en una interfaz accesible, con visualización interactiva y un flujo de colaboración por rama para delegar partes del árbol a otros familiares.

## Problema

- Muchas familias conservan su historia en notas dispersas, mensajes o archivos aislados.
- Construir un árbol familiar completo suele depender de una sola persona, lo que vuelve lenta la recolección de información.
- Compartir el avance con otros familiares no siempre implica permitirles colaborar de manera ordenada y segura.

## Objetivos

- Permitir que un usuario autenticado cree y administre múltiples árboles genealógicos.
- Facilitar la gestión de personas y relaciones familiares desde una UI visual.
- Permitir compartir árboles de forma pública en modo lectura.
- Permitir colaboración controlada por rama sin exigir cuenta al colaborador.
- Mantener una experiencia suficientemente simple para usuarios no técnicos.

## Alcance Actual

### Incluido

- Registro e inicio de sesión de usuarios.
- Creación y gestión de árboles genealógicos.
- Creación, edición y eliminación de personas.
- Visualización del árbol con React Flow.
- Compartir árboles por token público.
- Definición de uno o dos fundadores como núcleo inicial del árbol.
- Visualización de descendencia desde el núcleo fundador.
- Soporte backend para hasta dos progenitores por persona.
- Agregar hijos desde una persona existente en la vista admin.
- Panel de ramas principales por hijo directo del núcleo fundador.
- Generación de links privados por rama.
- Borradores colaborativos por token.
- Vista previa editable de la rama colaborativa.
- Autosave y guardado manual de borradores.
- Publicación transaccional de ramas al árbol final.
- Exportación del árbol en TXT y PDF visual.

### Fuera De Alcance Actual

- Matrimonios como entidad formal.
- Gestión visual de parejas posteriores a los fundadores.
- Edición frontend de múltiples progenitores fuera del flujo administrativo básico.
- Cuentas para colaboradores anónimos.
- Resolución global de duplicados entre ramas.
- Reapertura colaborativa de ramas ya publicadas.
- Auditoría detallada de cambios por usuario.
- Importación desde CSV o Excel.

## Usuarios

- Administrador del árbol: crea árboles, define fundadores, gestiona personas, genera links de rama y corrige el resultado final.
- Colaborador de rama: accede por token, agrega descendientes, revisa preview y publica su rama.
- Visitante compartido: visualiza un árbol compartido en modo lectura.

## Propuesta De Valor

- Centraliza la información genealógica en una sola aplicación.
- Reduce la carga del administrador principal delegando ramas específicas.
- Permite colaborar sin introducir fricción de registro para familiares invitados.
- Mantiene una vista visual y una experiencia guiada para que el proceso sea entendible.

## Criterios De Éxito

- Un administrador puede crear un árbol y definir uno o dos fundadores.
- Puede agregar descendientes desde personas existentes en el árbol.
- Puede generar un link de colaboración para un hijo directo del núcleo fundador.
- Un colaborador puede completar una rama sin iniciar sesión.
- La rama puede publicarse y reflejarse en el árbol final.
- El administrador puede revisar, bloquear y exportar el resultado.
- El árbol muestra la descendencia total del fundador o núcleo fundador, desglosada por generación.
- El detalle de una persona dentro del núcleo fundador muestra sus hijos, nietos, bisnietos y generaciones posteriores.
