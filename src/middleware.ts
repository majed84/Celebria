import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const isAdminPath =
    request.nextUrl.pathname.startsWith("/admin") ||
    request.nextUrl.pathname.startsWith("/api/admin");
  if (!isAdminPath || request.nextUrl.pathname === "/admin/login") {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return request.nextUrl.pathname.startsWith("/api/")
      ? NextResponse.json({ error: "إعدادات المصادقة غير مكتملة." }, { status: 503 })
      : NextResponse.redirect(new URL("/admin/login", request.url));
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet: Parameters<SetAllCookies>[0]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) {
    return request.nextUrl.pathname.startsWith("/api/")
      ? NextResponse.json({ error: "تعذر التحقق من جلسة الدخول." }, { status: 503 })
      : NextResponse.json({ error: "تعذر التحقق من جلسة الدخول." }, { status: 503 });
  }
  if (!user) {
    return request.nextUrl.pathname.startsWith("/api/")
      ? NextResponse.json({ error: "يلزم تسجيل الدخول كمسؤول." }, { status: 401 })
      : NextResponse.redirect(new URL("/admin/login", request.url));
  }

  const { data: admin, error } = await supabase
    .from("celebria_admins")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    return request.nextUrl.pathname.startsWith("/api/")
      ? NextResponse.json({ error: "تعذر التحقق من صلاحيات الإدارة." }, { status: 503 })
      : NextResponse.json({ error: "تعذر التحقق من صلاحيات الإدارة." }, { status: 503 });
  }
  if (!admin) {
    return request.nextUrl.pathname.startsWith("/api/")
      ? NextResponse.json({ error: "غير مصرح." }, { status: 403 })
      : NextResponse.redirect(new URL("/admin/login", request.url));
  }
  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
