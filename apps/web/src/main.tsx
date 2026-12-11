import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { appConfig } from "./app.config";
import { AppProvider } from "./state";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppProvider config={appConfig}>
      <App />
    </AppProvider>
  </React.StrictMode>,
);
