import "@/styles/index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/app/App";

const ROOT_ID = "root";

const container = document.getElementById(ROOT_ID);
if (!container) throw new Error(`Root element #${ROOT_ID} was not found.`);

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
