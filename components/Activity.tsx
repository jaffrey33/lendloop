import { eventText } from "@/lib/activity";
import { fmtTime } from "@/lib/format";

// The one line of automation under a request card: its most recent event.
export function Activity({ event }: { event: (Parameters<typeof eventText>[0] & { at: number }) | null }) {
  if (!event) return null;
  const { text, bad } = eventText(event);
  return <p className={`activity${bad ? " warn" : ""}`}>{text}, {fmtTime(event.at)}</p>;
}
