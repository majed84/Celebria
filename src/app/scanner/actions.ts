"use server";

import { redirect } from "next/navigation";
import { createDatabaseClient } from "@/lib/db/client";

export async function scannerLogin(formData: FormData) {
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const db = await createDatabaseClient();
  const { error } = await db.auth.signInWithPassword({ phone, password });
  if (error) {
    redirect("/scanner?error=login");
  }
  redirect("/scanner");
}
