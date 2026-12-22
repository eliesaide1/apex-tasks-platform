// Files on a bug, and files on a request itself.
//
// A bug is mostly a screenshot — "it said this" is a picture far more often than it is a
// sentence — and a request raised by a client usually arrives with the brief attached.
// Both hang their files the same way tasks and messages do; what differs is only who may
// touch them and what the storage key starts with, which is all that lives here.
import { Bug, Request, type UserDoc } from "../../Model";
import { forbidden, notFound } from "../Common/errors";
import { logActivity } from "../Common/activity";
import { isId } from "../../Infrastructure/Database/database";
import { canManageTasks, isClient } from "../Common/permissions";
import { confirmOnto, dropFrom, findAttachment, linkTo, presignOnto } from "../Shared/attachments";
import { findRequest } from "./TaskMappers";
import { requestAccess } from "./RequestService";

const MAX_PER_BUG = 10;
const MAX_PER_REQUEST = 20;

/** The bug, its request, and the check that this person may be looking at either. */
async function loadBug(user: UserDoc, bugId: string) {
  if (!isId(bugId)) throw notFound("Bug not found.");
  const bug = await Bug.findById(bugId);
  if (!bug) throw notFound("Bug not found.");
  const request = await Request.findById(bug.request).select("number owner project createdBy client");
  if (!request) throw notFound("Bug not found.");
  // Bugs are the inside of the work. A client account never reaches this path anyway —
  // the gate refuses them everything outside their portal — and says so here too.
  if (isClient(user)) throw notFound("Bug not found.");
  await requestAccess(user, request);
  return { bug, request };
}

export async function presignBug(user: UserDoc, bugId: string, input: unknown) {
  const { bug, request } = await loadBug(user, bugId);
  return presignOnto(bug, `bugs/${request.number}/${bug.id}/`, MAX_PER_BUG, input);
}

export async function confirmBug(user: UserDoc, bugId: string, input: unknown) {
  const { bug, request } = await loadBug(user, bugId);
  const added = await confirmOnto(bug, `bugs/${request.number}/${bug.id}/`, user.id, input);
  await bug.save();
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "updated",
    summary: `attached "${added.filename}" to bug ${bug.number} on #${request.number}`,
    link: `/tasks/${request.number}`,
  });
  return added;
}

export async function bugFileUrl(user: UserDoc, bugId: string, attachmentId: string) {
  const { bug } = await loadBug(user, bugId);
  return linkTo(findAttachment(bug, attachmentId));
}

export async function removeBugFile(user: UserDoc, bugId: string, attachmentId: string) {
  const { bug, request } = await loadBug(user, bugId);
  const file = findAttachment(bug, attachmentId);
  // Admins remove anything; everyone else only what they uploaded themselves.
  if (!canManageTasks(user) && String(file.uploadedBy ?? "") !== user.id) {
    throw forbidden("You can only remove files you uploaded.");
  }
  const { filename } = file;
  await dropFrom(bug, file);
  await bug.save();
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "updated",
    summary: `removed "${filename}" from bug ${bug.number} on #${request.number}`,
    link: `/tasks/${request.number}`,
  });
}

// ── Files on the request itself ──
//
// What the request arrived with, as opposed to what was said about it afterwards: the
// brief, the mock-up, the spreadsheet of what is wrong. A client may add to their own
// request and read what is there; staff may do both on any request they can open.

async function loadRequest(user: UserDoc, numberParam: string) {
  if (isClient(user)) {
    const number = Number(numberParam);
    if (!Number.isInteger(number)) throw notFound("Request not found.");
    const request = await Request.findOne({ number });
    // The same 404 as a stranger: "exists, but not yours" is still an answer.
    if (!request || !user.client || String(request.client ?? "") !== String(user.client)) throw notFound("Request not found.");
    return request;
  }
  const found = await findRequest(numberParam);
  await requestAccess(user, found);
  const request = await Request.findById(found._id);
  if (!request) throw notFound("Request not found.");
  return request;
}

export async function presignRequest(user: UserDoc, numberParam: string, input: unknown) {
  const request = await loadRequest(user, numberParam);
  return presignOnto(request, `requests/${request.number}/`, MAX_PER_REQUEST, input);
}

export async function confirmRequest(user: UserDoc, numberParam: string, input: unknown) {
  const request = await loadRequest(user, numberParam);
  const added = await confirmOnto(request, `requests/${request.number}/`, user.id, input);
  await request.save();
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "updated",
    summary: `attached "${added.filename}" to #${request.number}`,
    link: `/tasks/${request.number}`,
  });
  return added;
}

export async function requestFileUrl(user: UserDoc, numberParam: string, attachmentId: string) {
  const request = await loadRequest(user, numberParam);
  return linkTo(findAttachment(request, attachmentId));
}

export async function removeRequestFile(user: UserDoc, numberParam: string, attachmentId: string) {
  const request = await loadRequest(user, numberParam);
  const file = findAttachment(request, attachmentId);
  if (!canManageTasks(user) && String(file.uploadedBy ?? "") !== user.id) {
    throw forbidden("You can only remove files you uploaded.");
  }
  const { filename } = file;
  await dropFrom(request, file);
  await request.save();
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "updated",
    summary: `removed "${filename}" from #${request.number}`,
    link: `/tasks/${request.number}`,
  });
}
