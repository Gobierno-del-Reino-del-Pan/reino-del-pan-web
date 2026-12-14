
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import type { Plugin } from "vite";

// PWA: lista de archivos de la app y de la Carpeta que el service worker guarda
// al instalarse, para que la Carpeta abra sin conexión (public/sw.js).
function precargaPWA(): Plugin {
  return {
    name: "precarga-pwa",
    apply: "build",
    generateBundle(_opts, bundle) {
      const chunks = Object.values(bundle).filter(c => c.type === "chunk");
      const porNombre = new Map(chunks.map(c => [c.fileName, c]));
      const lista = new Set<string>();
      const anadir = (archivo: string) => {
        if (lista.has(archivo)) return;
        lista.add(archivo);
        const c = porNombre.get(archivo);
        if (!c || c.type !== "chunk") return;
        c.imports.forEach(anadir);
        c.viteMetadata?.importedCss.forEach(css => lista.add(css));
      };
      for (const c of chunks) {
        if (c.isEntry || /(pages[\\/](Carpeta|Cartera|Verificar)|app[\\/]pantallas[\\/]\w+)\.tsx$/.test(c.facadeModuleId || "")) anadir(c.fileName);
      }
      this.emitFile({ type: "asset", fileName: "precarga-pwa.json", source: JSON.stringify([...lista].map(f => `/${f}`)) });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    precargaPWA(),
    tailwindcss(),
    nodePolyfills({
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
    }),
  ],
  publicDir: path.resolve(import.meta.dirname, "public"),
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    copyPublicDir: true,
    rollupOptions: {
      // Dos entradas: la web y la app «Carpeta Paniense» (/app), cada una con su manifiesto.
      input: {
        main: path.resolve(import.meta.dirname, "index.html"),
        app: path.resolve(import.meta.dirname, "app.html"),
      },
    },
  },
});
