import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { APP_NAME } from "@junxef/shared";
import { App } from "./App";

const container = document.getElementById("root");
if (!container) throw new Error("Root element not found");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

void APP_NAME;
