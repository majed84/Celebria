import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const checkoutSchema = z.object({
  infoToken: z.string().uuid(),
  amount: z.number().min(1).max(100000),
  name: z.string().trim().min(2).max(120),
  email: z.string().email(),
});

const gatewayResponseSchema = z.object({
  IsSuccess: z.boolean(),
  Data: z.object({
    InvoiceId: z.union([z.string(), z.number()]),
    InvoiceURL: z.string().url(),
  }).optional(),
  Message: z.string().optional(),
});

export async function POST(request: Request) {
  const body: unknown = await request.json();
  const input = checkoutSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json({ error: "تحقق من قيمة الهدية وبيانات المرسل." }, { status: 400 });
  }
  const apiKey = process.env.MYFATOORAH_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "بوابة الدفع غير مهيأة حاليًا." }, { status: 503 });
  }

  const supabase = await createClient();
  const { data: invitationRows, error: invitationError } = await supabase.rpc(
    "celebria_guest_invitation",
    { p_info_token: input.data.infoToken },
  );
  if (invitationError) {
    throw new Error(`تعذر التحقق من الدعوة: ${invitationError.message}`);
  }
  const invitation = (invitationRows?.[0] as { gifts_enabled?: boolean } | undefined) ?? undefined;
  if (!invitation || invitation.gifts_enabled !== true) {
    return NextResponse.json({ error: "ميزة استقبال الهدايا غير متاحة لهذه الصالة." }, { status: 403 });
  }

  const { data: gifts, error: giftError } = await supabase.rpc("celebria_create_gift", {
    p_info_token: input.data.infoToken,
    p_amount: input.data.amount,
    p_message: null,
  });
  if (giftError) {
    return NextResponse.json({ error: "تعذر إنشاء عملية الهدية. حاول مرة أخرى." }, { status: 400 });
  }
  const gift = (gifts?.[0] as { gift_id: string; booking_id: string } | undefined) ?? undefined;
  if (!gift) {
    throw new Error("لم تُرجع قاعدة البيانات مرجع الهدية بعد الإنشاء.");
  }

  const baseUrl = process.env.MYFATOORAH_BASE_URL ?? "https://api-sa.myfatoorah.com";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
  const response = await fetch(`${baseUrl}/v2/SendPayment`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      CustomerName: input.data.name,
      CustomerEmail: input.data.email,
      NotificationOption: "EML",
      InvoiceValue: input.data.amount,
      DisplayCurrencyIso: "USD",
      CallBackUrl: `${appUrl}/gift/result`,
      ErrorUrl: `${appUrl}/gift/result?status=failed`,
      UserDefinedField: gift.gift_id,
      InvoiceItems: [{ ItemName: "هدية زفاف", Quantity: 1, UnitPrice: input.data.amount }],
    }),
    cache: "no-store",
  });
  const gatewayBody: unknown = await response.json();
  const parsedGateway = gatewayResponseSchema.safeParse(gatewayBody);
  if (!response.ok || !parsedGateway.success || !parsedGateway.data.IsSuccess || !parsedGateway.data.Data) {
    const admin = createAdminClient();
    const { error: updateError } = await admin
      .from("celebria_gifts")
      .update({ payment_status: "failed" })
      .eq("id", gift.gift_id)
      .eq("booking_id", gift.booking_id);
    if (updateError) {
      throw new Error(`تعذر تسجيل فشل عملية الدفع: ${updateError.message}`);
    }
    return NextResponse.json({ error: "تعذر بدء الدفع لدى مزود الخدمة." }, { status: 502 });
  }

  const admin = createAdminClient();
  const { error: updateError } = await admin
    .from("celebria_gifts")
    .update({
      gateway: "myfatoorah",
      gateway_ref: String(parsedGateway.data.Data.InvoiceId),
    })
    .eq("id", gift.gift_id)
    .eq("booking_id", gift.booking_id);
  if (updateError) {
    throw new Error(`تم إنشاء رابط الدفع لكن تعذر حفظ مرجعه: ${updateError.message}`);
  }
  return NextResponse.json({ paymentUrl: parsedGateway.data.Data.InvoiceURL });
}
