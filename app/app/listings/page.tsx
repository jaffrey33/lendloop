"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, categoryIcon, categoryLabel } from "@/lib/categories";
import { errorMessage } from "@/lib/format";
import { ToolIcon } from "@/components/ToolIcon";
import { ToolStamp } from "@/components/Stamp";
import { useToast } from "@/components/Toast";

type Tool = FunctionReturnType<typeof api.tools.listForMembers>[number];

const CONDITIONS = [
  { value: "like_new", label: "Like new" },
  { value: "good", label: "Good" },
  { value: "well_used", label: "Well used" },
] as const;

function ToolForm({ editing, onDone }: { editing: Tool | null; onDone: () => void }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const toast = useToast();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const fields = {
      name: String(f.get("name")),
      category: f.get("category") as Tool["category"],
      condition: f.get("condition") as Tool["condition"],
      description: String(f.get("description")),
    };
    if (!fields.name.trim()) return setError("Give the tool a name so neighbors can find it.");
    setBusy(true);
    try {
      if (editing) await update({ toolId: editing._id, ...fields });
      else await create(fields);
      toast({ title: editing ? "Saved" : "Added to the wall", body: `${fields.name.trim()} is visible to your neighbors.` });
      setError("");
      form.reset();
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    // key remounts the form so defaults follow the tool being edited.
    <form className="panel" onSubmit={submit} noValidate key={editing?._id ?? "new"}>
      <h2>{editing ? `Edit ${editing.name}` : "List a tool"}</h2>
      <div className="field">
        <label htmlFor="lf-name">Name</label>
        <input id="lf-name" name="name" required maxLength={60} placeholder="e.g. Tile cutter" defaultValue={editing?.name} />
      </div>
      <div className="field">
        <label htmlFor="lf-cat">Category</label>
        <select id="lf-cat" name="category" defaultValue={editing?.category ?? "power_tools"}>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="lf-cond">Condition</label>
        <select id="lf-cond" name="condition" defaultValue={editing?.condition ?? "good"}>
          {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="lf-desc">Short description</label>
        <textarea id="lf-desc" name="description" maxLength={280} defaultValue={editing?.description}
          placeholder="What's included, anything to know before using it." aria-describedby="lf-hint" />
        <p className="hint" id="lf-hint">Up to 280 characters.</p>
      </div>
      <p className="error" role="alert">{error}</p>
      <div className="dialog-actions" style={{ justifyContent: "flex-start", marginTop: 0 }}>
        <button className="btn" disabled={busy}>{editing ? "Save changes" : "Add to the wall"}</button>
        {editing && <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>}
      </div>
    </form>
  );
}

export default function ListingsPage() {
  const tools = useQuery(api.tools.listForMembers);
  const remove = useMutation(api.tools.remove);
  const toast = useToast();
  const [editing, setEditing] = useState<Tool | null>(null);
  const mine = (tools ?? []).filter((t) => t.isMine);

  async function del(t: Tool) {
    if (!confirm(`Remove ${t.name} from the wall? Pending requests for it will be cancelled.`)) return;
    try {
      await remove({ toolId: t._id });
      if (editing?._id === t._id) setEditing(null);
      toast({ title: "Deleted", body: `${t.name} is off the wall.` });
    } catch (err) {
      toast({ title: "Couldn't delete", body: errorMessage(err), warn: true });
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My listings</h1>
          <p>Tools you&apos;ve hung on the wall. Only you (and admins) can change them.</p>
        </div>
      </div>
      <div className="split">
        <ToolForm editing={editing} onDone={() => setEditing(null)} />
        <div className="panel">
          <h2>On the wall</h2>
          <ul className="rows">
            {tools === undefined ? (
              <li className="empty loading" aria-busy="true">Loading…</li>
            ) : mine.length === 0 ? (
              <li className="empty">Nothing listed yet. Add your first tool on the left.</li>
            ) : (
              mine.map((t) => {
                const lent = t.status !== "available";
                return (
                  <li className="row" key={t._id}>
                    <ToolIcon name={categoryIcon(t.category)} />
                    <div>
                      <h3>{t.name}</h3>
                      <p className="sub">{categoryLabel(t.category)}</p>
                    </div>
                    <div className="actions">
                      <ToolStamp {...t} youAsked={false} />
                      <button className="btn small ghost" onClick={() => setEditing(t)}>Edit</button>
                      <button className="btn small danger" onClick={() => del(t)} disabled={lent}
                        title={lent ? "Can't delete while it's lent out or booked" : undefined}>
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      </div>
    </>
  );
}
