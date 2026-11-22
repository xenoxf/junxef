import { Link } from "react-router-dom";

const FEATURES = [
  {
    title: "Aprende viendo, no leyendo",
    body: "El agente dibuja, anima y explica con voz lo que quieras aprender, en tiempo real.",
    icon: "▶",
  },
  {
    title: "Cualquier tema",
    body: "Desde un regate de Messi hasta el entrelazamiento cuántico. No hay plantillas por dominio.",
    icon: "∞",
  },
  {
    title: "Tú controlas la escena",
    body: "Pide cámara lenta, un zoom, otra versión o que resalte un detalle. El agente lo manipula.",
    icon: "✦",
  },
  {
    title: "Componentes reutilizables",
    body: "Globos, flechas, etiquetas y diagramas que el agente compone como en un lienzo.",
    icon: "▦",
  },
];

export function LandingPage() {
  return (
    <div className="landing">
      <header className="landing-nav">
        <span className="brand">junxef</span>
        <nav>
          <a href="#como-funciona">Cómo funciona</a>
          <Link to="/login">Iniciar sesión</Link>
          <Link className="cta-small" to="/register">Crear cuenta</Link>
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">Profesor visual con IA</span>
            <h1>Aprende cualquier cosa <em>viéndola</em></h1>
            <p>
              Dime qué quieres aprender. Un agente crea una animación explicativa, la manipula en vivo
              y te la narra con voz. No es un chat de texto: es una lección que cobra vida.
            </p>
            <div className="hero-actions">
              <Link className="cta" to="/register">Empezar a aprender</Link>
              <Link className="cta-ghost" to="/login">Ya tengo cuenta</Link>
            </div>
            <span className="hero-note">Sin tarjeta · Cuenta segura con contraseña</span>
          </div>
          <div className="hero-visual" aria-hidden="true">
            <div className="demo-card">
              <div className="demo-top">«Quiero aprender a regatear como Messi»</div>
              <div className="demo-stage">
                <div className="demo-ball" />
                <div className="demo-arrow">→</div>
                <div className="demo-player" />
              </div>
              <div className="demo-caption">«Fíjate en el toque: roza el balón con el empeine…»</div>
            </div>
          </div>
        </section>

        <section className="features" id="como-funciona">
          <h2>Una lección en tres pasos</h2>
          <div className="feature-grid">
            {FEATURES.map((feature) => (
              <article key={feature.title}>
                <div className="feature-icon">{feature.icon}</div>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="final-cta">
          <h2>Empieza tu primera lección</h2>
          <Link className="cta" to="/register">Crear cuenta gratis</Link>
        </section>
      </main>

      <footer className="landing-footer">junxef · aprende viendo</footer>
    </div>
  );
}
