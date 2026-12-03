import type { Doc } from "@/convex/_generated/dataModel";

type Category = Doc<"tools">["category"];

export const CATEGORIES: { value: Category; label: string; icon: string }[] = [
  { value: "power_tools", label: "Power tools", icon: "drill" },
  { value: "hand_tools", label: "Hand tools", icon: "hammer" },
  { value: "garden", label: "Garden", icon: "spade" },
  { value: "kitchen", label: "Kitchen", icon: "roller" },
  { value: "camping", label: "Camping", icon: "lantern" },
];

export const categoryLabel = (c: Category) => CATEGORIES.find((x) => x.value === c)!.label;
export const categoryIcon = (c: Category) => CATEGORIES.find((x) => x.value === c)!.icon;
