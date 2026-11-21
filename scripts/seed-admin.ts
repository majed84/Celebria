import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";

async function main() {
  loadEnvConfig(process.cwd());

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const firstAdminUserId = process.env.SUPER_ADMIN_USER_ID;
  const firstAdminName = process.env.SUPER_ADMIN_NAME ?? "مسؤول المنصة";
  const firstAdminEmail = process.env.SUPER_ADMIN_EMAIL;
  const firstAdminPassword = process.env.SUPER_ADMIN_PASSWORD;

  if (
    !supabaseUrl ||
    !serviceRoleKey ||
    (!firstAdminUserId && (!firstAdminEmail || !firstAdminPassword))
  ) {
    throw new Error(
      "يجب تعيين رابط Supabase ومفتاح الخدمة، ثم SUPER_ADMIN_USER_ID أو SUPER_ADMIN_EMAIL وSUPER_ADMIN_PASSWORD.",
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const plans = [
    {
      name: "Basic",
      price_monthly: 199,
      price_yearly: 1990,
      max_guests_per_booking: 150,
      features: {
        gifts: false,
        sms: false,
        reports_export: false,
        qr_branding: false,
        guest_management: true,
        realtime_calendar: true,
      },
    },
    {
      name: "Pro",
      price_monthly: 499,
      price_yearly: 4990,
      max_guests_per_booking: 500,
      features: {
        gifts: true,
        sms: true,
        reports_export: true,
        qr_branding: true,
        guest_management: true,
        realtime_calendar: true,
      },
    },
    {
      name: "Enterprise",
      price_monthly: 1499,
      price_yearly: 14990,
      max_guests_per_booking: 3000,
      features: {
        gifts: true,
        sms: true,
        reports_export: true,
        qr_branding: true,
        guest_management: true,
        realtime_calendar: true,
      },
    },
  ];

  const { error: plansError } = await supabase
    .from("celebria_plans")
    .upsert(plans, { onConflict: "name" });
  if (plansError) {
    throw new Error(`تعذر إنشاء الخطط الافتراضية: ${plansError.message}`);
  }

  let firstAdminId: string;
  if (firstAdminUserId) {
    const { data: userResult, error: userError } =
      await supabase.auth.admin.getUserById(firstAdminUserId);
    if (userError || !userResult.user) {
      throw new Error(
        `تعذر العثور على مستخدم Supabase الأول: ${userError?.message ?? "المستخدم غير موجود."}`,
      );
    }
    firstAdminId = userResult.user.id;
  } else {
    const { data: userResult, error: userError } =
      await supabase.auth.admin.createUser({
        email: firstAdminEmail,
        password: firstAdminPassword,
        email_confirm: true,
        user_metadata: { full_name: firstAdminName },
      });
    if (userError || !userResult.user) {
      throw new Error(
        `تعذر إنشاء مستخدم المسؤول الأول: ${userError?.message ?? "لم يُنشأ المستخدم."}`,
      );
    }
    firstAdminId = userResult.user.id;
    console.info(`معرّف مستخدم المسؤول الأول: ${firstAdminId}`);
  }

  const { error: adminError } = await supabase.from("celebria_admins").upsert(
    {
      user_id: firstAdminId,
      display_name: firstAdminName,
      permissions: {},
    },
    { onConflict: "user_id" },
  );
  if (adminError) {
    throw new Error(`تعذر إنشاء مسؤول المنصة: ${adminError.message}`);
  }

  console.info("تم تجهيز الخطط الافتراضية وحساب المسؤول الأول.");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
