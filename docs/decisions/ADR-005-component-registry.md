# ADR-005: Component Registry reutilizable

- **Estado:** aceptada
- **Contexto:** el agente debe reutilizar globos de texto, flechas, líneas y elementos frecuentes en lugar de reinventarlos por dominio.
- **Decisión:** catálogo tipado de 26 componentes con `parts`, props y ejemplos canónicos, descubierto con `component.list/describe` e instanciado con `component.create`. Tokens de diseño compartidos entre back y front. `component.bind` ata flechas/globos a entidades para que sigan la animación.
- **Consecuencias:** el conocimiento visual vive en el catálogo y en el modelo, no en condicionales de dominio. El SVG arbitrario queda detrás de un sandbox con allowlist.
