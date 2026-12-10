import { AssemblyBomWorkspace } from "@/components/assembly-bom-workspace";

export default async function AssemblyBomWorkspacePage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const value = (key: string) => typeof query[key] === "string" ? query[key] as string : "";
  return <AssemblyBomWorkspace workId={value("workId")} packageId={value("packageId")}
    initialConfiguration={value("configuration")} focusAttention={value("focus") === "attention"}
    returnTo={value("returnTo")} initialSelected={value("node")} createdPart={value("createdPart")} createdPartCode={value("createdPartCode")}/>;
}
