// Outgoing email over SMTP (Titan business email, smtp.titan.email).
//
// Optional in exactly the way object storage is: with no SMTP_* variables set,
// isEmailConfigured() is false, nothing is sent, and every endpoint still works. A portal
// that refuses to approve a task because a mailbox password expired would be worse than
// one that quietly stops emailing.
//
// Sending never throws either. Approving a task is the real work; the email is a courtesy
// on top of an in-app notification that has already been written.
import nodemailer, { type Transporter } from "nodemailer";
import { config } from "../Config/config";
import { renderHtml, renderText, type Blocks } from "./layout";

let transport: Transporter | null = null;

export const isEmailConfigured = () => Boolean(config.smtp);

function transporter() {
  const s = config.smtp;
  if (!s) throw new Error("Email is not configured (SMTP_* environment variables).");
  transport ??= nodemailer.createTransport({
    host: s.host,
    port: s.port,
    // 465 is implicit TLS; 587 starts plain and upgrades with STARTTLS.
    secure: s.port === 465,
    auth: { user: s.user, pass: s.pass },
  });
  return transport;
}

export type Mail = {
  to: string | string[];
  /** Copied in rather than addressed — used for the person whose action triggered this. */
  cc?: string | string[];
  /** Copied in without the other recipients seeing it. */
  bcc?: string | string[];
  /**
   * Send as the person who caused this, so it lands in the reader's inbox under their
   * name and replies go back to them rather than to a shared mailbox. Only honoured for
   * addresses on the same domain as the authenticated mailbox — see sendMail.
   */
  from?: { name: string; email: string };
  subject: string;
  /** What the message says. Both the HTML and the plain-text part come from this. */
  blocks: Blocks;
};

const domainOf = (address: string) => address.split("@")[1]?.toLowerCase() ?? "";

/**
 * The From header to use. Sending as someone else only survives SPF/DKIM when the address
 * is on the domain we are authenticated for — apexlb.tech signing for apexlb.tech.
 * Anything else silently falls back to the shared mailbox rather than risking a message
 * that lands in spam or is refused outright.
 */
function fromHeader(from: Mail["from"]) {
  const s = config.smtp!;
  if (!from?.email || domainOf(from.email) !== domainOf(s.user)) return s.from;
  return `"${from.name.replace(/["\\]/g, "")}" <${from.email}>`;
}

/**
 * Sends one message. Returns whether it went out, so callers can log without branching
 * on configuration themselves. Recipients that are empty are skipped rather than sent
 * to an empty address list.
 */
export async function sendMail(mail: Mail): Promise<boolean> {
  const list = (v: string | string[] | undefined) => [...new Set((Array.isArray(v) ? v : v ? [v] : []).filter(Boolean))];
  const to = list(mail.to);
  // Both of these are ordinary states rather than faults, but skipping them in silence
  // leaves "no email arrived" with nothing to look at, and the search then starts at the
  // mail server — which is the one place the answer cannot be.
  if (!to.length) {
    console.warn(`Email "${mail.subject}" not sent: nobody to send it to.`);
    return false;
  }
  if (!isEmailConfigured()) {
    console.warn(`Email "${mail.subject}" not sent: SMTP_USER/SMTP_PASS are not set on this server.`);
    return false;
  }
  // Nobody appears twice, and nobody is copied on a message they are already addressed
  // on. Both happen naturally: an admin acting on their own request is in the actor list
  // and the admin list at once.
  const cc = list(mail.cc).filter((a) => !to.includes(a));
  // Nobody appears twice here either: a blind copy to somebody already named openly is
  // not blind, it is just a second copy.
  const bcc = list(mail.bcc).filter((a) => !to.includes(a) && !cc.includes(a));

  try {
    await transporter().sendMail({
      from: fromHeader(mail.from),
      sender: config.smtp!.user,
      ...(mail.from?.email ? { replyTo: mail.from.email } : {}),
      to,
      ...(cc.length ? { cc } : {}),
      ...(bcc.length ? { bcc } : {}),
      // Set explicitly, because nodemailer would otherwise take the envelope from the
      // From header — and a server that authenticated as info@ trying to post as somebody
      // else is what relay abuse looks like, so the host refuses it. The envelope stays
      // the mailbox we actually signed in as: it is what SPF is checked against and where
      // bounces go, while the From header still reads as the person who acted.
      envelope: { from: config.smtp!.user, to: [...to, ...cc, ...bcc] },
      subject: mail.subject,
      text: renderText(mail.blocks),
      html: renderHtml(mail.blocks),
    });
    return true;
  } catch (e) {
    // Logged, never thrown: the action that triggered this has already succeeded.
    console.error(`Email "${mail.subject}" to ${to.join(", ")} failed:`, e);
    return false;
  }
}
