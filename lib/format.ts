import { ConvexError } from "convex/values";

// "2026-12-12" -> "Dec 12". Parsed as UTC so the day never shifts with the viewer's timezone.
export const fmtDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export const fmtTime = (ms: number) =>
  new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// Whole days between an end date and today (UTC), for "3 days overdue".
export const daysLate = (endDate: string) =>
  Math.round((Date.parse(new Date().toISOString().slice(0, 10)) - Date.parse(endDate)) / 864e5);

export const firstName = (name: string) => name.split(" ")[0];

// Convex rule errors carry a message meant for people; anything else is a bug, so stay generic.
export const errorMessage = (e: unknown) =>
  e instanceof ConvexError && typeof e.data === "string" ? e.data : "Something went wrong. Try again.";
