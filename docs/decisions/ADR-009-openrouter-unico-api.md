# ADR-009: OpenRouter como única API externa, solo modelos gratuitos

- **Estado:** aceptada
- **Contexto:** el usuario configuró una key de OpenRouter con acceso exclusivo a modelos `...:free` y pidió que sea el único servicio externo. Los defaults anteriores usaban modelos de pago y proveedores de voz externos.
- **Decisión:**
  - Modelo por defecto: **Free Models Router** (`openrouter/free`), con 3 modelos gratuitos de respaldo (`nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3.5-lightning:free`, `recursive/flint-v1.0:free`).
  - `OpenRouterAdapter` aplica **3 reintentos por modelo con backoff exponencial + jitter** ante 408/429/5xx y rota entre 3 modelos (máximo 9 llamadas). Sanitiza nombres de herramientas (`plan.write` → `plan_write`) porque varios providers rechazan puntos. Acepta también la forma con guion bajo por defensividad.
  - Se eliminaron los adaptadores TTS externos: `TtsPort` solo implementa síntesis local en navegador (Web Speech / Kokoro).
  - Se limita a 2 capturas de pantalla por turno para evitar bucles del modelo en modo revisión.
- **Consecuencias:** la cuota diaria de modelos gratuitos puede agotarse; el error se reporta de forma explícita. Para regresión se usa `scripts/fake-openrouter.mjs`, un servidor compatible que no consume cuota.
