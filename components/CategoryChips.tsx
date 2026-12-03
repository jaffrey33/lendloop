"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { CATEGORIES } from "@/lib/categories";

// Category filter kept in ?category= so a filtered wall can be linked and survives reloads.
export function useCategoryFilter() {
  return useSearchParams().get("category") ?? "all";
}

export function CategoryChips() {
  const filter = useCategoryFilter();
  const router = useRouter();
  return (
    <div className="chips" role="group" aria-label="Filter by category">
      {[{ value: "all", label: "All" }, ...CATEGORIES].map((c) => (
        <button
          key={c.value}
          className="chip"
          aria-pressed={filter === c.value}
          onClick={() => router.replace(c.value === "all" ? "?" : `?category=${c.value}`, { scroll: false })}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}
