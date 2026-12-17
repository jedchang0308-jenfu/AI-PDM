import { IndependentBomWorkbench } from "@/components/independent-bom-workbench";

export default async function AssemblyBomsPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  return <IndependentBomWorkbench initialQuery={typeof q === "string" ? q : ""} />;
}
