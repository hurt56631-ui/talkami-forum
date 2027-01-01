import { pipeline } from "node:stream/promises"
import { createServer } from "node:http"
import { createReadStream, existsSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createRequestListener } from "@react-router/node"
import { learningOrigin, serveLearning } from "./learning-assets.mjs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const envPath = path.join(root, ".env")
if (existsSync(envPath)) {
  process.loadEnvFile(envPath)
}

const learningDirectory = path.join(root, "learning-static")
const sourceOrigin = learningOrigin(process.env.TALKAMI_LEARNING_ORIGIN)
const clientDir = path.join(root, "build/client")
const serverBuildPath = path.join(root, "build/server/index.js")
const port = Number(process.env.PORT || 3000)
const serverURL =
  process.env.BBSGO_SERVER_URL ||
  process.env.SERVER_URL
if (!serverURL) {
  throw new Error("BBSGO_SERVER_URL is required. Set it in web/.env.")
}

const build = await import(pathToFileURL(serverBuildPath).href)
const frameworkRequestListener = createRequestListener({
  build,
  mode: process.env.NODE_ENV || "production",
})

function contentType(file) {
  if (file.endsWith(".js")) return "text/javascript"
  if (file.endsWith(".css")) return "text/css"
  if (file.endsWith(".svg")) return "image/svg+xml"
  if (file.endsWith(".png")) return "image/png"
  if (file.endsWith(".ico")) return "image/x-icon"
  if (file.endsWith(".json")) return "application/json"
  return "application/octet-stream"
}

function resolveStaticFile(pathname) {
  let decodedPath
  try {
    decodedPath = decodeURIComponent(pathname)
  } catch {
    return null
  }

  const filePath = path.resolve(clientDir, `.${decodedPath}`)
  const relativePath = path.relative(clientDir, filePath)
  if (
    relativePath.startsWith("..") ||
    path.isAbsolute(relativePath) ||
    relativePath === ""
  ) {
    return null
  }

  try {
    return statSync(filePath).isFile() ? filePath : null
  } catch {
    return null
  }
}

function shouldProxyToServer(pathname) {
  return (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/res/") ||
    pathname === "/sitemap.xml"
  )
}

createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host}`)

  if (await serveLearning(req,res,url,{directory:learningDirectory,origin:sourceOrigin})) return

  if (shouldProxyToServer(url.pathname)) {
    try {
      const upstream = new URL(`${url.pathname}${url.search}`, serverURL)
      const controller = ["GET","HEAD"].includes(req.method) ? new AbortController() : null
      if (controller) res.once("close", () => { if (!res.writableEnded) controller.abort() })
      const response = await fetch(upstream, {
        signal: controller?.signal,
        method: req.method,
        headers: req.headers,
        body:
          req.method === "GET" || req.method === "HEAD" ? undefined : req,
        duplex: "half",
      })

      res.statusCode = response.status
      response.headers.forEach((value, key) => {
        if (key === "content-encoding" || key === "content-length") {
          return
        }
        res.setHeader(key, value)
      })
      // Let a slow phone apply backpressure instead of queuing the whole
      // recording in Node. Disconnects also terminate the upstream reader.
      if (response.body) await pipeline(response.body, res)
      else res.end()
    } catch (error) {
      if (res.destroyed || res.headersSent) { res.end(); return }
      res.statusCode = 502
      res.end(error instanceof Error ? error.message : String(error))
    }
    return
  }

  const filePath = url.pathname === "/" ? null : resolveStaticFile(url.pathname)

  if (filePath) {
    res.setHeader("Content-Type", contentType(filePath))
    if (/^\/assets\/[\w.-]+-[A-Za-z0-9_-]{8}\.(js|css|woff2)$/.test(url.pathname)) {
      res.setHeader("Cache-Control","public, max-age=31536000, immutable")
    }
    if (req.method === "HEAD") {
      res.end()
      return
    }
    createReadStream(filePath)
      .on("error", (error) => {
        if (!res.headersSent) {
          res.statusCode = 500
        }
        res.end(error instanceof Error ? error.message : String(error))
      })
      .pipe(res)
    return
  }

  try {
    await frameworkRequestListener(req, res)
  } catch (error) {
    res.statusCode = 500
    res.end(error instanceof Error ? error.stack : String(error))
  }
}).listen(port, () => {
  console.log(`web SSR server listening on http://localhost:${port}`)
})
