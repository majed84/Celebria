import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/requireAdmin";

export default async function AdminSettingsPage() {
  const { admin } = await requireAdmin();
  return (
    <div>
      <h1 className="text-3xl font-bold">إعدادات المنصة</h1>
      <Card className="mt-5">
        <h2 className="font-bold">حساب المسؤول</h2>
        <p className="mt-2 text-sm text-stone-600">{admin.display_name}</p>
        <p className="mt-4 text-sm leading-7 text-stone-600">
          تُدار مفاتيح الخدمات في إعدادات البيئة على الخادم. لا تتضمن لوحة الإدارة إنشاء حساب مسؤول؛ أضف المسؤولين يدويًا إلى جدول الإدارة عبر أداة آمنة في Supabase.
        </p>
      </Card>
    </div>
  );
}
