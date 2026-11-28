import { pool } from "../src/lib/db/pool";
import { hashPassword } from "../src/lib/auth/password";

async function main() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const displayName = process.env.SUPER_ADMIN_NAME?.trim() || "مسؤول المنصة";
  if (!email || !password || password.length < 12) {
    throw new Error(
      "عيّن SUPER_ADMIN_EMAIL وكلمة مرور قوية بطول 12 حرفًا على الأقل في .env.local.",
    );
  }

  const passwordHash = await hashPassword(password);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `INSERT INTO celebria_users(email, password_hash, full_name, role)
       VALUES ($1, $2, $3, 'super_admin')
       ON CONFLICT (email) DO UPDATE SET role = 'super_admin'
       RETURNING id`,
      [email, passwordHash, displayName],
    );
    const userId = rows[0]?.id;
    if (!userId) throw new Error("تعذر إنشاء مستخدم الإدارة.");

    await client.query(
      `INSERT INTO celebria_admins(user_id, display_name)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name`,
      [userId, displayName],
    );

    const planValues = [
      ["Basic", 199, 1990, 150, { gifts: false, sms: false, reports_export: false, qr_branding: false, guest_management: true, realtime_calendar: true }],
      ["Pro", 499, 4990, 500, { gifts: true, sms: true, reports_export: true, qr_branding: true, guest_management: true, realtime_calendar: true }],
      ["Enterprise", 1499, 14990, 3000, { gifts: true, sms: true, reports_export: true, qr_branding: true, guest_management: true, realtime_calendar: true }],
    ] as const;
    for (const [name, monthly, yearly, guestLimit, features] of planValues) {
      await client.query(
        `INSERT INTO celebria_plans(name, price_monthly, price_yearly, max_guests_per_booking, features)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (name) DO NOTHING`,
        [name, monthly, yearly, guestLimit, JSON.stringify(features)],
      );
    }
    await client.query("COMMIT");
    console.info(`Admin and default plans are ready for ${email}.`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("Admin seeding failed.", error);
  process.exitCode = 1;
});
