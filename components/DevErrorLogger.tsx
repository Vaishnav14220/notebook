"use client";

import { useEffect } from "react";

export function DevErrorLogger() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      // This helps pinpoint opaque console errors like "Invalid or unexpected token".
      // Keep this dev-only (mounted conditionally from layout).
      // eslint-disable-next-line no-console
      console.error("[DevError]", {
        message: event.message,
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        error: event.error,
      });
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason: any = event.reason;
      // eslint-disable-next-line no-console
      console.error("[DevUnhandledRejection]", {
        message: typeof reason?.message === "string" ? reason.message : String(reason),
        reason,
      });
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, []);

  return null;
}

