# ADR-008: Entrada app-first en modo invitado

- **Estado:** aceptada
- **Contexto:** el usuario pidió una experiencia como ChatGPT: sin landing de presentación, entrar directamente al producto y dejar el inicio de sesión como algo opcional. No es un sistema anónimo permanente: el trabajo debe poder reclamarse al crear cuenta.
- **Decisión:** eliminar la landing y las rutas `/login`, `/register`, `/app`. La app se monta en `/`, crea una sesión de invitado efímera (cookie `httpOnly`, 7 días) y permite usar todas las herramientas. El acceso se abre en un modal dentro del mismo espacio. `claimGuest` transfiere conversaciones y propiedad de worlds al usuario al registrarse o entrar.
- **Consecuencias:** el guardián de rutas acepta usuario o invitado; las comprobaciones de propiedad usan `authOwnerId`. La UI quedó con una sola columna de trabajo, barra lateral de lecciones y un único elemento destacado (el botón de nueva lección).

## Principios visuales aplicados

- Paleta: tinta `#0A0F13`, superficie `#101820`, línea `#22313B`, texto `#EDE8DD`, acento `#E4A93B`, movimiento `#4FC3B0`.
- Una sola familia tipográfica con peso 650 en titulares y `text-wrap: balance`.
- Sin tarjetas idénticas, sin sombras suaves, sin eyebrows en mayúsculas, sin flechas añadidas a botones y sin animaciones de entrada escalonadas.
- Movimiento solo en `transform`/`opacity`, con `prefers-reduced-motion`.
- Accesibilidad: skip link, `:focus-visible`, etiquetas, `autocomplete`, modal con `aria-modal`, capturas de foco y `aria-live`.
