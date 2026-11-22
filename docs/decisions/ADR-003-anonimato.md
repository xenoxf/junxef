# ADR-003: (SUPERSEDADA) Sesiones anónimas

- **Estado:** supersedida por [ADR-007](ADR-007-autenticacion.md)
- **Contexto:** se interpretó erróneamente una instrucción como «modo anónimo» y se implementaron sesiones sin cuentas.
- **Decisión:** se descarta ese enfoque. El usuario aclaró que nunca pidió modo anónimo. El producto usa cuentas reales, autentificación y sesiones de usuario.
- **Consecuencias:** el módulo de sesiones anónimas fue eliminado y sustituido por el módulo `auth`.
