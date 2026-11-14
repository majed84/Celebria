import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "الطريقة غير مدعومة." }, { status: 405 });
  }
  const authorization = request.headers.get("authorization");
  if (!supabaseUrl || !serviceRoleKey || authorization !== `Bearer ${serviceRoleKey}`) {
    return Response.json({ error: "غير مصرح." }, { status: 401 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const today = new Date().toISOString().slice(0, 10);
  const { data: subscriptions, error: queryError } = await supabase
    .from("celebria_subscriptions")
    .select("id, venue_id")
    .in("status", ["trial", "active", "past_due"])
    .is("archived_at", null)
    .lt("current_period_end", today);
  if (queryError) {
    console.error("تعذر تحميل الاشتراكات المنتهية", queryError.message);
    return Response.json({ error: "تعذر تحميل الاشتراكات المنتهية." }, { status: 500 });
  }

  let expiredCount = 0;
  for (const subscription of subscriptions ?? []) {
    const { error: updateError } = await supabase
      .from("celebria_subscriptions")
      .update({ status: "expired" })
      .eq("id", subscription.id)
      .eq("venue_id", subscription.venue_id)
      .in("status", ["trial", "active", "past_due"])
      .is("archived_at", null);
    if (updateError) {
      console.error(`تعذر تحديث الاشتراك ${subscription.id}`, updateError.message);
      return Response.json({ error: "تعذر تحديث بعض الاشتراكات." }, { status: 500 });
    }

    const { data: stillActive, error: activeError } = await supabase
      .from("celebria_subscriptions")
      .select("id")
      .eq("venue_id", subscription.venue_id)
      .in("status", ["trial", "active"])
      .is("archived_at", null)
      .limit(1);
    if (activeError) {
      console.error(`تعذر التحقق من اشتراكات الصالة ${subscription.venue_id}`, activeError.message);
      return Response.json({ error: "تعذر التحقق من حالة الصالة." }, { status: 500 });
    }
    if (!stillActive?.length) {
      const { error: venueError } = await supabase
        .from("celebria_venues")
        .update({ subscription_status: "expired" })
        .eq("id", subscription.venue_id);
      if (venueError) {
        console.error(`تعذر تحديث حالة الصالة ${subscription.venue_id}`, venueError.message);
        return Response.json({ error: "تعذر تحديث حالة إحدى الصالات." }, { status: 500 });
      }
    }
    expiredCount += 1;
  }
  return Response.json({ expired: expiredCount });
});
