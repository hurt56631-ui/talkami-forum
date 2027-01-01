import path from "node:path"
import { copyFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { build } from "vite"
const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
await build({
  configFile: false,
  define: {"process.env.NODE_ENV": JSON.stringify("production"), "process.env": "{}"},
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

// Share the pinned local engine with the static exercise page.
await copyFile(path.join(web,"components/tiny-asr.worker.js"),path.join(web,"learning-static/tiny-asr.worker.js"))
