// Rich text that people write to each other, made safe to store and to show again.
//
// Messages on a request are written in a small editor — bold, italics, lists — so what
// arrives is HTML rather than a line of text. HTML written by one person and rendered to
// another is the oldest hole there is, so nothing is trusted on the way in: the body is
// run through an allowlist and whatever is not on it does not survive. Sanitising here
// rather than at each place it is displayed means a screen added later cannot forget.
import sanitizeHtml from "sanitize-html";

/** What a person can reasonably need to write a paragraph. Nothing that can execute. */
const ALLOWED = {
  allowedTags: ["p", "br", "b", "strong", "i", "em", "u", "s", "ul", "ol", "li", "blockquote", "a", "div", "span"],
  allowedAttributes: { a: ["href", "title"] },
  // No javascript:, no data: — a link may only be a link somewhere.
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesAppliedToAttributes: ["href"],
  // Anything inside a dropped tag goes with it, rather than its text spilling into the
  // page: the contents of <script> are not words somebody meant to say.
  nonTextTags: ["style", "script", "textarea", "option", "noscript"],
  transformTags: {
    // Links from a message always leave the portal, and never carry the referrer back.
    a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer nofollow" }),
  },
};

export function sanitizeMessageHtml(html: string) {
  return sanitizeHtml(html, ALLOWED).trim();
}

/**
 * The same message as plain text, for the part of an email a phone falls back to and for
 * anywhere a line of preview is wanted. Block ends become line breaks first, so the text
 * keeps the shape the writer gave it instead of running into one paragraph.
 */
export function htmlToText(html: string) {
  const withBreaks = html
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\s*\/\s*(p|div|li|blockquote|ul|ol)\s*>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "• ");
  return sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} })
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** True when the writer actually said something, once the markup is taken away. */
export const hasText = (html: string) => htmlToText(html).length > 0;
