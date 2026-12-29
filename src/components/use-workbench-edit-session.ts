"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WorkbenchEditClient, initialWorkbenchEditState } from "@/lib/workbench-edit-client";
import { WORKBENCH_EDIT_HEARTBEAT_MS, type WorkbenchEditKind } from "@/lib/workbench-edit-contract";

export function useWorkbenchEditSession(kind: WorkbenchEditKind, workId: string | null, requestEdit = false) {
  const client = useRef<WorkbenchEditClient | null>(null);
  const [state, setState] = useState(initialWorkbenchEditState);
  useEffect(() => {
    setState(initialWorkbenchEditState);
    if (!workId) return;
    const session = new WorkbenchEditClient(kind, workId); client.current = session;
    const unsubscribe = session.subscribe(setState);
    void session.poll().then(ok => { if (ok && requestEdit && session.snapshot().status?.editable) void session.acquire(); });
    const heartbeat = () => {
      if (kind !== "drawing" || session.snapshot().phase === "editing") void session.poll();
    };
    const timer = window.setInterval(heartbeat, WORKBENCH_EDIT_HEARTBEAT_MS);
    const check = () => { if (document.visibilityState !== "hidden") heartbeat(); };
    const offline = () => session.lose();
    // A document navigation can discard React before its unmount cleanup runs.
    const leavingPage = () => { void session.release(); };
    window.addEventListener("pagehide", leavingPage);
    window.addEventListener("online", check); window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("pagehide", leavingPage);
      unsubscribe(); window.clearInterval(timer); window.removeEventListener("online", check); window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", check); session.dispose();
      if (client.current === session) client.current = null;
    };
  }, [kind, workId, requestEdit]);
  return { ...state, canEdit: state.phase === "editing", acquire: useCallback(() => client.current?.acquire() ?? Promise.resolve(false), []),
    release: useCallback(() => client.current?.release() ?? Promise.resolve(true), []),
    headers: useCallback(() => client.current?.headers() ?? {}, []),
    lose: useCallback((message?: string) => client.current?.lose(message), []) };
}
