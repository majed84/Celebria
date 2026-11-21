# Celebria

Celebria نظام SaaS عربي متعدد المستأجرين لإدارة صالات الأفراح، من المواعيد والحجوزات إلى دعوات الضيوف وتسجيل الحضور والتقارير. الواجهة تدعم العربية وRTL، وتستخدم Next.js App Router وTypeScript وTailwind ومكونات متوافقة مع shadcn/ui وSupabase.

## المتطلبات والإعداد

1. ثبّت Node.js 20 أو أحدث وأنشئ مشروع Supabase.
2. انسخ `.env.example` إلى `.env.local` وأدخل `NEXT_PUBLIC_SUPABASE_URL` و`NEXT_PUBLIC_SUPABASE_ANON_KEY` و`SUPABASE_SERVICE_ROLE_KEY` على الخادم فقط.
3. أضف أسرار المستودع التالية من **GitHub → Settings → Secrets and variables → Actions**: `SUPABASE_ACCESS_TOKEN` (رمز وصول Supabase)، و`SUPABASE_DB_PASSWORD` (كلمة مرور قاعدة البيانات)، و`SUPABASE_PROJECT_ID` (معرّف المشروع). عند دفع ملف هجرة إلى فرع `master`، يطبق GitHub Actions الهجرات المعلقة تلقائيًا عبر Supabase CLI. يمكن أيضًا تشغيله يدويًا من تبويب **Actions**. تتطلب جدولة انتهاء الاشتراكات امتدادي `pg_cron` و`pg_net`.
4. فعّل تسجيل البريد/كلمة المرور والهاتف/كلمة المرور في Supabase Auth، وضع بريد المسؤول الأول وكلمة مروره في `SUPER_ADMIN_EMAIL` و`SUPER_ADMIN_PASSWORD`، أو استخدم مستخدمًا موجودًا عبر `SUPER_ADMIN_USER_ID`.
5. شغّل `npm install` ثم `npm run seed:admin`. ينشئ الأمر الخطط الافتراضية الثلاثة، وينشئ مستخدم Auth الأول عند الحاجة، ثم يضيفه إلى جدول المسؤولين. لا يوجد تسجيل عام للمسؤولين.
6. شغّل التطبيق عبر `npm run dev` وافتح `http://localhost:3000`.

## انتهاء الاشتراكات

انشر `supabase/functions/expire-subscriptions` عبر Supabase CLI، واضبط أسرار الدالة `SUPABASE_URL` و`SUPABASE_SERVICE_ROLE_KEY`. قبل تشغيل وظيفة الجدولة، أضف في Supabase Vault سرّين باسم `celebria_expire_function_url` (رابط الدالة) و`celebria_service_role_key` (مفتاح الخدمة). تنشئ الهجرة مهمة يومية عند الساعة 02:00 UTC.

## تحديث مخطط قاعدة البيانات

لا تعدّل ملفات الهجرة التي سبق تطبيقها. لكل تغيير جديد في الجداول أو الأعمدة، أضف ملف SQL جديدًا برقم تالٍ داخل `supabase/migrations`، مثل `0003_add_column.sql`، ثم ادفع التغيير إلى `master`. تُنفذ الهجرات بالتسلسل مرة واحدة حسب سجل Supabase. اكتب تغييرات الحذف صراحةً في الهجرة وراجعها بعناية، لأنها قد تحذف بيانات موجودة. لا تُشغّل الهجرات من بدء التطبيق؛ تُشغّل مرة واحدة بواسطة GitHub Actions لتجنب تعارض نسخ التطبيق المتعددة.

## الدفع

لتمكين الهدايا، أضف `MYFATOORAH_API_KEY`، وحدد `MYFATOORAH_BASE_URL` عند الحاجة، واضبط `NEXT_PUBLIC_APP_URL`. وجّه إشعارات MyFatoorah إلى `/api/gifts/webhook`. تُستخدم صفحة الدفع المستضافة لدى البوابة، ولا يخزن Celebria بيانات البطاقات.

## التحقق

- `npm test` — اختبارات أولوية تجاوزات مزايا الخطة.
- `npm run lint` — فحوص ESLint.
- `npm run typecheck` — فحص TypeScript.
- `npm run build` — بناء إنتاجي.

## ملاحظات التهيئة والتحقق

حدث انقطاع `ECONNRESET` في أول محاولة لتنزيل الحزم؛ نجح التثبيت عند تقليل اتصالات npm المتوازية باستخدام `--maxsockets=1`. كما لم تعمل إضافة SWC الأصلية في بيئة Windows المستخدمة، لكن Next.js استخدم بديل WebAssembly وأكمل البناء بنجاح. لم تُنفّذ هجرات قاعدة البيانات أو اختبارات تسجيل الدخول الفعلية لعدم توفر مشروع Supabase وبيانات اعتماده في بيئة التطوير.

## مسارات الاستخدام

- صاحب الصالة: `/owner`
- العريس: `/groom`
- دعوة الضيف: `/g/[infoToken]`
- موظف الاستقبال: `/scanner`
- إدارة Celebria: `/admin/login`

لا يمكن التحقق من تسجيل الدخول أو عمليات قاعدة البيانات دون مشروع Supabase وبيانات بيئة صالحة. لا تشغّل ملف مفتاح الخدمة في المتصفح، ولا تضعه ضمن متغيرات `NEXT_PUBLIC_`.
