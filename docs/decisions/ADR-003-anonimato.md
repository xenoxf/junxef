# ADR-003: sesiones anónimas y sin PII

- **Estado:** aceptada
- **Contexto:** el producto debe funcionar "de forma anónima".
- **Decisión:** no hay cuentas. `AnonymousSession` es un ID opaco con TTL de 24 h. No se registra email, analítica ni contenido de prompts en logs. Conversaciones, mundos y eventos expiran en caché. Las llaves de proveedores viven solo en el backend.
- **Consecuencias:** no hay sincronización entre dispositivos salvo exportación explícita futura.
