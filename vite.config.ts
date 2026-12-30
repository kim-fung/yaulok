import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

/** Lets the recording page save into public/voices. Only runs on this computer, never in the published game. */
const voices = (): Plugin => ({
  name: "voices",
  apply: "serve",
  configureServer(server) {
    const folder = fileURLToPath(new URL("public/voices/", import.meta.url));
    server.middlewares.use("/voices/", (request, response, next) => {
      // Vite only knows about files that were there when it started
      const wanted = /^\/([a-z0-9-]+\.(?:wav|json))(?:\?|$)/.exec(request.url ?? "")?.[1];
      if (request.method === "GET" && wanted && existsSync(folder + wanted)) {
        response.setHeader("Content-Type", wanted.endsWith("wav") ? "audio/wav" : "application/json");
        response.setHeader("Cache-Control", "no-store");
        return response.end(readFileSync(folder + wanted));
      }
      const name = /^\/((?:kerb|kowloon-\d|hills-\d|island-\d)-[a-z0-9]{1,20})$/.exec(request.url ?? "")?.[1];
      if (request.method !== "POST" || !name) return next();
      // Other websites open in the same browser may not save here
      if (request.headers.origin !== `http://${request.headers.host}`) {
        response.statusCode = 403;
        return response.end();
      }
      const parts: Buffer[] = [];
      let size = 0;
      request.on("data", (part: Buffer) => {
        size += part.length;
        if (size > 1e6) request.destroy();
        else parts.push(part);
      });
      request.on("end", () => {
        mkdirSync(folder, { recursive: true });
        writeFileSync(`${folder}${name}.wav`, Buffer.concat(parts));
        const list = JSON.stringify(readdirSync(folder).filter((f) => f.endsWith(".wav")).map((f) => f.slice(0, -4)).sort());
        writeFileSync(`${folder}list.json`, `${list}\n`);
        response.setHeader("Content-Type", "application/json");
        response.end(list);
      });
    });
  },
});

/** A short code for what the pictures look like now. */
function pictures() {
  const folder = fileURLToPath(new URL("public/scans/", import.meta.url)), hash = createHash("sha256");
  for (const file of readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".webp")).sort()) hash.update(readFileSync(folder + file));
  return hash.digest("hex").slice(0, 8);
}

export default defineConfig({
  define: { __PICTURES__: JSON.stringify(pictures()) },
  // Relative paths let the build run from a subfolder such as GitHub Pages.
  base: "./",
  plugins: [voices()],
  // Saving a recording would otherwise reload the page it was made on
  server: { watch: { ignored: ["**/public/voices/**"] } },
});
