import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { scannerLogin } from "./actions";
import { ScannerClient } from "./scanner-client";

type ScannerPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function ScannerPage({ searchParams }: ScannerPageProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-12">
        <Card className="w-full max-w-md">
          <h1 className="text-2xl font-bold">دخول موظف الاستقبال</h1>
          {params.error ? <p role="alert" className="mt-3 text-sm text-red-700">تعذر تسجيل الدخول.</p> : null}
          <form action={scannerLogin} className="mt-5 grid gap-3">
            <label className="text-sm">رقم الجوال<input name="phone" type="tel" required placeholder="+966..." className="mt-1 w-full rounded-lg border p-2.5" /></label>
            <label className="text-sm">كلمة المرور<input name="password" type="password" required className="mt-1 w-full rounded-lg border p-2.5" /></label>
            <button className="rounded-lg bg-brand-600 p-2.5 font-semibold text-white">تسجيل الدخول</button>
          </form>
        </Card>
      </main>
    );
  }
  const { data: role, error } = await supabase.rpc("get_my_role");
  if (error) {
    throw new Error(`تعذر التحقق من دور المستخدم: ${error.message}`);
  }
  if (role !== "scanner") {
    redirect("/");
  }

  return (
    <main className="mx-auto max-w-xl px-5 py-8">
      <h1 className="text-2xl font-bold">مسح رمز دخول الضيوف</h1>
      <p className="mt-2 text-sm text-stone-600">يُقبل الرمز خلال وقت الحفل فقط ولمرة واحدة.</p>
      <Card className="mt-5"><ScannerClient /></Card>
    </main>
  );
}
