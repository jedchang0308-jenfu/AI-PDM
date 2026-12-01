export function nestedErrorMessage(body: unknown, fallback: string) {
  const error = body && typeof body === "object" && "error" in body ? body.error : null;
  return error && typeof error === "object" && "message" in error && typeof error.message === "string"
    ? error.message
    : fallback;
}

export function errorMessage(body: unknown, fallback: string) {
  if (typeof (body as { message?: unknown } | null)?.message === "string" && String((body as { message: string }).message).trim()) return String((body as { message: string }).message).trim();
  if (typeof (body as { error?: unknown } | null)?.error === "string" && String((body as { error: string }).error).trim()) return String((body as { error: string }).error).trim();
  return nestedErrorMessage(body, "").trim() || fallback;
}

export async function readJson(response: Response) {
  try { return await response.json() as unknown; }
  catch { return null; }
}
