// DEV-134 qualified these immutable paths before main reserved ledger slots 112–115.
export function migrationNumber(sourcePath) {
  if (sourcePath === 'db/postgres/112_dev134_ai_app_sessions.sql') return '116'
  if (sourcePath === 'db/postgres/113_dev134_native_catalog_consumer_acl.sql') return '117'
  return /^db\/postgres\/(\d{3})_[a-z0-9_]+\.sql$/u.exec(sourcePath)?.[1]
}
