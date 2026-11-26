import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import Editor from "./editor/Editor";
import "./theme/palette.css";
import "./styles.css";

// Two pages (spec §8). nginx, the Vite dev server and Azure Static Web Apps
// (public/staticwebapp.config.json) all serve index.html for /editor.
const isEditor = window.location.pathname.replace(/\/+$/, "") === "/editor";

createRoot(document.getElementById("root")!).render(
  <StrictMode>{isEditor ? <Editor /> : <App />}</StrictMode>,
);
