# Reglas del proyecto

## Sin comentarios en el código

No escribas comentarios en ningún archivo de código fuente (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`), incluyendo `//`, `/* */` y JSDoc (`/** */`). El código debe explicarse por sí solo mediante nombres claros, tipos y estructura.

- No añadas comentarios al crear, editar o refactorizar archivos.
- No reinsertes comentarios que hayan sido eliminados.
- No uses comentarios para desactivar herramientas (`eslint-disable`, `@ts-ignore`, `@ts-expect-error`); corrige el código o ajusta la configuración.
- Única excepción: la línea shebang (`#!`) necesaria en scripts ejecutables.

**Rule (English):** Do not write comments in source code. No `//`, block comments, or JSDoc. Never reintroduce removed comments. The only exception is an executable shebang (`#!`).
