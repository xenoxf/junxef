# ADR-009: OpenRouter como única API externa, solo modelos gratuitos

- **Estado:** aceptada
- **Contexto:** el usuario configuró una key de OpenRouter con acceso exclusivo a modelos `...:free` y pidió que sea el único servicio externo. Los defaults anteriores usaban modelos de pago y proveedores de voz externos.
- **Decisión:**
  - Modelos por defecto: `nvidia/nemotron-3-ultra-550b-a55b:free` (planeo), `nvidia/nemotron-3.5-lightning:free` (construcción), `nvidia/nemotron-3.5-super-vl:free` (revisión con visión). Cadena de respaldo configurable `FALLBACK_MODELS`.
  - `OpenRouterAdapter` reintenta con el siguiente modelo gratuito ante 429/5xx y sanitiza nombres de herramientas (`plan.write` → `plan_write`) porque varios providers rechazan puntos. Acepta también la forma con guion bajo por defensividad.
  - Se eliminaron los adaptadores TTS externos: `TtsPort` solo implementa síntesis local en navegador (Web Speech / Kokoro).
  - Se limita a 2 capturas de pantalla por turno para evitar bucles del modelo en modo revisión.
- **Consecuencias:** la cuota diaria de modelos gratuitos puede agotarse; el error se reporta de forma explícita. Para regresión se usa `scripts/fake-openrouter.mjs`, un servidor compatible que no consume cuota.
