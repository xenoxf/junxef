import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "katex/dist/katex.min.css";
import "./index.css";
import "./styles.css";

const container = document.getElementById("root");
if (!container) throw new Error("Root element not found");

createRoot(container).render(
  <StrictMode>
    <a className="skip-link" href="#main">Saltar al contenido</a>
    <h1 className="sr-only">junxef — aprende viendo: explicaciones animadas y narradas sobre cualquier tema</h1>
    <App />
  </StrictMode>,
);
