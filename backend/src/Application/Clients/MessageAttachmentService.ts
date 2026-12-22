// Files on a message in a request's correspondence.
//
// The same three steps as a task's attachments — presign, upload straight to storage,
// confirm — reusing the same storage layer, so a disk-backed server and a bucket-backed
// one both work without this module knowing which it is.
//
// What differs is who may touch them. A task's files follow the task; a message's follow
// the conversation: anybody who can open the request can read them, because the point of
// keeping correspondence on the request is that whoever picks it up sees what was sent.
// A client reads their own request's messages, both directions, and attaches only to
// messages they wrote themselves.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Comment, Request, type UserDoc } from "../../Model";
import { badRequest, forbidden, notFound, HttpError } from "../Common/errors";
import { parse } from "../Common/validation";
import { isClient, canManageTasks } from "../Common/permissions";
import { logActivity } from "../Common/activity";
import { isId } from "../../Infrastructure/Database/database";
import { config } from "../../Infrastructure/Config/config";
import { deleteObject, headObject, isStorageConfigured, presignDownload, presignUpload } from "../../Infrastructure/Storage/storage";
import { requestAccess } from "../Tasks/RequestService";
import { safeFileName } from "../Shared/files";

// Kept deliberately narrow: documents, images and archives people actually send.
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

const MAX_PER_MESSAGE = 10;

const presignInput = z.object({
  filename: z.string().trim().min(1, "File name is required.").max(200),
  contentType: z.string().trim().min(1).max(150),
  size: z.number().int().positive("The file is empty."),
});
const confirmInput = z.object({
  key: z.string().trim().min(1).max(300),
  filename: z.string().trim().min(1).max(200),
});

function assertStorage() {
  if (!isStorageConfigured()) {
    throw new HttpError(503, "File attachments are not set up on this server yet.", "STORAGE_UNCONFIGURED");
  }
}

/**
 * The message, its request, and what this person may do with it.
 *
 * A client gets the same 404 as a stranger when the request is not theirs: telling them
 * a message exists but is none of their business is still telling them something.
 */
async function load(user: UserDoc, messageId: string) {
  if (!isId(messageId)) throw notFound("Message not found.");
  const message = await Comment.findById(messageId);
  if (!message?.request) throw notFound("Message not found.");
  const request = await Request.findById(message.request).select("number title client");
  if (!request) throw notFound("Message not found.");

  if (isClient(user)) {
    const mine = user.client && String(request.client ?? "") === String(user.client);
    // An internal note is not correspondence and is not theirs to see at all.
    if (!mine || message.kind === "NOTE") throw notFound("Message not found.");
    return { message, request, mayAttach: String(message.author ?? "") === user.id };
  }
  await requestAccess(user, request);
  return { message, request, mayAttach: true };
}

export async function presign(user: UserDoc, messageId: string, input: unknown) {
  assertStorage();
  const { message, request, mayAttach } = await load(user, messageId);
  if (!mayAttach) throw forbidden("You can only attach files to your own messages.");

  const body = parse(presignInput, input);
  if (body.size > config.maxAttachmentBytes) {
    throw badRequest(`Files must be ${Math.round(config.maxAttachmentBytes / 1024 / 1024)} MB or smaller.`);
  }
  if (!ALLOWED_TYPES.has(body.contentType)) {
    throw badRequest("That file type isn't allowed. Use a PDF, Office document, image, text file or zip.");
  }
  if (message.attachments.length >= MAX_PER_MESSAGE) {
    throw badRequest(`A message can carry at most ${MAX_PER_MESSAGE} files.`);
  }

  // Server-chosen key, so nobody can write over another message's file.
  const key = `messages/${request.number}/${message.id}/${randomUUID()}-${safeFileName(body.filename)}`;
  const { url, expiresIn } = await presignUpload(key, body.contentType);
  return { uploadUrl: url, key, contentType: body.contentType, expiresIn };
}

export async function confirm(user: UserDoc, messageId: string, input: unknown) {
  assertStorage();
  const { message, request, mayAttach } = await load(user, messageId);
  if (!mayAttach) throw forbidden("You can only attach files to your own messages.");
  const body = parse(confirmInput, input);

  if (!body.key.startsWith(`messages/${request.number}/${message.id}/`)) throw badRequest("That upload doesn't belong to this message.");
  if (message.attachments.some((a) => a.key === body.key)) throw badRequest("That file is already attached.");

  // The real size is re-read from storage: the upload happened where we could not watch it.
  const head = await headObject(body.key);
  if (!head) throw badRequest("The upload didn't complete. Please try again.");
  if (head.size > config.maxAttachmentBytes) {
    await deleteObject(body.key);
    throw badRequest(`Files must be ${Math.round(config.maxAttachmentBytes / 1024 / 1024)} MB or smaller.`);
  }

  message.attachments.push({
    key: body.key,
    filename: safeFileName(body.filename),
    contentType: head.contentType,
    size: head.size,
    uploadedBy: user.id,
    uploadedAt: new Date(),
  });
  await message.save();
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "updated",
    summary: `attached "${safeFileName(body.filename)}" to a message on #${request.number}`,
    link: `/tasks/${request.number}`,
  });

  const added = message.attachments[message.attachments.length - 1]!;
  return { id: String(added._id), filename: added.filename, size: added.size, contentType: added.contentType };
}

/** A short-lived storage URL. Reading follows the conversation, not who uploaded it. */
export async function downloadUrl(user: UserDoc, messageId: string, attachmentId: string) {
  assertStorage();
  const { message } = await load(user, messageId);
  const a = message.attachments.find((x) => String(x._id) === attachmentId);
  if (!a) throw notFound("File not found.");
  const inline = a.contentType.startsWith("image/") || a.contentType === "application/pdf";
  return presignDownload(a.key, a.filename, inline);
}

export async function remove(user: UserDoc, messageId: string, attachmentId: string) {
  assertStorage();
  const { message, request } = await load(user, messageId);
  const a = message.attachments.find((x) => String(x._id) === attachmentId);
  if (!a) throw notFound("File not found.");
  // Admins remove anything; everyone else only what they uploaded themselves.
  if (!canManageTasks(user) && String(a.uploadedBy ?? "") !== user.id) {
    throw forbidden("You can only remove files you uploaded.");
  }
  const { key, filename } = a;
  message.attachments.pull({ _id: a._id });
  await message.save();
  await deleteObject(key);
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "updated",
    summary: `removed "${filename}" from a message on #${request.number}`,
    link: `/tasks/${request.number}`,
  });
}
