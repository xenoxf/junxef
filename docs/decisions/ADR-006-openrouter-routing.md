# ADR-006: OpenRouter con routing por modo

- **Estado:** aceptada
- **Contexto:** se necesita un único proveedor de LLM con tool calling, visión para screenshots y coste controlado, sin acoplar el código a un modelo.
- **Decisión:** `LlmPort` con adaptador OpenRouter. Modos `planning`/`reviewing` usan `anthropic/claude-sonnet-5.5`; `building`/`narrating` usan `z-ai/glm-5.3-flash`. Se preserva el mensaje completo del assistant (incluyendo reasoning) en el historial de tool calls, tal como exige OpenRouter.
- **Consecuencias:** cambiar de modelo es una variable de entorno; sin key se usa un adaptador mock determinista para desarrollo y CI.
