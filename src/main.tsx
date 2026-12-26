import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import { DesktopFrame } from "./app/DesktopFrame";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <DesktopFrame>
      <App />
    </DesktopFrame>
  </React.StrictMode>,
);
