// The part of attaching a file that is the same wherever it hangs.
//
// Three things have files on them now — a task, a message in a request's correspondence,
// and a bug — and all three ask the same questions: is this a type we accept, is it too
// big, did the upload actually land, and is the key one we issued. Only two things really
// differ: who is allowed, and what the key is prefixed with. Those stay with each owner;
// everything else lives here, because the copy that drifts is always the one the download
// path trusts.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { badRequest, notFound, HttpError } from "../Common/errors";
import { parse } from "../Common/validation";
import { config } from "../../Infrastructure/Config/config";
import { deleteObject, headObject, isStorageConfigured, presignDownload, presignUpload } from "../../Infrastructure/Storage/storage";
import { safeFileName } from "./files";

// Kept deliberately narrow: documents, images and archives people actually attach.
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "application/zip",
]);

export const presignInput = z.object({
  filename: z.string().trim().min(1, "File name is required.").max(200),
  contentType: z.string().trim().min(1).max(150),
  size: z.number().int().positive("The file is empty."),
});
export const confirmInput = z.object({
  key: z.string().trim().min(1).max(300),
  filename: z.string().trim().min(1).max(200),
});

/** One stored file, as every owner records it. */
export type StoredFile = {
  _id: unknown;
  key: string;
  filename: string;
  contentType: string;
  size: number;
  uploadedBy?: unknown;
};

/** Whatever the files hang off: anything with an attachments array we can push onto. */
type Owner = { attachments: StoredFile[] & { push: (f: Omit<StoredFile, "_id">) => unknown; pull: (q: { _id: unknown }) => unknown } };

export function assertStorage() {
  if (!isStorageConfigured()) {
    throw new HttpError(503, "File attachments are not set up on this server yet.", "STORAGE_UNCONFIGURED");
  }
}

const tooBig = () => badRequest(`Files must be ${Math.round(config.maxAttachmentBytes / 1024 / 1024)} MB or smaller.`);

/** Ask for a slot. The key is ours, so nothing can be written over somebody else's file. */
export async function presignOnto(owner: Owner, keyPrefix: string, max: number, input: unknown) {
  assertStorage();
  const body = parse(presignInput, input);
  if (body.size > config.maxAttachmentBytes) throw tooBig();
  if (!ALLOWED_TYPES.has(body.contentType)) {
    throw badRequest("That file type isn't allowed. Use a PDF, Office document, image, text file or zip.");
  }
  if (owner.attachments.length >= max) throw badRequest(`This can hold at most ${max} files.`);

  const key = `${keyPrefix}${randomUUID()}-${safeFileName(body.filename)}`;
  const { url, expiresIn } = await presignUpload(key, body.contentType);
  return { uploadUrl: url, key, contentType: body.contentType, expiresIn };
}

/**
 * Record it, once storage confirms it is really there.
 *
 * The size is re-read rather than believed: the upload happened between the browser and
 * storage, where we could not watch it, so the number the client claimed is a claim.
 */
export async function confirmOnto(owner: Owner, keyPrefix: string, uploadedBy: string, input: unknown) {
  assertStorage();
  const body = parse(confirmInput, input);
  if (!body.key.startsWith(keyPrefix)) throw badRequest("That upload doesn't belong here.");
  if (owner.attachments.some((a) => a.key === body.key)) throw badRequest("That file is already attached.");

  const head = await headObject(body.key);
  if (!head) throw badRequest("The upload didn't complete. Please try again.");
  if (head.size > config.maxAttachmentBytes) {
    await deleteObject(body.key);
    throw tooBig();
  }

  owner.attachments.push({
    key: body.key,
    filename: safeFileName(body.filename),
    contentType: head.contentType,
    size: head.size,
    uploadedBy,
  });
  const added = owner.attachments[owner.attachments.length - 1]!;
  return { id: String(added._id), filename: added.filename, size: added.size, contentType: added.contentType };
}

export function findAttachment(owner: Owner, attachmentId: string) {
  const a = owner.attachments.find((x) => String(x._id) === attachmentId);
  if (!a) throw notFound("File not found.");
  return a;
}

/** A short-lived storage link. Images and PDFs open in the browser; the rest download. */
export async function linkTo(file: StoredFile) {
  assertStorage();
  const inline = file.contentType.startsWith("image/") || file.contentType === "application/pdf";
  return presignDownload(file.key, file.filename, inline);
}

export async function dropFrom(owner: Owner, file: StoredFile) {
  owner.attachments.pull({ _id: file._id });
  await deleteObject(file.key);
}
