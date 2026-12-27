import type { NextFunction, Request, RequestHandler, Response } from "express";
import { User, type UserDoc } from "../../Model";
import { HttpError } from "../../Application/Common/errors";
import { SESSION_COOKIE, verifySession } from "../../Infrastructure/Security/session";
import { isAdmin, isClient, isManager } from "../../Application/Common/permissions";

declare module "express-serve-static-core" {
  interface Request {
    user?: UserDoc;
  }
}

/**
 * True when the session was issued before this account's access was last reset, so it no
 * longer counts. A session carries only the account's id, which is what lets it survive a
 * change to the account — the right behaviour for a rename the person made themselves,
 * the wrong one when their sign-in address moved underneath them.
 *
 * Compared in whole seconds, because that is all `iat` records. Comparing it against a
 * millisecond cut-off makes a token issued *during* the cut-off second look older than
 * it — which rejects the sign-in someone makes in the same second the stamp was written,
 * locking everyone out for a second rather than letting them straight back in. Only a
 * session from a strictly earlier second is stale.
 */
const isStaleSession = (user: UserDoc, issuedAt: number) => {
  const cutoff = user.sessionsValidFrom?.getTime();
  return !!cutoff && issuedAt < Math.floor(cutoff / 1000);
};

/**
 * How stale "last seen" may get before it is worth another write.
 *
 * Two minutes, so a presence dot drawn from it is never more than two minutes behind
 * while still costing one write per person per two minutes of use rather than one per
 * click. The threshold that decides "active now" is deliberately wider than this, so
 * somebody mid-session never flickers offline between writes.
 */
const SEEN_EVERY = 2 * 60 * 1000;

/** Loads the signed-in user (if any) onto req.user. Never rejects. */
export const loadUser: RequestHandler = async (req, _res, next) => {
  const session = await verifySession(req.cookies?.[SESSION_COOKIE]);
  if (session) {
    const user = await User.findById(session.userId).catch(() => null);
    if (user?.active && !isStaleSession(user, session.issuedAt)) {
      req.user = user;
      // Not awaited and not allowed to fail the request: this is a note about activity,
      // and every screen makes several calls — a write per call would be a write per
      // click, which is a lot of database traffic to answer "are they around".
      const last = user.lastSeenAt?.getTime() ?? 0;
      if (Date.now() - last > SEEN_EVERY) {
        void User.updateOne({ _id: user._id }, { lastSeenAt: new Date() }).catch(() => {});
      }
    }
  }
  next();
};

/**
 * Requires a signed-in user. People on a temporary password can only reach the
 * auth endpoints until they change it (the client sends them to /account).
 */
export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, "Please sign in.", "UNAUTHENTICATED"));
  if (req.user.mustChangePassword) {
    return next(new HttpError(403, "Please change your temporary password first.", "PASSWORD_CHANGE_REQUIRED"));
  }
  next();
};

function gate(check: (u: UserDoc) => boolean, message: string): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) =>
    requireAuth(req, res, (err?: unknown) => {
      if (err) return next(err);
      if (!check(req.user!)) return next(new HttpError(403, message, "FORBIDDEN"));
      next();
    });
}

/**
 * A client account reaches its own portal and nothing else.
 *
 * Written as one gate in front of every feature controller rather than a check inside
 * each, because the question "can an outsider reach this?" then has one answer in one
 * place instead of needing to be re-answered by every route added afterwards. Forgetting
 * this gate is impossible; forgetting a per-route check is the normal outcome.
 */
export const confineClients: RequestHandler = (req, _res, next) => {
  if (req.user && isClient(req.user) && !req.path.startsWith("/client/")) {
    return next(new HttpError(403, "This is not available on a client account.", "FORBIDDEN"));
  }
  next();
};

/** Staff only: refuses client accounts even where the route is otherwise open to all. */
export const requireStaff = gate((u) => !isClient(u), "Staff only.");

export const requireManager = gate(isManager, "Managers only.");
export const requireAdmin = gate(isAdmin, "Admins only.");

/** The signed-in user inside a handler guarded by requireAuth (or stronger). */
export function me(req: Request): UserDoc {
  if (!req.user) throw new HttpError(401, "Please sign in.", "UNAUTHENTICATED");
  return req.user;
}
