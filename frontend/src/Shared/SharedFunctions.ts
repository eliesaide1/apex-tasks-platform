import SharedService from "./SharedService";

/**
 * Ask before something destructive, in the portal's own dialog.
 *
 * The browser's confirm() is a different box in every browser, cannot say which thing is
 * the dangerous one, and on a phone looks like the page has been taken over by something
 * else. The app already has a dialog that knows about a cancel button, Escape and focus —
 * this is the one line that lets every "are you sure?" use it.
 *
 * Cancel comes first so it is what the keyboard lands on: the safe answer should be the
 * easy one when somebody is clicking quickly.
 */
export function confirmAction({
  title,
  message,
  confirmLabel = "Delete",
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
}) {
  SharedService.showAlert(
    message,
    [
      { title: "Cancel", variant: "secondary" },
      { title: confirmLabel, variant: "danger", press: onConfirm },
    ],
    title,
  );
}

// Small helpers shared by screens.

/** Collect a <form>'s fields into a plain object (checkboxes -> boolean, multi-selects / repeated names -> arrays). */
export function formValues(form: HTMLFormElement): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const fd = new FormData(form);
  for (const key of new Set(fd.keys())) {
    const all = fd.getAll(key).filter((v): v is string => typeof v === "string");
    const el = form.elements.namedItem(key);
    // A checkbox with an explicit value (value="<id>") is part of a list, even when only one exists.
    const isListCheckbox = el instanceof HTMLInputElement && el.type === "checkbox" && el.value !== "on";
    const isCheckbox = el instanceof HTMLInputElement && el.type === "checkbox" && !isListCheckbox;
    /**
     * Several controls can share a name for two different reasons, and only one of them
     * means a list. A radio group is many inputs offering one answer — picking a colour
     * out of six — and sending that as an array of one is how a form that looks right
     * fails on save with "expected string, received array". Checkboxes sharing a name
     * really are a list.
     */
    const grouped = el instanceof RadioNodeList ? Array.from(el) : [];
    const isRadioGroup = grouped.length > 0 && grouped.every((n) => n instanceof HTMLInputElement && n.type === "radio");
    const isMulti = isListCheckbox || (el instanceof HTMLSelectElement && el.multiple) || (el instanceof RadioNodeList && !isRadioGroup);
    out[key] = isCheckbox ? all.length === 1 : isMulti || (all.length > 1 && !isRadioGroup) ? all : all[0];
  }
  // Unchecked single checkboxes are absent from FormData: report them as false.
  for (const el of Array.from(form.elements)) {
    if (el instanceof HTMLInputElement && el.type === "checkbox" && el.name && !(el.name in out)) {
      const sameName = form.querySelectorAll(`input[type=checkbox][name="${CSS.escape(el.name)}"]`).length;
      out[el.name] = sameName > 1 || el.value !== "on" ? [] : false;
    }
  }
  return out;
}

/** Minutes -> hours with one decimal, e.g. 90 -> "1.5". */
export function hours(mins: number | null | undefined) {
  if (!mins) return "0";
  const h = mins / 60;
  return Number.isInteger(h) ? String(h) : h.toFixed(1);
}

/** wa.me links need digits only. */
export function whatsappHref(number: string) {
  return `https://wa.me/${number.replace(/[^\d]/g, "")}`;
}

const TITLE_ABBREVIATIONS: Record<string, string> = {
  CEO: "Chief Executive Officer",
  CTO: "Chief Technology Officer",
  COO: "Chief Operating Officer",
  CMO: "Chief Marketing Officer",
  CFO: "Chief Financial Officer",
};

/** "CTO" -> "Chief Technology Officer"; other job titles are returned unchanged. */
export function fullTitle(title: string) {
  return TITLE_ABBREVIATIONS[title.trim().toUpperCase()] ?? title;
}

/** "Chief Technology Officer" -> "CTO" (short form for dropdowns); other titles unchanged. */
export function shortTitle(title: string) {
  const t = title.trim();
  const hit = Object.entries(TITLE_ABBREVIATIONS).find(([, full]) => full.toLowerCase() === t.toLowerCase());
  return hit ? hit[0] : t;
}

/** "Elie Saide (CTO)" — how people are listed in assignee dropdowns. */
export function personWithTitle(p: { name: string; title?: string | null }) {
  return p.title ? `${p.name} (${shortTitle(p.title)})` : p.name;
}
