import { fmtDate } from "@/lib/format";

type ToolStatus = "available" | "on_loan" | "overdue" | "reserved";
type LoanStatus = "pending" | "approved" | "declined" | "cancelled" | "returned";

// Rubber stamps from the mock: one colour per state.
export function ToolStamp({ status, until, reservedFrom, youAsked }: {
  status: ToolStatus; until: string | null; reservedFrom: string | null; youAsked?: boolean;
}) {
  if (status === "overdue") return <span className="stamp st-overdue">Overdue</span>;
  if (status === "on_loan") return <span className="stamp st-loan">Out until {fmtDate(until!)}</span>;
  if (youAsked) return <span className="stamp st-pending">You asked</span>;
  if (status === "reserved") return <span className="stamp st-pending">Booked from {fmtDate(reservedFrom!)}</span>;
  return <span className="stamp st-available">On the wall</span>;
}

const LOAN: Record<LoanStatus, [string, string]> = {
  pending: ["Waiting on owner", "st-pending"],
  approved: ["Approved", "st-available"],
  declined: ["Declined", "st-declined"],
  cancelled: ["Cancelled", "st-declined"],
  returned: ["Returned", "st-returned"],
};

export function LoanStamp({ status, overdue }: { status: LoanStatus; overdue?: boolean }) {
  if (overdue) return <span className="stamp st-overdue">Overdue</span>;
  const [label, cls] = LOAN[status];
  return <span className={`stamp ${cls}`}>{label}</span>;
}
