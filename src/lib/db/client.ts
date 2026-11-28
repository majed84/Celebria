import "server-only";

import type { PoolClient } from "pg";
import {
  createManagedUser,
  deleteUser,
  getCurrentUser,
  signInWithPassword,
  signOut,
  type AuthUser,
} from "@/lib/auth/session";
import { pool } from "./pool";

const TABLES = new Set([
  "celebria_admins",
  "celebria_admin_audit_log",
  "celebria_bookings",
  "celebria_congratulations",
  "celebria_gifts",
  "celebria_grooms",
  "celebria_guests",
  "celebria_login_logs",
  "celebria_payments",
  "celebria_plans",
  "celebria_subscriptions",
  "celebria_users",
  "celebria_venue_features",
  "celebria_venue_members",
  "celebria_venues",
]);

// Query result columns are selected dynamically, so row fields are runtime-shaped.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRow = Record<string, any>;

type DatabaseResult<T = DbRow[]> = {
  data: T;
  error: { message: string; code?: string } | null;
  count?: number | null;
};

type Filter = { column: string; operator: string; value: unknown };
type QueryMode = "select" | "insert" | "update" | "delete" | "upsert";

function quoteIdentifier(identifier: string) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(identifier)) {
    throw new Error(`اسم حقل قاعدة البيانات غير صالح: ${identifier}`);
  }
  return `"${identifier}"`;
}

function splitColumns(value: string) {
  const result: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === "(") depth += 1;
    if (value[index] === ")") depth -= 1;
    if (value[index] === "," && depth === 0) {
      result.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  result.push(value.slice(start).trim());
  return result.filter(Boolean);
}

async function withTransaction<T>(
  userId: string | null,
  elevated: boolean,
  work: (client: PoolClient) => Promise<T>,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`SET LOCAL ROLE ${elevated ? "celebria_service" : "celebria_app"}`);
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId ?? ""]);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function errorResult(error: unknown): DatabaseResult<null> {
  if (error && typeof error === "object" && "message" in error) {
    const databaseError = error as { message: string; code?: string };
    return { data: null, error: { message: databaseError.message, code: databaseError.code } };
  }
  return { data: null, error: { message: "تعذر تنفيذ طلب قاعدة البيانات." } };
}

class TableQuery<TData = DbRow[]> implements PromiseLike<DatabaseResult<TData>> {
  private mode: QueryMode = "select";
  private selected = "*";
  private payload: Record<string, unknown> | Record<string, unknown>[] | null = null;
  private readonly filters: Filter[] = [];
  private readonly orders: { column: string; ascending: boolean }[] = [];
  private rowLimit: number | null = null;
  private cardinality: "many" | "single" | "maybeSingle" = "many";
  private countRequested = false;
  private headOnly = false;
  private conflictColumns: string[] = [];

  constructor(
    private readonly table: string,
    private readonly userId: string | null,
    private readonly elevated: boolean,
  ) {
    if (!TABLES.has(table)) throw new Error(`جدول غير مسموح: ${table}`);
  }

  select(columns = "*", options?: { count?: string; head?: boolean }) {
    this.selected = columns;
    if (options?.count === "exact") this.countRequested = true;
    this.headOnly = options?.head === true;
    return this;
  }

  insert(values: Record<string, unknown> | Record<string, unknown>[]) {
    this.mode = "insert";
    this.payload = values;
    return this;
  }

  update(values: Record<string, unknown>) {
    this.mode = "update";
    this.payload = values;
    return this;
  }

  delete() {
    this.mode = "delete";
    return this;
  }

