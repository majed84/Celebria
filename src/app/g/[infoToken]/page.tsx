import { notFound } from "next/navigation";
import { z } from "zod";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { sendCongratulations } from "./actions";
import { GiftCheckout } from "./gift-checkout";

type Invitation = {
  guest_name: string;
  groom_name: string | null;
  venue_name: string;
  event_date: string;
  start_time: string;
  end_time: string;
  invitation_message: string | null;
  invitation_design: string;
  location_lat: number | null;
  location_lng: number | null;
  gifts_enabled: boolean;
};

type GuestInfoProps = {
  params: Promise<{ infoToken: string }>;
  searchParams: Promise<{ error?: string; sent?: string }>;
};

export default async function GuestInfoPage({ params, searchParams }: GuestInfoProps) {
  const [{ infoToken }, query] = await Promise.all([params, searchParams]);
  const token = z.string().uuid().safeParse(infoToken);
  if (!token.success) {
    notFound();
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("celebria_guest_invitation", {
    p_info_token: token.data,
  });
  if (error) {
    throw new Error(`تعذر تحميل بطاقة الدعوة: ${error.message}`);
  }
  const invitation = (data?.[0] as Invitation | undefined) ?? undefined;
  if (!invitation) {
    notFound();
  }
  const mapUrl =
    invitation.location_lat !== null && invitation.location_lng !== null
      ? `https://maps.google.com/?q=${invitation.location_lat},${invitation.location_lng}`
      : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl items-center px-5 py-10">
      <Card className="w-full overflow-hidden">
        <div className={`rounded-xl p-8 text-center ${invitation.invitation_design === "floral" ? "bg-pink-50" : invitation.invitation_design === "modern" ? "bg-stone-100" : "bg-brand-50"}`}>
          <p className="text-sm font-bold text-brand-600">دعوة زفاف</p>
          <h1 className="mt-3 text-3xl font-bold">أهلًا {invitation.guest_name}</h1>
          <p className="mt-3 text-lg leading-8">
            يسرّ {invitation.groom_name ?? "العريس"} دعوتكم لمشاركته فرحته.
          </p>
          {invitation.invitation_message ? <p className="mt-4 leading-7">{invitation.invitation_message}</p> : null}
        </div>
        <div className="mt-6 grid gap-3 text-center sm:grid-cols-2">
          <p className="rounded-xl bg-stone-50 p-4"><span className="block text-sm text-stone-500">الصالة</span><strong>{invitation.venue_name}</strong></p>
          <p className="rounded-xl bg-stone-50 p-4"><span className="block text-sm text-stone-500">التاريخ</span><strong>{invitation.event_date}</strong></p>
          <p className="rounded-xl bg-stone-50 p-4"><span className="block text-sm text-stone-500">الوقت</span><strong>{invitation.start_time.slice(0, 5)}–{invitation.end_time.slice(0, 5)}</strong></p>
          {mapUrl ? <a href={mapUrl} target="_blank" rel="noreferrer" className="rounded-xl border border-brand-200 p-4 font-semibold text-brand-700">عرض موقع الصالة على الخريطة</a> : <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-500">لم يحدد موقع الصالة بعد.</p>}
        </div>
        {invitation.gifts_enabled ? (
          <section className="mt-7 border-t pt-6">
            <h2 className="text-xl font-bold">إرسال هدية أو نقوط</h2>
            <p className="mt-1 text-sm text-stone-600">سيتم تحويلك إلى صفحة دفع آمنة. لا تُدخل بيانات بطاقتك هنا.</p>
            <GiftCheckout infoToken={token.data} />
          </section>
        ) : null}
        <section className="mt-7 border-t pt-6">
          <h2 className="text-xl font-bold">اكتب تهنئتك</h2>
          {query.error ? <p role="alert" className="mt-2 text-sm text-red-700">تعذر إرسال التهنئة. تحقق من النص وحاول مجددًا.</p> : null}
          {query.sent ? <p className="mt-2 text-sm text-emerald-700">شكرًا لك، وصلت تهنئتك.</p> : null}
          <form action={sendCongratulations.bind(null, token.data)} className="mt-3 grid gap-3">
            <textarea name="text" required minLength={1} maxLength={2000} rows={4} placeholder="اكتب تهنئتك هنا" className="rounded-lg border p-3" />
            <button className="justify-self-start rounded-lg border px-4 py-2 font-semibold">إرسال التهنئة</button>
          </form>
        </section>
      </Card>
    </main>
  );
}
