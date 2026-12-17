// The provider refs remain pinned across the ProJED to ProJet rename.
export const PROJET_PROTECTED_TARGETS = [
  { name: "ProJED", ref: "knodlkxqpcqyrtgwpdst" },
  { name: "ProJED_TEST", ref: "fhisnnufoeulxqrchldf" }
];

export function protectedProjectName(value) {
  const name = String(value ?? "").trim().toLowerCase().replace(/[- ]/g, "_");
  const match = /^(?:projed|projet)(?:_(test|prod|production))?$/.exec(name);
  if (!match) return undefined;
  return PROJET_PROTECTED_TARGETS[match[1] === "test" ? 1 : 0];
}
