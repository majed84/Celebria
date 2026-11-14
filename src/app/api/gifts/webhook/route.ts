import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

const webhookSchema = z.object({
  Data: z.object({
    InvoiceId: z.union([z.string(), z.number()]),
  }),
});

const paymentStatusSchema = z.object({
  IsSuccess: z.boolean(),
  Data: z.object({
    InvoiceStatus: z.string(),
    InvoiceValue: z.number(),
    InvoiceId: z.union([z.string(), z.number()]),
  }),
});

export async function POST(request: Request) {
  const body: unknown = await request.json();
  const webhook = webhookSchema.safeParse(body);
  if (!webhook.success) {
    return NextResponse.json({ error: "إشعار دفع غير صالح." }, { status: 400 });
  }
  const apiKey = process.env.MYFATOORAH_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "بوابة الدفع غير مهيأة." }, { status: 503 });
  }
  const invoiceId = String(webhook.data.Data.InvoiceId);
  const baseUrl = process.env.MYFATOORAH_BASE_URL ?? "https://api-sa.myfatoorah.com";
  const response = await fetch(`${baseUrl}/v2/GetPaymentStatus`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ KeyType: "InvoiceId", Key: invoiceId }),
    cache: "no-store",
  });
  const payload: unknown = await response.json();
  const payment = paymentStatusSchema.safeParse(payload);
  if (!response.ok || !payment.success || !payment.data.IsSuccess) {
    return NextResponse.json({ error: "تعذر التحقق من حالة الفاتورة." }, { status: 502 });
  }

  const admin = createAdminClient();
  const { data: gift, error: giftError } = await admin
    .from("celebria_gifts")
    .select("id, booking_id, amount")
    .eq("gateway", "myfatoorah")
    .eq("gateway_ref", invoiceId)
    .maybeSingle();
  if (giftError) {
    throw new Error(`تعذر العثور على عملية الهدية: ${giftError.message}`);
  }
  if (!gift) {
    return NextResponse.json({ error: "مرجع الفاتورة غير معروف." }, { status: 404 });
  }
  const invoice = payment.data.Data;
  if (String(invoice.InvoiceId) !== invoiceId || Number(gift.amount) !== invoice.InvoiceValue) {
    return NextResponse.json({ error: "بيانات الفاتورة لا تطابق العملية." }, { status: 400 });
  }
  const paymentStatus = invoice.InvoiceStatus.toLowerCase() === "paid" ? "paid"
    : ["failed", "expired", "canceled", "cancelled"].includes(invoice.InvoiceStatus.toLowerCase()) ? "failed"
      : null;
  if (paymentStatus) {
    const { error: updateError } = await admin
      .from("celebria_gifts")
      .update({ payment_status: paymentStatus })
      .eq("id", gift.id)
      .eq("booking_id", gift.booking_id)
      .eq("gateway_ref", invoiceId);
    if (updateError) {
      throw new Error(`تعذر تحديث حالة الهدية: ${updateError.message}`);
    }
  }
  return NextResponse.json({ received: true });
}
