/**
 * One message, as the person wrote it.
 *
 * Everything written since the editor arrived is rich text, sanitised on the server
 * before it was stored. Everything written before it is plain text with real line
 * breaks, and rendering that as HTML would run it into a single paragraph — so the two
 * are told apart by whether there is any markup, and each is shown the way it was meant.
 */
export function AP_MessageBody({ body, className }: { body: string; className?: string }) {
  const isHtml = /<\/?[a-z][\s\S]*>/i.test(body);
  if (!isHtml) return <p className={className ?? "text-sm whitespace-pre-wrap text-slate-700"}>{body}</p>;
  return (
    <div
      className={`ap-letter text-sm text-slate-700 ${className ?? ""}`}
      // Safe: the server allowlists every message on the way in (Shared/html.ts), which
      // is the only place it can be done once for every screen that shows one.
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}
