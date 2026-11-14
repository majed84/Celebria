import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-20">
      <p className="mb-3 text-sm font-bold text-brand-600">Celebria</p>
      <h1 className="max-w-3xl text-4xl font-bold leading-tight md:text-6xl">
        إدارة صالة أفراحك، من الحجز حتى آخر تهنئة.
      </h1>
      <p className="mt-6 max-w-2xl text-lg leading-8 text-stone-600">
        منصة عربية موحدة للحجوزات، ودعوات الضيوف، وتسجيل الحضور، والتقارير.
      </p>
      <div className="mt-9 flex flex-wrap gap-3">
        <Link
          href="/owner"
          className="rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white hover:bg-brand-700"
        >
          ابدأ إدارة صالتك
        </Link>
        <Link
          href="/admin/login"
          className="rounded-xl border border-stone-300 px-6 py-3 font-semibold hover:bg-stone-50"
        >
          دخول الإدارة
        </Link>
      </div>
    </main>
  );
}
