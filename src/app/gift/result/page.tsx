import Link from "next/link";
import { Card } from "@/components/ui/card";

type GiftResultProps = {
  searchParams: Promise<{ status?: string }>;
};

export default async function GiftResultPage({ searchParams }: GiftResultProps) {
  const { status } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <Card className="max-w-lg text-center">
        <h1 className="text-2xl font-bold">{status === "failed" ? "لم تكتمل عملية الدفع" : "جارٍ التحقق من الدفع"}</h1>
        <p className="mt-3 leading-7 text-stone-600">
          {status === "failed" ? "يمكنك العودة إلى بطاقة الدعوة والمحاولة مرة أخرى." : "ستظهر الهدية بعد تأكيد مزود الدفع للعملية."}
        </p>
        <Link href="/" className="mt-5 inline-block text-brand-700 underline">العودة إلى الصفحة الرئيسية</Link>
      </Card>
    </main>
  );
}
