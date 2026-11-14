import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin/login");
  }

  const { data: admin, error } = await supabase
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

  return { supabase, user, admin };
}

export async function requireAdminApi() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { error: "يلزم تسجيل الدخول كمسؤول.", status: 401 as const };
  }

  const { data: admin, error } = await supabase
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
  return { supabase, user, admin };
}