  upsert(values: Record<string, unknown> | Record<string, unknown>[], options?: { onConflict?: string }) {
    this.mode = "upsert";
    this.payload = values;
    this.conflictColumns = options?.onConflict?.split(",").map((column) => column.trim()) ?? [];
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ column, operator: "=", value });
    return this;
  }

  neq(column: string, value: unknown) {
    this.filters.push({ column, operator: "<>", value });
    return this;
  }

  gt(column: string, value: unknown) {
    this.filters.push({ column, operator: ">", value });
    return this;
  }

  gte(column: string, value: unknown) {
    this.filters.push({ column, operator: ">=", value });
    return this;
  }

  lt(column: string, value: unknown) {
    this.filters.push({ column, operator: "<", value });
    return this;
  }

  lte(column: string, value: unknown) {
    this.filters.push({ column, operator: "<=", value });
    return this;
  }

  is(column: string, value: null | boolean) {
    this.filters.push({ column, operator: value === null ? "IS NULL" : "=", value });
    return this;
  }

  not(column: string, operator: string, value: unknown) {
    this.filters.push({
      column,
      operator: operator === "is" && value === null ? "IS NOT NULL" : `NOT ${operator.toUpperCase()}`,
      value,
    });
    return this;
  }

  in(column: string, values: unknown[]) {
    this.filters.push({ column, operator: "IN", value: values });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orders.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  limit(value: number) {
    this.rowLimit = Math.max(0, Math.min(5000, Math.floor(value)));
    return this;
  }

  single(): TableQuery<DbRow> {
    this.cardinality = "single";
    return this as unknown as TableQuery<DbRow>;
  }

  maybeSingle(): TableQuery<DbRow | null> {
    this.cardinality = "maybeSingle";
    return this as unknown as TableQuery<DbRow | null>;
  }

  then<TResult1 = DatabaseResult<TData>, TResult2 = never>(
    onfulfilled?: ((value: DatabaseResult<TData>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onfulfilled as ((value: DatabaseResult<any>) => TResult1 | PromiseLike<TResult1>) | undefined,
      onrejected ?? undefined,
    ) as PromiseLike<TResult1 | TResult2>;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async execute(): Promise<DatabaseResult<any>> {
    try {
      const { rows, rowCount } = await withTransaction(this.userId, this.elevated, async (client) => {
        if (this.mode === "select" && this.countRequested && this.headOnly) {
          const { rows } = await client.query(
            `SELECT count(*)::int AS count FROM ${quoteIdentifier(this.table)}${this.whereClause().sql}`,
            this.whereClause().values,
          );
          return { rows: [] as Record<string, unknown>[], rowCount: rows[0]?.count ?? 0 };
        }

        const query = this.buildQuery();
        return client.query(query.sql, query.values);
      });

      if (this.countRequested && this.headOnly) {
        return { data: null, error: null, count: rowCount };
      }

      let data: unknown = rows;
      if (this.cardinality !== "many") {
        if (rows.length === 0 && this.cardinality === "maybeSingle") data = null;
        else if (rows.length !== 1) {
          return {
            data: null,
            error: { message: `توقع الاستعلام صفًا واحدًا، وأعاد ${rows.length}.` },
          };
        } else data = rows[0];
      }
      return { data, error: null, count: this.countRequested ? rowCount : null };
    } catch (error) {
      return errorResult(error);
    }
  }

  private whereClause() {
    const values: unknown[] = [];
    const conditions = this.filters.map(({ column, operator, value }) => {
      const qualified = column.startsWith("guest.")
        ? `g.${quoteIdentifier(column.slice("guest.".length))}`
        : column.split(".").map(quoteIdentifier).join(".");
      if (operator === "IN") {
        const list = value as unknown[];
        if (!list.length) return "FALSE";
        const placeholders = list.map((item) => {
          values.push(item);
          return `$${values.length}`;
        });
        return `${qualified} IN (${placeholders.join(", ")})`;
      }
      if (operator === "IS NULL" || operator === "IS NOT NULL") return `${qualified} ${operator}`;
      values.push(value);
      return `${qualified} ${operator} $${values.length}`;
    });
    return { sql: conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "", values };
  }

  private buildQuery() {
    const { sql: where, values } = this.whereClause();
    if (this.mode === "select") {
      const columns = this.selectClause();
      const order = this.orders.length
        ? ` ORDER BY ${this.orders.map(({ column, ascending }) => `${column.split(".").map(quoteIdentifier).join(".")} ${ascending ? "ASC" : "DESC"}`).join(", ")}`
        : "";
      const limit = this.rowLimit === null ? "" : ` LIMIT ${this.rowLimit}`;
      return {
        sql: `SELECT ${columns} FROM ${quoteIdentifier(this.table)}${this.joinsClause()}${where}${order}${limit}`,
        values,
      };
    }

    if (!this.payload && this.mode !== "delete") throw new Error("بيانات التغيير غير موجودة.");
    if (this.mode === "delete") {
      return {
        sql: `DELETE FROM ${quoteIdentifier(this.table)}${where}${this.returningClause()}`,
        values,
      };
    }

    const items = Array.isArray(this.payload) ? this.payload : [this.payload as Record<string, unknown>];
    if (!items.length) return { sql: "SELECT 1 WHERE FALSE", values: [] };
    const columns = [...new Set(items.flatMap((item) =>
      Object.keys(item).filter((column) => item[column] !== undefined),
    ))];
    const placeholders = items.map((item) => {
      const row = columns.map((column) => {
        if (!Object.prototype.hasOwnProperty.call(item, column)) return "DEFAULT";
        values.push(item[column]);
        return `$${values.length}`;
      });
      return `(${row.join(", ")})`;
    });

    if (this.mode === "update") {
      values.length = 0;
      const patch = this.payload as Record<string, unknown>;
      const assignments = Object.entries(patch).map(([column, value]) => {
        values.push(value);
        return `${quoteIdentifier(column)} = $${values.length}`;
      });
      const updateWhere = this.whereClause();
      const offsetWhere = updateWhere.sql.replace(/\$(\d+)/g, (_, number: string) => `$${Number(number) + values.length}`);
      values.push(...updateWhere.values);
      return {
        sql: `UPDATE ${quoteIdentifier(this.table)} SET ${assignments.join(", ")}${offsetWhere}${this.returningClause()}`,
        values,
      };
    }

    const conflict = this.mode === "upsert" && this.conflictColumns.length
      ? ` ON CONFLICT (${this.conflictColumns.map(quoteIdentifier).join(", ")}) DO UPDATE SET ${columns
          .filter((column) => !this.conflictColumns.includes(column))
          .map((column) => `${quoteIdentifier(column)} = EXCLUDED.${quoteIdentifier(column)}`)
          .join(", ") || `${quoteIdentifier(this.conflictColumns[0])} = EXCLUDED.${quoteIdentifier(this.conflictColumns[0])}`}`
      : this.mode === "upsert"
        ? " ON CONFLICT DO NOTHING"
        : "";
    return {
      sql: `INSERT INTO ${quoteIdentifier(this.table)} (${columns.map(quoteIdentifier).join(", ")}) VALUES ${placeholders.join(", ")}${conflict}${this.returningClause()}`,
      values,
    };
  }

  private selectClause() {
    if (this.selected === "*") return "*";
    const relation = this.selected.match(/^(.+),\s*guest:celebria_guests!inner\(([^)]+)\)$/);
    if (!relation) return splitColumns(this.selected).map((column) => quoteIdentifier(column)).join(", ");
    const base = splitColumns(relation[1]).map((column) => `l.${quoteIdentifier(column)}`);
    const guestFields = splitColumns(relation[2]).map(
      (column) => `'${column}', g.${quoteIdentifier(column)}`,
    );
    return `${base.join(", ")}, jsonb_build_object(${guestFields.join(", ")}) AS guest`;
  }

  private joinsClause() {
    if (this.table === "celebria_login_logs" && this.selected.includes("guest:celebria_guests!inner")) {
      return " AS l INNER JOIN celebria_guests AS g ON g.id = l.guest_id";
    }
    return "";
  }

  private returningClause() {
    return this.selected === "*" && this.mode !== "select"
      ? ""
      : ` RETURNING ${splitColumns(this.selected).map((column) => quoteIdentifier(column)).join(", ")}`;
  }
}

export async function createDatabaseClient() {
  let user = await getCurrentUser();
  return {
    auth: {
      getUser: async () => {
        user = await getCurrentUser();
        return { data: { user }, error: null };
      },
      signInWithPassword: async (input: { email?: string; phone?: string; password: string }) => {
        const result = await signInWithPassword(input);
        if (result.user) user = result.user;
        return { data: { user: result.user }, error: result.error };
      },
      signOut: async () => {
        const result = await signOut();
        if (!result.error) user = null;
        return result;
      },
      admin: {
        createUser: async (input: { email?: string; phone?: string; phone_confirm?: boolean; password: string; user_metadata?: { full_name?: string; role?: string } }) => {
          const result = await createManagedUser({
            email: input.email,
            phone: input.phone,
            password: input.password,
            fullName: input.user_metadata?.full_name ?? "",
            role: input.user_metadata?.role === "groom" || input.phone ? "groom" : "scanner",
          });
          return { data: { user: result.user }, error: result.error };
        },
        deleteUser,
      },
    },
    table: (table: string) => new TableQuery(table, user?.id ?? null, false),
    from: (table: string) => new TableQuery(table, user?.id ?? null, false),
    call: async (name: string, args: Record<string, unknown> = {}) => runRpc(name, args, user),
    rpc: async (name: string, args: Record<string, unknown> = {}) => runRpc(name, args, user),
  };
}

export function createServiceClient() {
  return {
    table: (table: string) => new TableQuery(table, null, true),
    from: (table: string) => new TableQuery(table, null, true),
    auth: {
      admin: {
        createUser: async (input: { email?: string; phone?: string; phone_confirm?: boolean; password: string; user_metadata?: { full_name?: string; role?: string } }) => {
          const result = await createManagedUser({
            email: input.email,
            phone: input.phone,
            password: input.password,
            fullName: input.user_metadata?.full_name ?? "",
            role: input.user_metadata?.role === "groom" || input.phone ? "groom" : "scanner",
          });
          return { data: { user: result.user }, error: result.error };
        },
        deleteUser,
      },
    },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function runRpc(name: string, args: Record<string, unknown>, user: AuthUser | null): Promise<DatabaseResult<any>> {
  try {
    const result = await withTransaction(user?.id ?? null, name === "celebria_guest_invitation" || name === "celebria_submit_congratulation" || name === "celebria_create_gift", async (client) => {
      switch (name) {
        case "get_my_role":
          return { rows: [{ role: user?.role ?? null }], rowCount: 1 };
        case "celebria_is_feature_enabled": {
          if (!user || !["venue_owner", "groom", "super_admin"].includes(user.role)) {
            throw new Error("غير مصرح بالوصول إلى مزايا هذه الصالة.");
          }
          if (user.role !== "super_admin") {
            const { rows: venueRows } = await client.query(
              "SELECT celebria_current_venue_id() AS id",
            );
            if (venueRows[0]?.id !== args.p_venue_id) {
              throw new Error("غير مصرح بالوصول إلى مزايا هذه الصالة.");
            }
          }
          const { rows } = await client.query(
            "SELECT celebria_is_feature_enabled($1, $2) AS enabled",
            [args.p_venue_id, args.p_feature_key],
          );
          return { rows: [{ value: rows[0].enabled }], rowCount: 1 };
        }
        case "celebria_get_groom_venue_name": {
          const { rows } = await client.query(
            `SELECT v.name FROM celebria_venues v
             JOIN celebria_grooms g ON g.venue_id = v.id
             WHERE g.id = $1 AND v.id = $2`,
            [user?.id, args.p_venue_id],
          );
          return { rows: [rows[0]?.name ?? null], rowCount: 1 };
        }
        case "celebria_guest_invitation": {
          const { rows } = await client.query(
            `SELECT g.name AS guest_name, u.full_name AS groom_name, v.name AS venue_name,
              b.event_date, b.start_time, b.end_time, b.invitation_message, b.invitation_design,
              v.location_lat, v.location_lng,
              celebria_is_feature_enabled(v.id, 'gifts') AS gifts_enabled
             FROM celebria_guests g
             JOIN celebria_bookings b ON b.id = g.booking_id
             JOIN celebria_venues v ON v.id = b.venue_id
             LEFT JOIN celebria_users u ON u.id = g.groom_id
             WHERE g.qr_info_token = $1 AND b.status = 'booked'`,
            [args.p_info_token],
          );
          return { rows, rowCount: rows.length };
        }
        case "celebria_submit_congratulation": {
          const { rows } = await client.query(
            `INSERT INTO celebria_congratulations(booking_id, guest_id, text)
             SELECT b.id, g.id, trim($2)
             FROM celebria_guests g JOIN celebria_bookings b ON b.id = g.booking_id
             WHERE g.qr_info_token = $1 AND b.status = 'booked'
               AND length(trim($2)) BETWEEN 1 AND 2000
             RETURNING id`,
            [args.p_info_token, args.p_text],
          );
          if (!rows.length) throw new Error("رابط الدعوة أو نص التهنئة غير صالح.");
          return { rows: [rows[0].id], rowCount: 1 };
        }
        case "celebria_redeem_login_qr": {
          if (user?.role !== "scanner") throw new Error("غير مصرح بمسح هذا الرمز.");
          const { rows } = await client.query(
            `SELECT g.id, g.name, b.venue_id, b.event_date, b.start_time, b.end_time,
               v.timezone, v.status AS venue_status
             FROM celebria_guests g
             JOIN celebria_bookings b ON b.id = g.booking_id
             JOIN celebria_venues v ON v.id = b.venue_id
             JOIN celebria_venue_members m ON m.venue_id = v.id AND m.user_id = $2 AND m.role = 'scanner'
             WHERE g.qr_login_token = $1 FOR UPDATE OF g`,
            [args.p_login_token, user.id],
          );
          const guest = rows[0];
          if (!guest) return { rows: [{ result: "unknown", guest_name: null, scanned_at: null }], rowCount: 1 };
          if (guest.venue_status !== "active") return { rows: [{ result: "expired", guest_name: null, scanned_at: null }], rowCount: 1 };
          const { rows: timing } = await client.query(
            `SELECT (now() AT TIME ZONE $1)::date = $2::date
              AND (now() AT TIME ZONE $1)::time BETWEEN $3::time AND $4::time AS in_window`,
            [guest.timezone, guest.event_date, guest.start_time, guest.end_time],
          );
          const { rows: prior } = await client.query(
            "SELECT 1 FROM celebria_login_logs WHERE guest_id = $1 AND success",
            [guest.id],
          );
          if (!prior.length && timing[0].in_window) {
            const { rows: scanned } = await client.query(
              "INSERT INTO celebria_login_logs(guest_id, scanner_id) VALUES ($1, $2) RETURNING scanned_at",
              [guest.id, user.id],
            );
            return { rows: [{ result: "accepted", guest_name: guest.name, scanned_at: scanned[0].scanned_at }], rowCount: 1 };
          }
          return { rows: [{ result: timing[0].in_window ? "used" : "expired", guest_name: null, scanned_at: null }], rowCount: 1 };
        }
        case "celebria_create_gift": {
          const { rows: guestRows } = await client.query(
            `SELECT g.id, g.booking_id, b.venue_id
             FROM celebria_guests g JOIN celebria_bookings b ON b.id = g.booking_id
             WHERE g.qr_info_token = $1 AND b.status = 'booked'`,
            [args.p_info_token],
          );
          const guest = guestRows[0];
          if (!guest || Number(args.p_amount) < 1 || Number(args.p_amount) > 100000) {
            throw new Error("رابط الدعوة أو قيمة الهدية غير صالحة.");
          }
          const { rows: feature } = await client.query(
            "SELECT celebria_is_feature_enabled($1, 'gifts') AS enabled",
            [guest.venue_id],
          );
          if (!feature[0]?.enabled) throw new Error("ميزة استقبال الهدايا غير متاحة.");
          const { rows } = await client.query(
            `INSERT INTO celebria_gifts(booking_id, guest_id, amount, message, gateway)
             VALUES ($1, $2, $3, nullif(trim($4), ''), 'myfatoorah')
             RETURNING id AS gift_id, booking_id`,
            [guest.booking_id, guest.id, args.p_amount, args.p_message ?? null],
          );
          return { rows, rowCount: rows.length };
        }
        default:
          throw new Error(`إجراء قاعدة البيانات غير معروف: ${name}`);
      }
    });
    let data: unknown = result.rows;
    if (name === "get_my_role") data = result.rows[0]?.role ?? null;
    if (name === "celebria_is_feature_enabled") data = result.rows[0]?.value ?? false;
    if (name === "celebria_get_groom_venue_name") data = result.rows[0]?.name ?? null;
    if (name === "celebria_submit_congratulation") data = result.rows[0]?.id ?? null;
    return { data, error: null };
  } catch (error) {
    return errorResult(error);
  }
}
