import Link from "next/link";
import { AssemblyBomWorkspace } from "@/components/assembly-bom-workspace";
import { IndependentBomWorkspace } from "@/components/independent-bom-workspace";
import { safeCreateReturnTo } from "@/lib/canonical-numbering-create-contract";

export default async function AssemblyBomWorkspacePage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const value = (key: string) => typeof query[key] === "string" ? query[key] as string : "";
  const bomId = value("bomId"), kind = value("kind"), id = value("id");
  const returnTo = safeCreateReturnTo(value("returnTo")) || "/numbering/assembly-boms";
  const invalid = <p role="alert">用料 BOM 連結不完整，請從<Link href="/numbering/assembly-boms">用料 BOM 清單</Link>重新選擇。</p>;
  // An incomplete historical link must never fall back to the current editable work.
  if (query.bomId !== undefined) {
    if (!bomId || query.packageId !== undefined) return invalid;
    if (query.kind === undefined && query.id === undefined) return <IndependentBomWorkspace bomId={bomId} returnTo={returnTo} />;
    if (!id || (kind !== "work" && kind !== "revision" && kind !== "review")) return invalid;
    return <IndependentBomWorkspace bomId={bomId} returnTo={returnTo} selector={{ kind, id }} />;
  }
  if (!value("packageId") || Array.isArray(query.configuration) || query.kind !== undefined || query.id !== undefined) return invalid;
  return <AssemblyBomWorkspace packageId={value("packageId")} initialConfiguration={value("configuration")} returnTo={returnTo} />;
}
