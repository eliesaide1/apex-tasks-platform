import { useEffect, useRef } from "react";
import { Bold, Italic, List, ListOrdered, Underline } from "lucide-react";
import { cn } from "@/Shared/format";

/**
 * A small rich-text field: bold, italics, underline and lists, and nothing else.
 *
 * Written against contentEditable rather than pulling in an editor library, because the
 * whole requirement is "a few paragraphs with some emphasis" and an editor framework is
 * a large dependency, a new set of keyboard behaviours and a styling system to answer
 * that. What comes out is HTML, which the server sanitises before it is stored or shown
 * to anyone — nothing typed here is trusted on the way back.
 *
 * The value is pushed into the DOM only when it differs from what is already there: a
 * contentEditable re-rendered from its own value on every keystroke puts the caret back
 * at the start, which is the single thing that makes these feel broken.
 */
export function AP_RichText({
  value,
  onChange,
  placeholder,
  rows = 3,
  ariaLabel,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** Roughly how many lines tall before it grows. */
  rows?: number;
  ariaLabel?: string;
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (el && el.innerHTML !== value) el.innerHTML = value;
  }, [value]);

  // execCommand is deprecated and still the only thing every browser implements for
  // this. The alternative is a selection-and-range implementation of bold, which is a
  // library's worth of work to end up where this already is.
  const run = (command: string) => {
    box.current?.focus();
    document.execCommand(command);
    onChange(box.current?.innerHTML ?? "");
  };

  const Tool = ({ command, label, children }: { command: string; label: string; children: React.ReactNode }) => (
    <button
      type="button"
      // Mousedown, not click: clicking would blur the editor and lose the selection the
      // command is about to act on.
      onMouseDown={(e) => {
        e.preventDefault();
        run(command);
      }}
      className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );

  return (
    <div className="rounded-lg border border-slate-300 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
      <div className="flex items-center gap-0.5 border-b border-slate-200 px-1.5 py-1">
        <Tool command="bold" label="Bold">
          <Bold className="size-4" />
        </Tool>
        <Tool command="italic" label="Italic">
          <Italic className="size-4" />
        </Tool>
        <Tool command="underline" label="Underline">
          <Underline className="size-4" />
        </Tool>
        <span className="mx-1 h-4 w-px bg-slate-200" />
        <Tool command="insertUnorderedList" label="Bulleted list">
          <List className="size-4" />
        </Tool>
        <Tool command="insertOrderedList" label="Numbered list">
          <ListOrdered className="size-4" />
        </Tool>
      </div>
      <div
        ref={box}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        data-placeholder={placeholder}
        onInput={(e) => onChange((e.target as HTMLDivElement).innerHTML)}
        className={cn(
          "ap-rich w-full px-3 py-2 text-sm text-slate-900 outline-none",
          "[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_p]:my-1",
        )}
        style={{ minHeight: `${rows * 1.5 + 1}rem` }}
      />
    </div>
  );
}
