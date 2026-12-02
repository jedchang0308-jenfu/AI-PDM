import { CanonicalNumberingCreateForm } from "@/components/canonical-numbering-create-form";
import { resolveCreateGoal, safeCreateReturnTo } from "@/lib/canonical-numbering-create-contract";

function safeFrom(value: string | undefined): "drawing" | "part" | "search" {
  return value === "drawing" || value === "part" ? value : "search";
}

export default async function NumberingCreatePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const value = (input: string | string[] | undefined) => Array.isArray(input) ? input[0] : input;
  const initialRoot = value(params.root)?.trim() || "";
  const from = safeFrom(value(params.from));
  const goal = resolveCreateGoal(value(params.goal), from);
  return <CanonicalNumberingCreateForm key={`${goal}:${initialRoot}`} initialGoal={goal} initialFrom={from} initialRoot={initialRoot} returnTo={safeCreateReturnTo(value(params.returnTo))} />;
}
