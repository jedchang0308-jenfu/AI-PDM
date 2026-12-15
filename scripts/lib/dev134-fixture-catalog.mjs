// Admission of a fixture producer's already-transferred placeholder only.
// This helper never transfers ownership, renames or drops a shared object.
export const fixtureCatalogPlaceholderSha256 = 'e19e09e08ee049a5f32b587a47d493687e51c97bd4e675501e137a8b3a4e1a9e'
export function assertOwnedFixtureCatalog(schemaOwner, objects) {
  const view = objects?.[0]
  if (schemaOwner !== 'jenfu_ai_pdm_migrator' || objects?.length !== 1
    || view.relname !== 'v_application_role_catalog_v1' || view.relkind !== 'v'
    || view.owner !== 'jenfu_ai_pdm_migrator' || view.definition_sha256 !== fixtureCatalogPlaceholderSha256) {
    throw Error('DEV134_OWNED_CATALOG_PLACEHOLDER_MISMATCH')
  }
}
