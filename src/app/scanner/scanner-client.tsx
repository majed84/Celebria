"use client";

import { useEffect, useState } from "react";

type ScanResult = {
  status: "accepted" | "unknown" | "expired" | "used";
  guestName?: string;
  scannedAt?: string;
};

function extractToken(value: string) {
  try {
    const url = new URL(value);
    const token = url.searchParams.get("token");
    return token ?? value;
  } catch {
    return value;
  }
}

export function ScannerClient() {
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let scanner: import("html5-qrcode").Html5QrcodeScanner | undefined;
    let mounted = true;
    void import("html5-qrcode").then(({ Html5QrcodeScanner }) => {
      if (!mounted) return;
      scanner = new Html5QrcodeScanner(
        "celebria-qr-scanner",
        { fps: 10, qrbox: { width: 240, height: 240 } },
        false,
      );
      scanner.render(
        async (decodedText) => {
          if (!mounted) return;
          scanner?.pause(true);
          setError("");
          const response = await fetch("/api/scanner/redeem", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ token: extractToken(decodedText) }),
          });
          const body: unknown = await response.json();
          if (!response.ok || !body || typeof body !== "object" || !("status" in body)) {
            setError(
              body && typeof body === "object" && "error" in body && typeof body.error === "string"
                ? body.error
                : "تعذر التحقق من الرمز.",
            );
            scanner?.resume();
            return;
          }
          setResult(body as ScanResult);
          window.setTimeout(() => {
            if (mounted) scanner?.resume();
          }, 3000);
        },
        () => undefined,
      );
    });
    return () => {
      mounted = false;
      if (scanner) void scanner.clear();
    };
  }, []);

  const message = result?.status === "accepted"
    ? `تم تسجيل الدخول — ${result.guestName ?? "الضيف"}، ${result.scannedAt ? new Date(result.scannedAt).toLocaleTimeString("ar-SA") : ""}`
    : result?.status === "expired" || result?.status === "used"
      ? "منتهي الصلاحية أو سبق استخدامه"
      : result?.status === "unknown"
        ? "رمز غير معروف"
        : "";

  return (
    <div>
      <div id="celebria-qr-scanner" className="overflow-hidden rounded-xl" />
      {message ? <p role="status" className={`mt-4 rounded-lg p-3 font-semibold ${result?.status === "accepted" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{message}</p> : null}
      {error ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-700">{error}</p> : null}
    </div>
  );
}
