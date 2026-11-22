# ADR-001: Stage propio copiando patrones de tldraw

- **Estado:** aceptada
- **Contexto:** el "espacio de vida" del agente necesita un canvas manipulable, con componentes reutilizables y feedback visual. tldraw Agent Starter Kit resuelve esto pero su agente corre en cliente, su estado es propio y no ofrece timeline animable ni sincronía de voz.
- **Decisión:** construir un Stage propio (SVG + GSAP, adapter PixiJS) y adoptar los patrones de tldraw: contexto blurry/focused/peripheral, `AgentHelpers` de sanitización, modos que acotan parts/actions y actions tipadas con Zod.
- **Consecuencias:** más código propio, pero control total del World Runtime, del timeline y del transporte. Sin dependencia de licencia de tldraw.
