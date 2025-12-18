"use client";

import { useEffect } from "react";

function isChunkLoadError(reason: unknown): boolean {
  const message =
    typeof (reason as any)?.message === "string"
      ? (reason as any).message
      : typeof reason === "string"
        ? reason
        : "";

  return (
    message.includes("ChunkLoadError") ||
    message.includes("Loading chunk") ||
    message.includes("failed to fetch dynamically imported module") ||
    message.includes("Importing a module script failed")
  );
}

export function ChunkLoadRecovery() {
  useEffect(() => {
    // Avoid infinite reload loops: at most 1 reload per 10s per tab.
    const key = "__hyperbooklm_chunk_reload_ts";
    const canReloadNow = () => {
      try {
        const last = Number(sessionStorage.getItem(key) || "0");
        const now = Date.now();
        if (Number.isFinite(last) && now - last < 10_000) return false;
        sessionStorage.setItem(key, String(now));
        return true;
      } catch {
        return true;
      }
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (!isChunkLoadError(event.reason)) return;
      if (!canReloadNow()) return;
      window.location.reload();
    };

    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => window.removeEventListener("unhandledrejection", onUnhandledRejection);
  }, []);

  return null;
}

