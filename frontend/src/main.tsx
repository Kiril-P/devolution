import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import Editor from "./editor/Editor";
import "./theme/palette.css";
import "./styles.css";

// Two pages (spec §8). nginx and the Vite dev server both serve index.html for /editor.
const isEditor = window.location.pathname.replace(/\/+$/, "") === "/editor";

createRoot(document.getElementById("root")!).render(
  <StrictMode>{isEditor ? <Editor /> : <App />}</StrictMode>,
);
