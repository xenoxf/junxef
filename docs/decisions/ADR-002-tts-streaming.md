# ADR-002: TTS streaming "lo mejor" con degradación local

- **Estado:** aceptada
- **Contexto:** se pidió buen streaming, calidad y velocidad, sin Fish Audio. Web Speech es instantáneo pero no es streaming real (sin bytes, sin seek, boundary poco fiables). Kokoro-JS hace streaming local con timestamps pero sufre arranque frío.
- **Decisión:** ElevenLabs **Eleven v4 Turbo** como principal (Elo 1340, mejor all-round medido), **Cartesia Sonic 3.6** como failover (word timestamps, español mexicano), **Kokoro-JS timestamped** como modo local/offline y **Web Speech** como puente de arranque. Todo detrás de `TtsPort` con circuit breaker.
- **Consecuencias:** coste ~$40/M caracteres (≈$0.04 por lección de 1.000 caracteres). El reloj maestro es `AudioContext.currentTime`; los word timings anclan subtítulos y GSAP. La normalización de texto permanece activa para no malpronunciar números/fechas.
