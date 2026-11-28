"use server";

import { redirect } from "next/navigation";
import { createDatabaseClient } from "@/lib/db/client";

export async function adminSignOut() {
  const db = await createDatabaseClient();
  const { error } = await db.auth.signOut();
  if (error) {
    throw new Error(`تعذر تسجيل الخروج: ${error.message}`);
  }
  redirect("/admin/login");
}
