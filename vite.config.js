import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import wishesHandler from "./api/wishes.js";

const MAX_API_BODY_BYTES = 512_000;

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_API_BODY_BYTES) {
      const error = new Error("Nội dung gửi lên vượt quá dung lượng cho phép.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  if (size === 0) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Dữ liệu JSON gửi lên không hợp lệ.");
    error.statusCode = 400;
    throw error;
  }
}

function localWishesApi() {
  return {
    name: "local-wishes-api",
    apply: "serve",
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), "");
      for (const key of ["DATABASE_URL", "ADMIN_KEY"]) {
        if (!process.env[key] && env[key]) {
          process.env[key] = env[key];
        }
      }

      server.middlewares.use((req, res, next) => {
        const requestUrl = new URL(req.url || "/", "http://localhost");
        if (requestUrl.pathname !== "/api/wishes") return next();

        void (async () => {
          if (req.method === "POST") req.body = await readJsonBody(req);
          if (req.method === "DELETE") {
            req.query = Object.fromEntries(requestUrl.searchParams.entries());
          }

          const apiResponse = {
            setHeader(name, value) {
              res.setHeader(name, value);
              return this;
            },
            status(code) {
              res.statusCode = code;
              return this;
            },
            json(payload) {
              if (!res.headersSent) {
                res.setHeader("Content-Type", "application/json; charset=utf-8");
              }
              res.end(JSON.stringify(payload));
              return this;
            },
          };

          await wishesHandler(req, apiResponse);
        })().catch((error) => {
          const status = error.statusCode === 400 || error.statusCode === 413
            ? error.statusCode
            : 500;
          if (status === 500) console.error("Local /api/wishes middleware failed:", error);
          if (!res.headersSent) {
            res.statusCode = status;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ error: error.message || "Lỗi máy chủ nội bộ." }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localWishesApi()],
});
