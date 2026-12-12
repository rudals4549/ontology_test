import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // COURSE_NOW lives in the repository-root .env. Only that one variable is handed to the browser
  // (as the build-time constant __COURSE_NOW__); nothing else from .env, e.g. DATABASE_URL, is exposed.
  const env = loadEnv(mode, "../..", "");

  return {
    plugins: [react()],
    define: {
      __COURSE_NOW__: JSON.stringify(env.COURSE_NOW ?? ""),
    },
    server: {
      port: 5173,
      // Forward API calls to the ontology server (apps/ontology, default port 3000).
      proxy: {
        "/api": "http://localhost:3000",
        "/health": "http://localhost:3000",
      },
    },
  };
});
