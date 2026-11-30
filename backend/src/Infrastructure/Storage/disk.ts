// Attachments on a disk attached to this server, as an alternative to object storage.
//
// The rest of the app talks to storage through one shape — presign, head, delete — which
// object storage satisfies with signed S3 URLs. A disk has no such thing, so the same
// shape is met by signing a short-lived token for one of this server's own endpoints:
// the browser still asks for a slot, still PUTs the bytes somewhere, still confirms. Only
// the destination changes, which is why nothing above this file had to be rewritten.
//
// The trade-off, kept visible rather than buried: the bytes now pass through this process
// on their way to the disk, where object storage took them directly from the browser. On
// a 512 MB instance that is the thing to watch, so the write is streamed and capped
// rather than buffered.
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";
import { config } from "../Config/config";

const key = new TextEncoder().encode(config.jwtSecret);
const UPLOAD_TTL = 300; // seconds, matching the object-storage URLs
const DOWNLOAD_TTL = 300;

type Slot = { k: string; ct?: string; fn?: string; inline?: boolean };

const root = () => {
  if (!config.storageDisk) throw new Error("Disk storage is not configured (STORAGE_DIR).");
  return config.storageDisk.dir;
};

/**
 * Where a storage key lands on disk.
 *
 * Keys are server-generated, but this still refuses anything that escapes the root: a
 * path check that only runs when you expect trouble is a path check that eventually
 * does not run.
 */
function resolveKey(k: string) {
  const full = path.resolve(root(), k);
  const base = path.resolve(root());
  if (full !== base && !full.startsWith(base + path.sep)) throw new Error("Refusing a storage key outside the root.");
  return full;
}

/** Content type travels in a sidecar, because a disk has nowhere else to keep it. */
const metaPath = (full: string) => `${full}.meta.json`;

const sign = (slot: Slot, purpose: "put" | "get", ttl: number) =>
  new SignJWT({ ...slot, p: purpose })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`)
    .sign(key);

async function verify(token: string, purpose: "put" | "get"): Promise<Slot | null> {
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    if (payload.p !== purpose || typeof payload.k !== "string") return null;
    return payload as unknown as Slot;
  } catch {
    return null;
  }
}

/**
 * A relative URL on purpose. The browser is already on this origin, so the upload is
 * same-origin — no CORS rule to configure and nothing to re-point if the hostname
 * changes, which an absolute URL built from APP_URL would get wrong the moment that
 * variable drifts.
 */
export async function presignUpload(k: string, contentType: string) {
  const token = await sign({ k, ct: contentType }, "put", UPLOAD_TTL);
  return { url: `/api/uploads/${token}`, expiresIn: UPLOAD_TTL };
}

export async function presignDownload(k: string, filename: string, inline = false) {
  const token = await sign({ k, fn: filename, inline }, "get", DOWNLOAD_TTL);
  return `/api/uploads/${token}`;
}

export async function headObject(k: string) {
  try {
    const full = resolveKey(k);
    const s = await stat(full);
    let contentType = "application/octet-stream";
    try {
      contentType = JSON.parse(await readFile(metaPath(full), "utf8")).contentType ?? contentType;
    } catch {
      // No sidecar: fall back rather than fail, so a file written by hand still serves.
    }
    return { size: s.size, contentType };
  } catch {
    return null;
  }
}

export async function deleteObject(k: string) {
  try {
    const full = resolveKey(k);
    await rm(full, { force: true });
    await rm(metaPath(full), { force: true });
  } catch {
    // Already gone is the desired state; never block the database cleanup.
  }
}

/** PUT /api/uploads/:token — the browser sends the raw file body here. */
export async function receiveUpload(req: Request, res: Response) {
  const slot = await verify(String(req.params.token), "put");
  if (!slot) {
    res.status(403).json({ error: "This upload link has expired. Please try again." });
    return;
  }

  const full = resolveKey(slot.k);
  await mkdir(path.dirname(full), { recursive: true });

  // Streamed and capped. Buffering the body would put a whole file in memory on an
  // instance that is also serving every other request.
  let written = 0;
  let tooBig = false;
  req.on("data", (chunk: Buffer) => {
    written += chunk.length;
    if (written > config.maxAttachmentBytes && !tooBig) {
      tooBig = true;
      req.destroy();
    }
  });

  try {
    await pipeline(req, createWriteStream(full));
  } catch {
    await deleteObject(slot.k);
    const mb = Math.round(config.maxAttachmentBytes / 1024 / 1024);
    res.status(tooBig ? 413 : 400).json({
      error: tooBig ? `Files must be ${mb} MB or smaller.` : "The upload didn't complete. Please try again.",
    });
    return;
  }

  await writeFile(metaPath(full), JSON.stringify({ contentType: slot.ct ?? "application/octet-stream" }));
  res.status(200).json({ ok: true });
}

/** GET /api/uploads/:token — streams the file back under its original name. */
export async function serveDownload(req: Request, res: Response) {
  const slot = await verify(String(req.params.token), "get");
  if (!slot) {
    res.status(403).send("This link has expired.");
    return;
  }

  const full = resolveKey(slot.k);
  const head = await headObject(slot.k);
  if (!head) {
    res.status(404).send("File not found.");
    return;
  }

  const name = (slot.fn ?? "file").replace(/["\\]/g, "");
  res.setHeader("Content-Type", head.contentType);
  res.setHeader("Content-Length", String(head.size));
  res.setHeader("Content-Disposition", `${slot.inline ? "inline" : "attachment"}; filename="${name}"`);
  res.setHeader("Cache-Control", "private, no-store");
  await pipeline(createReadStream(full), res).catch(() => undefined);
}
