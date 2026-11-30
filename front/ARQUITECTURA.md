# Arquitectura del frontend

El frontend está organizado por capas. `src/App.tsx` es solo el compositor: invoca
hooks y componentes, pero no contiene la lógica de la aplicación.

```
src/
├── global.css              Variables CSS (design tokens), reset, utilidades y animaciones
├── main.tsx                Punto de entrada (se queda en la raíz de src)
├── App.tsx                 Composición de la UI (delgado)
├── types/                  Tipos de datos por dominio (auth, conversation, client, events…)
├── services/               Lógica sin React, por dominio
│   ├── client.ts           Cliente HTTP base (fetch, CSRF, ApiError)
│   ├── authService.ts      Autenticación
│   ├── conversationService.ts, worldService.ts, componentService.ts
│   ├── streamService.ts    SSE de la lección
│   ├── narrationSocketService.ts, userDeltaService.ts
│   ├── handleErrorService.ts, logService.ts, constants.ts, transcriptService.ts
│   ├── narration/          Audio, Piper y selección del segmento activo
│   └── scene/              Escenarios SVG/Pixi y reloj de reproducción
├── hooks/                  Lógica de la App por responsabilidad
│   ├── useAppBoot.ts       Sesión + historial inicial
│   ├── useStage.ts         Escenario, transporte y reloj
│   ├── useLessonRun.ts     Envío, SSE, narración y deltas del usuario
│   ├── useLessonActions.ts Acciones de lecciones y sesión
│   └── useAuthForm.ts      Formulario de autenticación
├── components/             Un componente por archivo
│   ├── auth/, sidebar/, workspace/, ui/, component-palette/
├── styles/                 Un `Component.module.css` por componente
├── store/                  Estado global (zustand)
└── lib/                    Utilidades transversales (notificaciones, formato, cn)
```

## Convenciones

- **Un componente = un archivo TSX en `components/` + un `*.module.css` con el
  mismo nombre en `styles/`.** Los estilos son locales; las variables y estilos
  verdaderamente globales van en `src/global.css`.
- Los selectores que cruzan componentes (por ejemplo `.app-shell.sidebar-closed
  .sidebar`) se escriben con `:global(...)` en el módulo que los necesita.
- Los tests E2E usan `data-testid` en lugar de clases CSS, porque CSS Modules
  genera nombres de clase con hash.
- La lógica de red, audio y escena vive en `services/`; los tipos compartidos
  en `types/`. Los componentes no hacen `fetch` directamente.
- `App.tsx` solo conecta hooks con componentes. Si aparece lógica nueva, va en
  un hook (si depende de React) o en un servicio (si no depende de React).
