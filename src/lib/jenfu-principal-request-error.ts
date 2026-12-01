export class JenfuPrincipalRequestError extends Error {
  constructor(readonly code: "auth_session_invalid" | "auth_epoch_stale" | "principal_dependency_unavailable") {
    super(code);
  }
}
