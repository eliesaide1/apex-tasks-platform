// A signed link that answers one meeting invitation.
//
// An invitation arrives in a mailbox, and the answer should be a click from there —
// asking somebody to sign in to say "yes" is how a schedule ends up full of people who
// never replied. The link carries the whole answer, signed, so it proves who it is for
// and what it says without a session behind it.
//
// Deliberately narrow: one meeting, one person, one answer, and nothing else. Somebody
// who forwards their link gives away the ability to answer that one invitation on their
// behalf — which is the same thing forwarding a calendar invitation already does, and
// nothing more.
import { SignJWT, jwtVerify } from "jose";
import { config } from "../Config/config";

const key = new TextEncoder().encode(config.jwtSecret);
const PURPOSE = "rsvp";

export type Answer = "CONFIRMED" | "DECLINED";

export async function signRsvp(meetingId: string, userId: string, answer: Answer) {
  return new SignJWT({ p: PURPOSE, m: meetingId, u: userId, a: answer })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    // Long enough for a weekly meeting's invitation to stay answerable for a while, short
    // enough that a link in an old mailbox stops working eventually.
    .setExpirationTime("90d")
    .sign(key);
}

export async function verifyRsvp(token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    // The purpose is checked as well as the signature: a session token is signed with the
    // same secret, and without this it would be accepted here as an RSVP.
    if (payload.p !== PURPOSE) return null;
    const { m, u, a } = payload as { m?: string; u?: string; a?: string };
    if (!m || !u || (a !== "CONFIRMED" && a !== "DECLINED")) return null;
    return { meetingId: m, userId: u, answer: a as Answer };
  } catch {
    return null;
  }
}
