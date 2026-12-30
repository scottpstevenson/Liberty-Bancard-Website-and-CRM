import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { isClientRoute } from "../shared/client-routes";
import { sendPublicNotFound } from "./ssr/not-found";

export function serveStatic(app: Express) {
  const distPath = path.resolve(__dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  // Hashed assets (e.g. /assets/index-abc123.js) — cache forever, immutable
  app.use(
    "/assets",
    express.static(path.join(distPath, "assets"), {
      maxAge: "1y",
      immutable: true,
    }),
  );

  // Everything else except index.html — short cache
  app.use(express.static(distPath, { index: false }));

  // index.html — never cache so users always get the latest shell
  app.use("/{*path}", (req, res) => {
    if (!isClientRoute(req.baseUrl + req.path)) return sendPublicNotFound(res);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
