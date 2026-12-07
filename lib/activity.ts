// One sentence per automation event, shared by the loan timeline and the request cards.
type Event = {
  kind: "request_notification" | "overdue_reminder" | "workflow_failure";
  notice: "requested" | "approved" | "declined" | "cancelled" | "returned" | "tool_removed" | null;
  status: "queued" | "sent" | "failed";
  attempts: number;
  toYou: boolean;
  toName: string;
};

const ABOUT: Record<NonNullable<Event["notice"]>, string> = {
  requested: "about the request",
  approved: "that it's approved",
  declined: "that it's declined",
  cancelled: "that the request was cancelled",
  returned: "confirming the return",
  tool_removed: "that the tool was taken off the wall",
};

export function eventText(e: Event): { text: string; bad: boolean } {
  const who = e.toYou ? "you" : e.toName;
  const tries = `${e.attempts} ${e.attempts === 1 ? "try" : "tries"}`;
  if (e.kind === "overdue_reminder") {
    if (e.status === "sent") return { text: `Reminder sent to ${who}${e.attempts > 1 ? " after a retry" : ""}`, bad: false };
    return { text: `Reminder to ${who} failed. The next daily run tries again.`, bad: true };
  }
  const about = e.notice ? ABOUT[e.notice] : "";
  if (e.status === "sent") return { text: `${e.toYou ? "You were" : `${who} was`} notified ${about}`, bad: false };
  if (e.status === "failed") return { text: `Couldn't notify ${who} ${about} after ${tries}`, bad: true };
  if (e.attempts === 0) return { text: `Notifying ${who} ${about}`, bad: false };
  return { text: `Couldn't notify ${who} yet, retrying (${tries} so far)`, bad: true };
}
