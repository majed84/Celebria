"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function scannerLogin(formData: FormData) {
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ phone, password });
  if (error) {
    redirect("/scanner?error=login");
  }
  redirect("/scanner");
}
