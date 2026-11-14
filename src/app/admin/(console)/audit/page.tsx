import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const actionLabels: Record<string, string> = {
  "update.celebria_venues": "تحديث بيانات صالة",
  "insert.celebria_venues": "إضافة صالة",
  "update.celebria_plans": "تحديث خطة",
  "insert.celebria_plans": "إنشاء خطة",
  "delete.celebria_plans": "حذف خطة",
  "update.celebria_subscriptions": "تحديث اشتراك",
  "insert.celebria_subscriptions": "إنشاء اشتراك",
  "update.celebria_venue_features": "تحديث ميزة صالة",
  "insert.celebria_venue_features": "تفعيل تجاوز ميزة",
  "update.celebria_payments": "تحديث دفعة",
  "insert.celebria_payments": "إنشاء دفعة",
};

export default async function AdminAuditPage() {
  const { supabase } = await requireAdmin();
  const [{ data: logs, error: logsError }, { data: admins, error: adminsError }] =
    await Promise.all([
      supabase.from("celebria_admin_audit_log").select("id, admin_id, action, target_type, target_id, metadata, created_at").order("created_at", { ascending: false }).limit(500),
      supabase.from("celebria_admins").select("id, display_name"),
    ]);
  if (logsError || adminsError) {
    throw new Error(`تعذر تحميل سجل التدقيق: ${logsError?.message ?? adminsError?.message}`);
  }
  const adminNames = new Map((admins ?? []).map((admin) => [admin.id, admin.display_name]));
  return (
    <div>
      <h1 className="text-3xl font-bold">سجل التدقيق</h1>
      <p className="mt-1 text-sm text-stone-600">هذا السجل للعرض فقط، ولا يمكن تعديل صفوفه أو حذفها.</p>
      <div className="mt-5 space-y-3">
        {(logs ?? []).map((log) => <Card key={log.id}>
          <div className="flex flex-wrap justify-between gap-2"><strong>{actionLabels[log.action] ?? "إجراء إداري"}</strong><time className="text-sm text-stone-500">{new Date(log.created_at).toLocaleString("ar-SA")}</time></div>
          <p className="mt-2 text-sm">بواسطة: {adminNames.get(log.admin_id) ?? "مسؤول غير معروف"}</p>
          <p className="mt-1 break-all text-xs text-stone-600">الهدف: {log.target_type} · {log.target_id}</p>
        </Card>)}
        {!logs?.length ? <Card><p className="text-center text-stone-500">لا توجد عمليات مسجلة.</p></Card> : null}
      </div>
    </div>
  );
}
