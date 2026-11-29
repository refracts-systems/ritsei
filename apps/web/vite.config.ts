import { resolve } from "node:path"
import { varlockVitePlugin } from "@varlock/vite-integration"
import solid from "@solidjs/vite-plugin"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"

// Absolute so the build works regardless of the invoking directory:
// the repository root stays the CWD for scripted builds (see tooling scripts).
export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    varlockVitePlugin({ rootDir: resolve(import.meta.dirname, "../..") }),
    solid(),
    tailwindcss(),
  ],
  resolve: { dedupe: ["solid-js"] },
  // ui-sdk asks for this: a pre-bundled core entry would be a second copy beside the one its Solid
  // components load.
  optimizeDeps: { exclude: ["@ui-sdk/core"] },
  server: {
    host: "127.0.0.1",
    // Development only. Production needs a same-origin /api reverse proxy.
    proxy: { "/api": { target: "http://127.0.0.1:8000", rewrite: (path) => path.slice(4) } },
  },
  build: {
    target: "es2022",
    sourcemap: false,
    // The class mergers are a third of what every visit loads; their own chunk keeps the shared one
    // under its size budget and caches across releases that leave them alone.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "class-merge", test: /node_modules[\\/](cn|tailwind-variants)[\\/]/ }],
        },
      },
    },
  },
})
