"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IndependentBomAssemblyEntry } from "@/components/independent-bom-assembly-entry";
import { safeCreateReturnTo } from "@/lib/canonical-numbering-create-contract";

export function AssemblyBomWorkspace({ packageId, initialConfiguration, returnTo }: {
  packageId: string; initialConfiguration: string; returnTo: string;
}) {
  const [configuration, setConfiguration] = useState(initialConfiguration);
  const router = useRouter();
  return <IndependentBomAssemblyEntry packageId={packageId} configuration={configuration} configurations={[]}
    onConfigurationChange={setConfiguration} onBack={() => router.push(safeCreateReturnTo(returnTo) || "/numbering/assembly-boms")} />;
}
