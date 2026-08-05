# PRD — FamilyWiki

## Resumen Ejecutivo

FamilyWiki es una aplicación web para crear, editar, visualizar y compartir árboles genealógicos. Su objetivo es permitir que una familia construya y mantenga su historia común en una interfaz accesible, con visualización interactiva y un flujo de colaboración por rama para delegar partes del árbol a otros familiares.

La versión actual se centra en un modelo genealógico de descendencia desde un núcleo fundador. Un árbol puede iniciar con uno o dos fundadores y cada descendiente puede tener uno o dos progenitores. La UI mantiene simple ese modelo: la pareja visible del producto actual es la pareja fundadora cuando existen dos fundadores; otros progenitores externos posteriores quedan soportados por backend/API, pero fuera del canvas principal.

## Problema

- Muchas familias conservan su historia en notas dispersas, mensajes o archivos aislados.
- Construir un árbol familiar completo suele depender de una sola persona, lo que vuelve lenta la recolección de información.
- Compartir el avance con otros familiares no siempre implica permitirles colaborar de manera ordenada y segura.
- Los modelos de un solo padre no representan correctamente familias que parten de una pareja fundadora o personas con dos progenitores.

## Objetivos

- Permitir que un usuario autenticado cree y administre múltiples árboles genealógicos.
- Facilitar la gestión de personas y relaciones familiares desde una UI visual.
- Soportar árboles con uno o dos fundadores y personas con hasta dos progenitores.
- Priorizar la visualización de descendencia desde el núcleo fundador.
- Permitir compartir árboles de forma pública en modo lectura.
- Permitir colaboración controlada por rama sin exigir cuenta al colaborador.
- Mantener una experiencia suficientemente simple para usuarios no técnicos, especialmente en el flujo colaborativo móvil.

## Alcance Actual

### Incluido

- Registro e inicio de sesión de usuarios.
- Creación y gestión de árboles genealógicos.
- Creación, edición y eliminación de personas.
- Visualización del árbol con React Flow.
- Compartir árboles por token público.
- Definición de cero, uno o dos fundadores mientras el administrador prepara el árbol.
- Visualización de descendencia desde el núcleo fundador.
- Soporte backend para hasta dos progenitores por persona.
- Creación de personas auxiliares/no conectadas.
- Agregar hijos desde una persona existente en la vista admin.
- Asignación automática de ambos fundadores como progenitores para hijos directos del núcleo fundador.
- Panel de ramas principales por hijo directo del núcleo fundador.
- Generación de links privados por rama.
- Borradores colaborativos por token.
- Flujo colaborativo guiado para completar personas y subramas.
- Vista previa editable de la rama colaborativa basada en el árbol visual.
- Autosave y guardado manual de borradores.
- Publicación transaccional de ramas al árbol final.
- Fecha de nacimiento completa para personas con datos completos.
- Foto opcional por persona, con opción colaborativa de marcar que no se tiene foto.
- Conteo total de descendientes y desglose por generación.
- Exportación del árbol en TXT y PDF visual.

### Fuera De Alcance Actual

- Matrimonios como entidad formal.
- Gestión visual de parejas posteriores a los fundadores.
- Edición frontend libre de múltiples progenitores fuera del flujo administrativo básico.
- Permitir al colaborador vincular personas existentes fuera de su rama.
- Cuentas para colaboradores anónimos.
- Resolución global de duplicados entre ramas.
- Reapertura colaborativa de ramas ya publicadas.
- Auditoría detallada de cambios por usuario.
- Importación desde CSV o Excel.

## Decisiones De Producto

- Los datos usan nombres neutrales como `progenitor_1`, `progenitor_2` y `progenitor_ids`.
- La UI puede mostrar etiquetas como padre y madre cuando el género de ambos progenitores lo permita.
- `gender` se limita a `male` y `female`.
- Una pareja no es una entidad formal.
- La UI principal solo representa como pareja visible a los dos fundadores cuando ambos existen.
- Los progenitores externos posteriores a los fundadores quedan disponibles para integraciones/API, pero no se muestran en el canvas admin ni público actual.
- Las personas auxiliares/no conectadas no cuentan como descendientes del núcleo fundador hasta que desciendan de ese núcleo.
- Las ramas colaborativas siguen vinculadas a una sola persona, no a una pareja.
- El colaborador puede editar toda su rama mientras no haya sido publicada.
- Una rama publicada queda en modo solo lectura.
- La fecha de nacimiento se captura como fecha completa.
- La foto es opcional, pero el colaborador debe subir una foto o indicar explícitamente que no la tiene cuando el flujo lo requiera.

## Usuarios

- Administrador del árbol: crea árboles, define fundadores, gestiona personas, genera links de rama y corrige el resultado final.
- Colaborador de rama: accede por token, agrega descendientes, revisa preview y publica su rama.
- Visitante compartido: visualiza un árbol compartido en modo lectura.

## Experiencia Principal

### Administración

El administrador prepara el núcleo inicial con uno o dos fundadores, agrega descendientes desde las tarjetas del árbol y mantiene el canvas enfocado en la descendencia visible. Puede crear personas sueltas cuando necesita preparar datos auxiliares, pero esas personas quedan separadas del conteo principal hasta conectarse como descendientes del núcleo fundador.

### Colaboración

El colaborador recibe un link privado de rama. Desde una experiencia mobile-first puede completar la persona actual, agregar hijos, navegar subramas, revisar una vista previa visual y publicar cuando no existan pendientes de datos, validación o guardado.

### Vista Pública

La vista pública muestra el árbol compartido en modo lectura, incluyendo fotos, fechas y estadísticas de descendencia cuando aplican.

## Propuesta De Valor

- Centraliza la información genealógica en una sola aplicación.
- Reduce la carga del administrador principal delegando ramas específicas.
- Permite colaborar sin introducir fricción de registro para familiares invitados.
- Representa correctamente árboles que parten de uno o dos fundadores.
- Mantiene una vista visual y una experiencia guiada para que el proceso sea entendible.

## Riesgos De Producto

- Exponer parejas posteriores a los fundadores en la UI puede volver confuso el canvas y debe tratarse como una mejora futura, no como parte del flujo principal actual.
- La experiencia colaborativa debe priorizar celular y usuarios no técnicos; si el flujo exige manipular directamente el grafo, aumenta el riesgo de errores.
- Las fotos agregan decisiones de almacenamiento, tamaño, recorte y estados de ausencia que deben mantenerse consistentes entre admin, colaboración y público.
- El layout del árbol debe preservar legibilidad con dos progenitores, acciones admin y tarjetas de distinta altura.

## Criterios De Éxito

- Un administrador puede crear un árbol y definir uno o dos fundadores.
- Puede agregar descendientes desde personas existentes en el árbol.
- Los hijos directos del núcleo fundador pueden quedar asociados a ambos fundadores.
- Puede generar un link de colaboración para un hijo directo del núcleo fundador.
- Un colaborador puede completar una rama sin iniciar sesión.
- La rama puede publicarse y reflejarse en el árbol final.
- El administrador puede revisar, bloquear y exportar el resultado.
- El árbol muestra fechas, fotos y descendencia total del fundador o núcleo fundador.
- El detalle de una persona dentro del núcleo fundador muestra hijos, nietos, bisnietos y generaciones posteriores.
- El conteo de descendientes no duplica personas alcanzables por más de una ruta.
