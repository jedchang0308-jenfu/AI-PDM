"use client";
import { useEffect, useState } from "react";
import { observeService } from "@/lib/pdm-service-status";

export function PdmServiceNotice() {
  const [message, show] = useState("");
  useEffect(() => observeService(show), []);
  return message ? <div className="canonical-note" role="status">{message}
    <button type="button" onClick={() => window.dispatchEvent(new Event("pdm-service-check"))}>立即重試</button>
  </div> : null;
}
