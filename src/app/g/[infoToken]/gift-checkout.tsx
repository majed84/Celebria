"use client";

import { useState } from "react";

type GiftCheckoutProps = {
  infoToken: string;
};

export function GiftCheckout({ infoToken }: GiftCheckoutProps) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(formData: FormData) {
    setBusy(true);
    setMessage("");
    const response = await fetch("/api/gifts/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        infoToken,
        amount: Number(formData.get("amount")),
        name: String(formData.get("name") ?? ""),
        email: String(formData.get("email") ?? ""),
      }),
    });
    const result: unknown = await response.json();
    if (
      result &&
      typeof result === "object" &&
      "paymentUrl" in result &&
      typeof result.paymentUrl === "string"
    ) {
      window.location.assign(result.paymentUrl);
      return;
    }
    setBusy(false);
    setMessage(
      result && typeof result === "object" && "error" in result && typeof result.error === "string"
        ? result.error
        : "تعذر إنشاء رابط الدفع. حاول مرة أخرى.",
    );
  }

  return (
    <form action={submit} className="mt-4 grid gap-3">
      <label className="text-sm">اسم المرسل<input name="name" required maxLength={120} className="mt-1 w-full rounded-lg border p-2" /></label>
      <label className="text-sm">البريد الإلكتروني<input name="email" type="email" required className="mt-1 w-full rounded-lg border p-2" /></label>
      <label className="text-sm">قيمة الهدية (ر.س)<input name="amount" type="number" min={1} max={100000} step="0.01" required className="mt-1 w-full rounded-lg border p-2" /></label>
      {message ? <p role="alert" className="text-sm text-red-700">{message}</p> : null}
      <button disabled={busy} className="rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white disabled:opacity-60">
        {busy ? "جارٍ تجهيز رابط الدفع..." : "المتابعة إلى الدفع الآمن"}
      </button>
    </form>
  );
}
