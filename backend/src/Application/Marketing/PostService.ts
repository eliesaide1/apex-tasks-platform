// The content calendar: what marketing is putting out, on which platform, and whether
// it is live yet.
//
// Visibility matches the sales pipeline and the task tree: the admins see everything,
// everyone else sees what is in their own name. Marketing does not see sales' prospects
// and sales does not see marketing's content.
import { Types } from "mongoose";
import { z } from "zod";
import { Post, User, type UserDoc } from "../../Model";
import { badRequest, forbidden, notFound } from "../Common/errors";
import { parse, zDate, zRef, zText } from "../Common/validation";
import { canSeeAllTasks, isAdmin, sameId } from "../Common/permissions";
import { logActivity, notify } from "../Common/activity";
import { isId } from "../../Infrastructure/Database/database";
import { POST_KINDS, POST_PLATFORMS, POST_PLATFORM_LABELS, POST_STATUSES, POST_STATUS_LABELS, type PostStatus } from "../Shared/constants";

type Lean = Record<string, unknown> & { _id: unknown };

const postInput = z.object({
  title: z.string().trim().min(1, "Give it a title.").max(200),
  platform: z.enum(POST_PLATFORMS).default("INSTAGRAM"),
  kind: z.enum(POST_KINDS).default("POST"),
  url: zText(600).refine((v) => !v || /^https?:\/\//.test(v), "The link must start with http:// or https://"),
  caption: zText(3000),
  scheduledFor: zDate,
  owner: zRef,
});

const statusInput = z.object({ status: z.enum(POST_STATUSES) });

function visibleTo(user: UserDoc) {
  return canSeeAllTasks(user) ? {} : { owner: user.id };
}

/** Aggregations don't cast a string id to an ObjectId — see LeadService.aggregateScope. */
function aggregateScope(user: UserDoc) {
  return canSeeAllTasks(user) ? {} : { owner: new Types.ObjectId(user.id as string) };
}

async function findPost(user: UserDoc, id: string) {
  if (!isId(id)) throw notFound("Post not found");
  const post = await Post.findOne({ _id: id, ...visibleTo(user) });
  if (!post) throw notFound("Post not found");
  return post;
}

function assertCanEdit(user: UserDoc, post: { owner?: unknown }) {
  if (isAdmin(user) || sameId(post.owner as string | null, user.id)) return;
  throw forbidden("You can only change content assigned to you.");
}

function serialize(p: Lean) {
  const owner = p.owner as { _id: unknown; name: string; avatarUrl?: string | null } | null;
  return {
    id: String(p._id),
    title: p.title as string,
    platform: p.platform as string,
    kind: p.kind as string,
    status: p.status as PostStatus,
    url: (p.url as string) ?? null,
    caption: (p.caption as string) ?? null,
    scheduledFor: (p.scheduledFor as Date) ?? null,
    publishedAt: (p.publishedAt as Date) ?? null,
    owner: owner?._id ? { id: String(owner._id), name: owner.name, avatarUrl: owner.avatarUrl ?? null } : null,
    createdAt: p.createdAt as Date,
  };
}

export async function listPosts(user: UserDoc, q: Record<string, string | undefined>) {
  const scope = visibleTo(user);
  const filter: Record<string, unknown> = { ...scope };
  if (q.platform && (POST_PLATFORMS as readonly string[]).includes(q.platform)) filter.platform = q.platform;
  if (q.status && (POST_STATUSES as readonly string[]).includes(q.status)) filter.status = q.status;
  if (q.owner && canSeeAllTasks(user)) {
    if (!isId(q.owner)) throw badRequest("Invalid person");
    filter.owner = q.owner;
  }

  const [rows, byStatusRows, byPlatformRows] = await Promise.all([
    // Scheduled first and soonest-first, then anything undated, so the screen reads as a
    // calendar rather than a pile.
    Post.find(filter).sort({ scheduledFor: 1, createdAt: -1 }).populate("owner", "name avatarUrl").lean(),
    Post.aggregate<{ _id: string; n: number }>([{ $match: aggregateScope(user) }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    Post.aggregate<{ _id: string; n: number }>([{ $match: aggregateScope(user) }, { $group: { _id: "$platform", n: { $sum: 1 } } }]),
  ]);

  const byStatus = Object.fromEntries(POST_STATUSES.map((s) => [s, 0])) as Record<PostStatus, number>;
  for (const r of byStatusRows) if (r._id in byStatus) byStatus[r._id as PostStatus] = r.n;
  const byPlatform = Object.fromEntries(POST_PLATFORMS.map((p) => [p, 0])) as Record<string, number>;
  for (const r of byPlatformRows) if (r._id in byPlatform) byPlatform[r._id] = r.n;

  return {
    scope: canSeeAllTasks(user) ? "all" : "mine",
    canAssign: canSeeAllTasks(user),
    byStatus,
    byPlatform,
    total: Object.values(byStatus).reduce((n, v) => n + v, 0),
    posts: rows.map(serialize),
  };
}

export async function createPost(user: UserDoc, input: unknown) {
  const body = parse(postInput, input);
  const owner = body.owner && canSeeAllTasks(user) ? body.owner : user.id;
  if (body.owner && !canSeeAllTasks(user) && !sameId(body.owner, user.id)) {
    throw forbidden("You can only add content for yourself.");
  }
  if (owner && !(await User.exists({ _id: owner, active: true }))) throw badRequest("Choose a valid person.");

  const post = await Post.create({ ...body, owner, createdBy: user.id });
  await logActivity({
    actor: user.id,
    entity: "Post",
    entityId: post.id,
    action: "created",
    summary: `planned "${post.title}" for ${POST_PLATFORM_LABELS[body.platform]}`,
    link: "/content",
  });
  if (!sameId(owner, user.id)) {
    await notify({ user: owner, actor: user.id, title: `New content for you: ${post.title}`, link: "/content" });
  }
  return { id: post.id as string };
}

export async function updatePost(user: UserDoc, id: string, input: unknown) {
  const post = await findPost(user, id);
  assertCanEdit(user, post);
  const body = parse(postInput, input);
  const owner = body.owner && canSeeAllTasks(user) ? body.owner : post.owner;
  if (owner && !(await User.exists({ _id: owner, active: true }))) throw badRequest("Choose a valid person.");

  post.set({ ...body, owner });
  await post.save();
  await logActivity({
    actor: user.id,
    entity: "Post",
    entityId: post.id,
    action: "updated",
    summary: `updated "${post.title}"`,
    link: "/content",
  });
  return { ok: true };
}

/**
 * Moving a piece of content along. Publishing stamps the date, so "what went out last
 * month" is answerable without anyone keeping a separate record.
 */
export async function setPostStatus(user: UserDoc, id: string, input: unknown) {
  const post = await findPost(user, id);
  assertCanEdit(user, post);
  const { status } = parse(statusInput, input);
  if (post.status === status) return { ok: true };

  const previous = POST_STATUS_LABELS[post.status as PostStatus] ?? post.status;
  post.status = status;
  post.publishedAt = status === "PUBLISHED" ? new Date() : undefined;
  await post.save();

  await logActivity({
    actor: user.id,
    entity: "Post",
    entityId: post.id,
    action: "status",
    summary: `moved "${post.title}" on ${POST_PLATFORM_LABELS[post.platform as keyof typeof POST_PLATFORM_LABELS]} from ${previous} to ${POST_STATUS_LABELS[status]}`,
    link: "/content",
  });
  return { ok: true, status };
}

export async function deletePost(user: UserDoc, id: string) {
  const post = await findPost(user, id);
  assertCanEdit(user, post);
  const { title } = post;
  await post.deleteOne();
  await logActivity({ actor: user.id, entity: "Post", entityId: id, action: "deleted", summary: `removed "${title}" from the content plan` });
}
