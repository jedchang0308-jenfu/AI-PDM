// Only a non-authorizing tracking UUID survives reload. No credentials,
// business fields or identity are stored. The server verifies every lookup.
export async function numberingSlot(owner: string, endpoint: string, body: string) {
  const data = new TextEncoder().encode(JSON.stringify([owner, endpoint, body]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return "ai-pdm:numbering-pending:v1:" + Array.from(hash, b => b.toString(16).padStart(2,"0")).join("");
}

export function pendingNumberingKey(slot: string) {
  const key = localStorage.getItem(slot);
  if (key !== null && !/^[a-f0-9-]{36}$/iu.test(key)) throw Error("INVALID_PENDING_KEY");
  return key;
}

export async function reserveNumbering(slot: string, active: () => boolean) {
  const reserve = () => {
    if (!active()) throw Error("PDM_IDENTITY_CHANGED");
    const previous = pendingNumberingKey(slot);
    if (previous) return { key:previous, uncertain:true };
    const key = crypto.randomUUID();
    localStorage.setItem(slot,key);
    return { key, uncertain:false };
  };
  // Serialize the decision only, never hold the lock during a network request.
  return navigator.locks ? navigator.locks.request(slot, reserve) : reserve();
}

export function forgetNumbering(slot: string, key: string) {
  try {
    if (pendingNumberingKey(slot) === key) localStorage.removeItem(slot);
  } catch { /* Retaining a redundant lookup is safe. */ }
}
