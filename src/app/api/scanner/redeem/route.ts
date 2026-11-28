import { NextResponse } from "next/server";
import { z } from "zod";
import { createDatabaseClient } from "@/lib/db/client";

const requestSchema = z.object({ token: z.string().uuid() });

export async function POST(request: Request) {
  const db = await createDatabaseClient();
  const {
    data: { user },
    error: authError,
  } = await db.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "يلزم تسجيل الدخول لموظف الاستقبال." }, { status: 401 });
  }
  const body: unknown = await request.json();
  const input = requestSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json({ error: "رمز غير معروف." }, { status: 400 });
  }
  const { data, error } = await db.call("celebria_redeem_login_qr", {
    p_login_token: input.data.token,
  });
  if (error) {
    return NextResponse.json({ error: "غير مصرح بمسح هذا الرمز." }, { status: 403 });
  }
  const scan = (data?.[0] as { result: string; guest_name: string | null; scanned_at: string | null } | undefined) ?? undefined;
  if (!scan) {
    return NextResponse.json({ error: "تعذر التحقق من الرمز." }, { status: 500 });
  }
  return NextResponse.json({
    status: scan.result,
    ...(scan.result === "accepted" ? { guestName: scan.guest_name, scannedAt: scan.scanned_at } : {}),
  });
}
