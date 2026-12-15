import { AsyncLocalStorage } from "node:async_hooks";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { PrincipalRequestInput } from "@/lib/jenfu-principal-request-guard";

// No HTTP header can create this binding. Only the authenticated AI adapter
// constructs a native Request and binds it to its own pinned transaction.
const requests = new WeakMap<Request, PrincipalRequestInput>();
const database = new AsyncLocalStorage<AsyncDatabaseClient>();
export function bindAiNativeRequest(request: Request, input: PrincipalRequestInput) {
  requests.set(request, input);
}
export function aiNativeRequestInput(request: Request) { return requests.get(request); }
export function aiNativeDatabase() { return database.getStore(); }
export function withAiNativeDatabase<T>(client: AsyncDatabaseClient, run: () => Promise<T>) {
  return database.run(client, run);
}
