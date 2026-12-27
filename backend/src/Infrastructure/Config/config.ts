import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The backend folder (where package.json and .env live). Found by walking up, so it works
// both from src/ (tsx) and from the bundled dist/index.js.
function findServerRoot() {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (!existsSync(path.join(dir, "package.json")) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return dir;
}
const serverRoot = findServerRoot();

// Minimal .env loader (avoids a dotenv dependency). Real env vars take precedence.
try {
  for (const line of readFileSync(path.join(serverRoot, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
  }
} catch {
  // no .env file: rely on the environment
}

function required(name: string) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See server/.env.example.`);
  return v;
}

const jwtSecret = required("JWT_SECRET");
if (jwtSecret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters.");

// Object storage for task attachments (DigitalOcean Spaces). Optional: when these are
// unset the attachment endpoints answer 503 and the rest of the app is unaffected.
function spacesConfig() {
  const { SPACES_KEY, SPACES_SECRET, SPACES_BUCKET, SPACES_REGION, SPACES_ENDPOINT } = process.env;
  if (!SPACES_KEY || !SPACES_SECRET || !SPACES_BUCKET) return null;
  const region = SPACES_REGION ?? "fra1";
  return {
    key: SPACES_KEY,
    secret: SPACES_SECRET,
    bucket: SPACES_BUCKET,
    region,
    endpoint: SPACES_ENDPOINT ?? `https://${region}.digitaloceanspaces.com`,
  };
}

// Attachments on a disk attached to this server, instead of object storage. Set
// STORAGE_DIR to the disk's mount path. Object storage wins when both are set: it is the
// better arrangement, so a stray STORAGE_DIR should never quietly take over from it.
function diskConfig() {
  const dir = process.env.STORAGE_DIR;
  return dir ? { dir } : null;
}

// Outgoing email (Titan business email). Optional in the same way as storage: with these
// unset nothing is emailed and the portal is otherwise unaffected.
function smtpConfig() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_USER || !SMTP_PASS) return null;
  return {
    host: SMTP_HOST ?? "smtp.titan.email",
    port: Number(SMTP_PORT ?? 465),
    user: SMTP_USER,
    pass: SMTP_PASS,
    // What recipients see in "From". Defaults to the sending mailbox.
    from: SMTP_FROM ?? `Apex Tasks <${SMTP_USER}>`,
  };
}

/** Whatever build is actually running, so a deploy can be identified from outside. */
const version = (() => {
  try {
    return JSON.parse(readFileSync(path.join(serverRoot, "package.json"), "utf8")).version as string;
  } catch {
    return "unknown";
  }
})();

export const config = {
  version,
  env: process.env.NODE_ENV ?? "development",
  isProd: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT ?? 4000),
  mongoUri: required("MONGODB_URI"),
  jwtSecret,
  // Origins of the frontend when it is hosted separately from the API (credentials allowed).
  appOrigins: (process.env.APP_ORIGINS ?? "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  serverRoot,
  clientDist: path.resolve(serverRoot, "..", "frontend", "dist"),
  spaces: spacesConfig(),
  storageDisk: diskConfig(),
  smtp: smtpConfig(),
  /** Where the portal is reachable, used to build links inside emails. */
  appUrl: (process.env.APP_URL ?? "http://localhost:5173").replace(/\/$/, ""),
  /** Largest attachment accepted, in bytes. */
  maxAttachmentBytes: Number(process.env.MAX_ATTACHMENT_MB ?? 25) * 1024 * 1024,
};
