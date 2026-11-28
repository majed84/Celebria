import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { hashPassword, verifyPassword } from "./password";
import { pool } from "@/lib/db/pool";

const SESSION_COOKIE = "celebria_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export type AuthUser = {
  id: string;
  email: string | null;
  phone: string | null;
  role: string;
  user_metadata: { full_name: string };
};

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const { rows } = await pool.query(
    `SELECT u.id, u.email, u.phone, u.role, u.full_name
     FROM celebria_sessions s
     JOIN celebria_users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.is_active`,
    [hashToken(token)],
  );
  const row = rows[0];
  return row
    ? {
        id: row.id,
        email: row.email,
        phone: row.phone,
        role: row.role,
        user_metadata: { full_name: row.full_name },
      }
    : null;
}

async function establishSession(userId: string) {
  const cookieStore = await cookies();
  const oldToken = cookieStore.get(SESSION_COOKIE)?.value;
  const token = randomBytes(32).toString("base64url");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (oldToken) {
      await client.query("DELETE FROM celebria_sessions WHERE token_hash = $1", [hashToken(oldToken)]);
    }
    await client.query("DELETE FROM celebria_sessions WHERE expires_at <= now()");
    await client.query(
      `INSERT INTO celebria_sessions(user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + ($3 * interval '1 second'))`,
      [userId, hashToken(token), SESSION_TTL_SECONDS],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

async function insertUser(input: {
  email?: string;
  phone?: string;
  password: string;
  name?: string;
  role: "venue_owner" | "groom" | "scanner";
}) {
  const passwordHash = await hashPassword(input.password);
  const { rows } = await pool.query(
    `INSERT INTO celebria_users(email, phone, password_hash, full_name, role)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, email, phone, role, full_name`,
    [
      input.email?.trim().toLowerCase() ?? null,
      input.phone?.trim() ?? null,
      passwordHash,
      input.name?.trim() ?? "",
      input.role,
    ],
  );
  return rows[0];
}

function toAuthUser(row: {
  id: string;
  email: string | null;
  phone: string | null;
  role: string;
  full_name: string;
}): AuthUser {
  return {
    id: row.id,
    email: row.email,
    phone: row.phone,
    role: row.role,
    user_metadata: { full_name: row.full_name },
  };
}

export async function signInWithPassword(input: {
  email?: string;
  phone?: string;
  password: string;
}) {
  const identifier = input.email?.trim().toLowerCase() ?? input.phone?.trim();
  if (!identifier || !input.password) {
    return { error: { message: "بيانات الدخول غير صحيحة." } };
  }
  const { rows } = await pool.query(
    `SELECT id, email, phone, role, full_name, password_hash
     FROM celebria_users WHERE (email = $1 OR phone = $1) AND is_active`,
    [identifier],
  );
  const account = rows[0];
  if (!account || !(await verifyPassword(input.password, account.password_hash))) {
    return { error: { message: "بيانات الدخول غير صحيحة." } };
  }
  await establishSession(account.id);
  return { error: null as { message: string } | null, user: toAuthUser(account) };
}

export async function registerOwner(input: {
  email: string;
  password: string;
  fullName: string;
  venue: {
    name: string;
    maxCapacity: number;
    locationLat?: number;
    locationLng?: number;
  };
}) {
  const passwordHash = await hashPassword(input.password);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `INSERT INTO celebria_users(email, password_hash, full_name, role)
       VALUES ($1, $2, $3, 'venue_owner')
       RETURNING id, email, phone, role, full_name`,
      [input.email.trim().toLowerCase(), passwordHash, input.fullName.trim()],
    );
    const user = rows[0];
    await client.query("SELECT set_config('app.user_id', $1, true)", [user.id]);
    await client.query("SET LOCAL ROLE celebria_app");
    await client.query(
      `INSERT INTO celebria_venues(name, max_capacity, location_lat, location_lng, owner_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        input.venue.name,
        input.venue.maxCapacity,
        input.venue.locationLat ?? null,
        input.venue.locationLng ?? null,
        user.id,
      ],
    );
    await client.query("COMMIT");
    await establishSession(user.id);
    return { user: toAuthUser(user), error: null };
  } catch (error) {
    await client.query("ROLLBACK");
    const message = error instanceof Error ? error.message : "تعذر إنشاء الحساب.";
    return { user: null, error: { message } };
  } finally {
    client.release();
  }
}

export async function createManagedUser(input: {
  email?: string;
  phone?: string;
  password: string;
  fullName: string;
  role: "groom" | "scanner";
}) {
  try {
    const user = await insertUser({
      email: input.email,
      phone: input.phone,
      password: input.password,
      name: input.fullName,
      role: input.role,
    });
    return { user: toAuthUser(user), error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر إنشاء الحساب.";
    return { user: null, error: { message } };
  }
}

export async function deleteUser(userId: string) {
  const { rowCount } = await pool.query("DELETE FROM celebria_users WHERE id = $1", [userId]);
  return rowCount
    ? { error: null as { message: string } | null }
    : { error: { message: "المستخدم غير موجود." } };
}

export async function signOut() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (token) {
      await pool.query("DELETE FROM celebria_sessions WHERE token_hash = $1", [hashToken(token)]);
    }
    cookieStore.delete(SESSION_COOKIE);
    return { error: null as { message: string } | null };
  } catch (error) {
    return { error: { message: error instanceof Error ? error.message : "تعذر تسجيل الخروج." } };
  }
}
