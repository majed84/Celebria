"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type AdminFormField = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "select" | "json";
  required?: boolean;
  options?: { label: string; value: string }[];
  initialValue?: string | number;
};

type AdminActionFormProps = {
  endpoint: string;
  method?: "POST" | "PATCH" | "DELETE";
  fields: AdminFormField[];
  submitLabel: string;
  staticValues?: Record<string, string | number | boolean>;
};

export function AdminActionForm({
  endpoint,
  method = "POST",
  fields,
  submitLabel,
  staticValues = {},
}: AdminActionFormProps) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(formData: FormData) {
    setBusy(true);
    setMessage("");
    const body: Record<string, string | number | unknown> = { ...staticValues };
    for (const field of fields) {
      const value = String(formData.get(field.name) ?? "");
      if (field.type === "number") {
        body[field.name] = Number(value);
      } else if (field.type === "json") {
        try {
          body[field.name] = JSON.parse(value) as unknown;
        } catch {
          setMessage(`صيغة ${field.label} غير صالحة.`);
          setBusy(false);
          return;
        }
      } else {
        body[field.name] = value;
      }
    }

    const response = await fetch(endpoint, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const result: unknown = await response.json();
    if (!response.ok) {
      setMessage(
        result && typeof result === "object" && "error" in result && typeof result.error === "string"
          ? result.error
          : "تعذر تنفيذ العملية.",
      );
      setBusy(false);
      return;
    }
    setMessage("تم حفظ التغييرات.");
    setBusy(false);
    router.refresh();
  }

  return (
    <form action={submit} className="space-y-3">
      {fields.map((field) => (
        <label key={field.name} className="block text-sm font-medium">
          {field.label}
          {field.type === "select" ? (
            <select name={field.name} required={field.required} defaultValue={String(field.initialValue ?? "")} className="mt-1 w-full rounded-lg border p-2">
              {(field.options ?? []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          ) : field.type === "json" ? (
            <textarea name={field.name} required={field.required} defaultValue={String(field.initialValue ?? "{}")} rows={5} className="mt-1 w-full rounded-lg border p-2 font-mono text-xs" />
          ) : (
            <input name={field.name} type={field.type ?? "text"} required={field.required} defaultValue={String(field.initialValue ?? "")} className="mt-1 w-full rounded-lg border p-2" />
          )}
        </label>
      ))}
      {message ? <p role="status" className="text-sm text-stone-700">{message}</p> : null}
      <button disabled={busy} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? "جارٍ الحفظ..." : submitLabel}
      </button>
    </form>
  );
}
