# Visión y utopía de junxef

> Este documento describe **hacia dónde va** el proyecto, no solo lo que ya existe.
> Es la respuesta a la pregunta «¿para qué estamos construyendo esto?».

## El problema

Aprender algo visual —un gesto deportivo, un circuito, el entrelazamiento cuántico, una ecuación— suele obligar a elegir entre dos opciones insatisfactorias:

- **Un video pregrabado**: se ve bien, pero no responde. No puedes decir «más despacio», «muestra esto desde otro ángulo», «vuelve al paso anterior» o «¿qué pasaría si cambiamos esta variable?». El ritmo y el recorrido los decidió alguien antes de que tú llegaras.
- **Un profesor o un tutor humano**: responde, pero no escala, no está siempre disponible y rara vez tiene una pizarra animada a mano.

Los asistentes de IA resolvieron la parte conversacional, pero responden con **texto**. La pizarra sigue vacía. Y las herramientas de dibujo/resumen son editores: exigen que el usuario haga el trabajo visual.

Hay una tercera vía casi inexplorada: que el **agente sea el autor de la escena**, no el usuario y no un guion preescrito.

## La utopía

**junxef quiere ser un profesor visual que piensa en voz alta dibujando.**

La experiencia ideal es esta: escribes o dices «enséñame a regatear como Messi» y, sin elegir plantilla ni dominio, aparece una escena que se construye ante tus ojos mientras una voz lo explica. Si no lo entendiste, dices «otra vez pero en cámara lenta»; si quieres explorar, «muestra qué pasaría si el defensa se adelanta»; si te perdiste, «vuelve al paso 2». El mundo recuerda lo que ha pasado, permite rebobinar y permite ramas alternativas. El profesor no reproduce una lección: **la compone para ti, en el momento**.

En esa utopía:

1. **El conocimiento vive en el modelo y en un catálogo de componentes**, no en condicionales por dominio. No hay un módulo para fútbol, otro para física y otro para matemáticas: hay un mundo, herramientas generales y piezas visuales reutilizables.
2. **La comprensión es manipulable**. Rebobinar, cambiar la velocidad, ramificar y anotar son operaciones de primera clase, igual de naturales que hablar.
3. **La voz y el movimiento están sincronizados por un único reloj**. La narración no es una pista que acompaña al video: ambos son salidas del mismo plan.
4. **La escena es propiedad del alumno**. Puede usarla como invitado desde el primer segundo, reclamarla al crear cuenta y volver a ella después.
5. **Aprender no le cuesta dinero al usuario ni filtra su privacidad**. Un único proveedor de IA con modelos gratuitos, voz sintetizada en el navegador, sin analítica y sin guardar prompts.

Es, en el fondo, una pizarra infinita que entiende lenguaje natural, con memoria y con voz. Un documental que se deja interrumpir.

## Principios que la hacen posible

Estos principios ya están presentes en el código; son la brújula para las decisiones futuras.

| Principio | Cómo se encarna hoy |
|---|---|
| El agente es el autor | Un loop con modos (`planning → storyboard → building → narrating → reviewing`) decide qué dibujar y qué decir usando herramientas tipadas. |
| Un mundo, muchas lecciones | `World Runtime` event-sourced con revisiones atómicas; no hay estado por dominio. |
| Un solo contrato | `shared/` define con Zod entidades, deltas, herramientas y eventos; backend y frontend validan lo mismo. |
| Render propio | Stage SVG/GSAP con adaptador PixiJS; sin licencias ni estado ajeno de un editor de terceros. |
| Componentes, no plantillas | 27 componentes semánticos y primitivos que el agente descubre, describe, instancia y vincula a entidades animadas. |
| Voz local, una sola API de IA | OpenRouter con modelos `free` para el razonamiento (SearXNG self-hosted; Jina/Exa opt-in); Piper en servidor/navegador con Web Speech como último fallback. |
| Entrada sin fricción | La app abre directamente en el espacio de trabajo como invitado; la cuenta es opcional y transfiere el trabajo (`claimGuest`). |
| Degradación elegante | Sin API key corre un agente local determinista; sin voz en la nube funciona la síntesis del navegador. |
| Privacidad por diseño | Sin analítica, sin logs de contenido, secretos solo en el servidor, sesiones opacas y CSRF. |
| Coste controlado | Modelos gratuitos con rotación ante 429, compactación del historial y tope de capturas de pantalla por lección. |

## Lo que explícitamente **no** es

- No es un generador de videos: no hay archivos de video, hay entidades y eventos que se animan en vivo.
- No es un editor de diagramas: el usuario no maneja la herramienta de dibujo; la maneja el agente.
- No es un chat con un canvas decorativo: cada respuesta del agente muta un mundo con revisiones y se refleja en el reloj de reproducción.
- No depende de un catálogo de cursos: cualquier tema es bienvenido porque no existe una ruta de dominio previa.
- No es anónimo permanente: el invitado es una forma de entrar, no una renuncia a la propiedad de tu trabajo.

## Estrella del norte (objetivos, no promesas)

La spec original fijó objetivos de experiencia que todavía guían el trabajo:

| Métrica | Objetivo |
|---|---|
| Primer cambio visible en la escena tras enviar el objetivo | P95 < 1,5 s |
| Primer chunk de audio | P95 < 800 ms con TTS en la nube |
| Paso del agente → delta aplicado | P95 < 150 ms |
| Escena | 60 fps con < 1 % de frames perdidos |
| Eventos SSE | < 400 ms de desfase |
| Coste de narración | ~$0,04 por lección de 1.000 caracteres (referencia histórica; hoy se apunta a coste marginal nulo con voz local y modelos gratuitos) |

## Horizonte: hacia dónde nos gustaría llegar

Ideas que dibujan la utopía completa y que **no están implementadas** hoy:

- **Interacción por voz**: hablar con el profesor, no solo escribirle.
- **Recuerdo del alumno**: una memoria persistente de lo que cada persona ya entendió, con lecciones que se adaptan a ese historial.
- **Escenas compartidas y colaborativas**: varias personas explorando la misma rama del mundo.
- **Narración local de alta calidad**: ampliar Piper/Kokoro en el navegador para que el fallback Web Speech deje de ser necesario (Piper ya funciona hoy).
- **Persistencia durable**: PostgreSQL como almacenamiento estándar, no solo Redis/memoria.
- **Exportación**: guardar una lección como imagen, GIF o página autocontenida sin perder la capacidad de rebobinarla.
- **Más transportes visuales**: WebGPU / 3D para escenas donde la perspectiva importa.
- **Evaluación de comprensión**: el agente pregunta, escucha la respuesta y ajusta la explicación.

> La utopía no es «tener muchas funciones». Es que la distancia entre **preguntar** y **verlo entender** tienda a cero.
