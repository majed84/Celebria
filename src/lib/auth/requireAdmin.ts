import { redirect } from "next/navigation";
import { createDatabaseClient } from "@/lib/db/client";

export async function requireAdmin() {
  const db = await createDatabaseClient();
  const {
    data: { user },
    error: authError,
  } = await db.auth.getUser();

  if (authError || !user) {
    redirect("/admin/login");
  }

  const { data: admin, error } = await db
    .from("celebria_admins")
    .select("id, display_name")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error(`تعذر التحقق من صلاحيات الإدارة: ${error.message}`);
  }
  if (!admin) {
    redirect("/admin/login");
  }

  return { db, user, admin };
}

export async function requireAdminApi() {
  const db = await createDatabaseClient();
  const {
    data: { user },
    error: authError,
  } = await db.auth.getUser();
  if (authError || !user) {
    return { error: "يلزم تسجيل الدخول كمسؤول.", status: 401 as const };
  }

  const { data: admin, error } = await db
    .from("celebria_admins")
    .select("id, display_name")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    throw new Error(`تعذر التحقق من صلاحيات الإدارة: ${error.message}`);
  }
  if (!admin) {
    return { error: "غير مصرح.", status: 403 as const };
  }
  return { db, user, admin };
}
