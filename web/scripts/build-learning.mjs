import path from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "vite"
const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
await build({
  configFile: false,
  root: web,
  publicDir: false,
  build: {
    outDir: path.join(web, "learning-static/learning-ui"),
    emptyOutDir: true,
    target: "es2020",
    lib: {
      entry: path.join(web, "learning-source/standalone.tsx"),
      name: "TalkamiWordLearning",
      formats: ["iife"],
      fileName: () => "word-app.js",
      cssFileName: "word-app"
    },
  }
})
