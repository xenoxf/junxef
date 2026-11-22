# ADR-004: World Runtime event-sourced con revisiones

- **Estado:** aceptada
- **Contexto:** el agente necesita observar y mutar un mundo persistente, corregir errores y permitir "¿qué pasaría si…?" y "más lento".
- **Decisión:** cada lote de herramientas se commitea como un `WorldDelta` atómico con `revision`. Los eventos se guardan en Redis Streams (o memoria en desarrollo). `rewind` replaya eventos y `branch` clona el mundo.
- **Consecuencias:** conflicto de revisión se rechaza con 409; la sanitización de IDs y coordenadas ocurre antes de aplicar cualquier delta.
