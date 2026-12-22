import type { MessageKind } from "@/Shared/Types";
import { AP_Badge } from "./AP_Badge";

/**
 * What a message on a request is, said in the words people already use for it.
 *
 * The labels matter more than they look: a request where somebody has to remember
 * whether the client was answered is a request nobody can pick up, and "Apex replied"
 * sitting in the thread is the answer without asking anyone.
 */
const LABELS: Record<MessageKind, { label: string; tone: "slate" | "blue" | "amber" | "green" | "purple" }> = {
  NOTE: { label: "Internal note", tone: "slate" },
  CLIENT_EMAIL: { label: "Client email", tone: "blue" },
  CLIENT_REPLY: { label: "Client reply", tone: "blue" },
  CLIENT_REMINDER: { label: "Client reminder", tone: "amber" },
  APEX_REPLY: { label: "Apex replied", tone: "green" },
};

export function AP_MessageKind({ kind }: { kind: MessageKind }) {
  const { label, tone } = LABELS[kind] ?? LABELS.NOTE;
  return <AP_Badge tone={tone}>{label}</AP_Badge>;
}

export const messageKindLabel = (kind: MessageKind) => (LABELS[kind] ?? LABELS.NOTE).label;
