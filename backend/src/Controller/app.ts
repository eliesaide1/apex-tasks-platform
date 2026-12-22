import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { existsSync } from "node:fs";
import path from "node:path";
import { config } from "../Infrastructure/Config/config";
import { apiNotFound, errorHandler } from "./Middleware/errorHandler";
import { confineClients, loadUser, requireAuth } from "./Middleware/auth";
import { requireAppHeader } from "./Middleware/csrf";
import { authController } from "./AuthController";
import { coreController } from "./CoreController";
import { tasksController } from "./TasksController";
import { clientsController } from "./ClientsController";
import { clientPortalController } from "./ClientPortalController";
import { settingsController } from "./SettingsController";
import { peopleController } from "./PeopleController";
import { scheduleController } from "./ScheduleController";
import { reportsController } from "./ReportsController";
import { salesController } from "./SalesController";
import { marketingController } from "./MarketingController";
import { uploadController } from "./UploadController";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  // The browser uploads attachments straight to object storage, so that bucket's origin
  // has to be allowed through the Content Security Policy — helmet's default connect-src
  // is 'self' only, which silently blocks the upload.
  // Only object storage needs an extra origin allowed: a disk-backed upload is
  // same-origin, which 'self' already covers.
  const storageOrigin = config.spaces ? `https://${config.spaces.bucket}.${new URL(config.spaces.endpoint).host}` : null;
  const csp = {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      "connect-src": ["'self'", ...(storageOrigin ? [storageOrigin] : [])],
      "img-src": ["'self'", "data:", "blob:", ...(storageOrigin ? [storageOrigin] : [])],
    },
  };
  app.use(helmet({ contentSecurityPolicy: config.isProd ? csp : false, crossOriginResourcePolicy: false }));
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Disk-backed attachments. Mounted ahead of the session and CSRF middleware because the
  // browser PUTs the raw file here with no JSON body and no X-Requested-With header; the
  // signed, five-minute token in the path is what authorises it. Harmless when attachments
  // live in a bucket instead — nothing ever issues a token for these routes.
  app.use("/api", uploadController);

  // Everything under /api needs the session. CORS only for the configured frontend origins.
  app.use("/api", cors({ origin: config.appOrigins, credentials: true }));
  app.use("/api", loadUser, requireAppHeader);
  app.use("/api", authController); // /auth/* handles its own auth rules
  app.use("/api", requireAuth);
  // A client account reaches its own portal and stops there. Mounted ahead of every
  // feature controller so a route added later is refused by default rather than by
  // somebody remembering to refuse it.
  app.use("/api", clientPortalController, confineClients);
  app.use("/api", coreController, tasksController, clientsController, settingsController, peopleController, scheduleController, reportsController, salesController, marketingController);
  app.use("/api", apiNotFound);

  // Production: serve the built React app from the same origin.
  if (config.isProd && existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist, { index: false, maxAge: "1h" }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(config.clientDist, "index.html")));
  }

  app.use(errorHandler);
  return app;
}
