"use server";

import { redirect } from "next/navigation";
import { createDatabaseClient } from "@/lib/db/client";

export async function adminLogin(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) {
    redirect("/admin/login?error=missing");
  }

  const db = await createDatabaseClient();
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) {
    redirect("/admin/login?error=invalid");
  }
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    redirect("/admin/login?error=invalid");
  }
  const { data: admin, error: adminError } = await db
    .from("celebria_admins")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (adminError || !admin) {
    await db.auth.signOut();
    redirect("/admin/login?error=invalid");
  }
  redirect("/admin");
}
