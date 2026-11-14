import Link from "next/link";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { adminSignOut } from "./actions";

const links = [
  ["لوحة القيادة", "/admin"],
  ["الصالات", "/admin/venues"],
  ["الاشتراكات", "/admin/subscriptions"],
  ["الخطط", "/admin/plans"],
  ["المزايا", "/admin/features"],
  ["المدفوعات", "/admin/payments"],
  ["سجل التدقيق", "/admin/audit"],
  ["الإعدادات", "/admin/settings"],
] as const;

export default async function AdminConsoleLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { admin } = await requireAdmin();
  return (
    <div className="min-h-screen bg-stone-50 md:grid md:grid-cols-[230px_1fr]">
      <aside className="border-b border-stone-200 bg-white p-5 md:min-h-screen md:border-b-0 md:border-l">
        <Link href="/admin" className="text-xl font-bold text-brand-700">Celebria</Link>
        <p className="mt-1 text-xs text-stone-500">منصة الإدارة العليا</p>
        <p className="mt-5 text-sm font-semibold">{admin.display_name}</p>
        <nav className="mt-5 flex gap-2 overflow-auto md:flex-col">
          {links.map(([label, href]) => (
            <Link key={href} href={href} className="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-brand-50 hover:text-brand-700">{label}</Link>
          ))}
        </nav>
        <form action={adminSignOut} className="mt-5">
          <button className="rounded-lg border px-3 py-2 text-sm">تسجيل الخروج</button>
        </form>
      </aside>
      <div className="min-w-0 p-5 md:p-8">{children}</div>
    </div>
  );
}
