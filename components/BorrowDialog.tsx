"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorMessage, firstName } from "@/lib/format";
import { useToast } from "./Toast";

type Tool = { _id: Id<"tools">; name: string; ownerName: string };

const isoDay = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

// The mock's borrow dialog: native <dialog> and date inputs. Convex re-checks every rule.
export function BorrowDialog({ tool, onClose }: { tool: Tool | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const request = useMutation(api.loans.request);
  const toast = useToast();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (tool) ref.current?.showModal();
    else ref.current?.close();
  }, [tool]);

  const close = () => {
    setError("");
    onClose();
  };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!tool) return;
    const f = new FormData(e.currentTarget);
    const startDate = String(f.get("from")), endDate = String(f.get("to"));
    if (endDate < startDate) return setError("The return date has to be on or after the pick-up date.");
    setBusy(true);
    try {
      await request({ toolId: tool._id, startDate, endDate, note: String(f.get("note") || "") || undefined });
      toast({ title: "Request sent", body: `${firstName(tool.ownerName)} can approve or decline it.` });
      close();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} onClose={close} aria-labelledby="b-title">
      {tool && (
        <form onSubmit={submit} key={tool._id}>
          <h2 id="b-title">Borrow the {tool.name.toLowerCase()}</h2>
          <p className="sub">{firstName(tool.ownerName)} will be asked to approve or decline.</p>
          <div className="dates">
            <div className="field">
              <label htmlFor="b-from">From</label>
              <input type="date" id="b-from" name="from" required min={isoDay(0)} defaultValue={isoDay(1)} />
            </div>
            <div className="field">
              <label htmlFor="b-to">To</label>
              <input type="date" id="b-to" name="to" required min={isoDay(0)} defaultValue={isoDay(3)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="b-note">Note to the owner (optional)</label>
            <textarea id="b-note" name="note" maxLength={200} placeholder="What it's for, when you'd pick it up." />
          </div>
          <p className="error" role="alert">{error}</p>
          <div className="dialog-actions">
            <button type="button" className="btn ghost" onClick={close}>Cancel</button>
            <button className="btn" disabled={busy}>{busy ? "Sending…" : "Send request"}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
