import { adminLogin } from "./actions";

type LoginPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function AdminLoginPage({ searchParams }: LoginPageProps) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-50 px-5">
      <section className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-bold text-brand-600">Celebria</p>
        <h1 className="mt-2 text-2xl font-bold">دخول الإدارة العليا</h1>
        <p className="mt-2 text-sm text-stone-600">هذه الصفحة مخصصة لمسؤولي المنصة.</p>
        {error ? (
          <p role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور وصلاحية الحساب.
          </p>
        ) : null}
        <form action={adminLogin} className="mt-6 space-y-4">
          <label className="block text-sm font-medium">
            البريد الإلكتروني
            <input
              name="email"
              type="email"
              autoComplete="username"
              required
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          </label>
          <label className="block text-sm font-medium">
            كلمة المرور
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          </label>
          <button
            type="submit"
            className="w-full rounded-lg bg-brand-600 px-4 py-2.5 font-semibold text-white hover:bg-brand-700"
          >
            تسجيل الدخول
          </button>
        </form>
      </section>
    </main>
  );
}
