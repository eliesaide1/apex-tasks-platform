/**
 * Make a file name safe to put in a storage key and in a Content-Disposition header.
 *
 * Shared by the two places files are attached — tasks and the messages on a request —
 * because a name that is sanitised one way on the way in and another on the way out is
 * a file nobody can download, and that is exactly what two copies of this would drift
 * into.
 */
export function safeFileName(name: string) {
  return (
    name
      .replace(/[/\\]/g, "-")
      // Control characters and quotes: both end a header value early.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f"]/g, "")
      .trim()
      .slice(-120) || "file"
  );
}
