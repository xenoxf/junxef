# ADR-007: Autentificación con cuentas y sesiones de usuario

- **Estado:** aceptada
- **Contexto:** el producto debe ser seguro y completo: necesita identidad de usuario, historial de lecciones por cuenta, recuperación de acceso y control de sesiones.
- **Decisión:**
  - Contraseñas hasheadas con `scrypt` + salt aleatorio (64 bytes) y comparación en tiempo constante; logins fallidos usan un hash dummy para igualar tiempos.
  - Sesiones opacas de 32 bytes en cookie `httpOnly`, `SameSite=Lax` y `Secure` en producción; TTL deslizante de 30 días, revocables individualmente.
  - CSRF con doble envío de token (`junxef_csrf` cookie + header `x-csrf-token`).
  - Rate limiting: 10 intentos / 15 min en endpoints de auth y 120 req / min en el resto.
  - Recuperación con código de 6 dígitos hasheado, TTL de 10 min y un solo uso.
  - Propiedad verificada en conversaciones, mundos, snapshots, streams SSE y suscripción WS mediante token efímero.
- **Consecuencias:** no hay modo anónimo; cada lección pertenece a un usuario y se lista en su historial.
