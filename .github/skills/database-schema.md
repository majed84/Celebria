# مخطط PostgreSQL

## الجداول
تبدأ أسماء جداول المجال بالبادئة `celebria_`:
- الهوية: `celebria_users`, `celebria_sessions`, `celebria_admins`.
- الصالات والاشتراك: `celebria_venues`, `celebria_venue_members`, `celebria_plans`, `celebria_subscriptions`, `celebria_venue_features`, `celebria_payments`.
- الحجوزات والضيوف: `celebria_bookings`, `celebria_grooms`, `celebria_guests`, `celebria_login_logs`.
- التفاعل: `celebria_gifts`, `celebria_congratulations`.
- التدقيق: `celebria_admin_audit_log`.

راجع `db/migrations/0001_initial.sql` فهو مصدر المخطط الفعلي. لا تفترض أعمدة أو علاقات من التوثيق وحده.

## عزل البيانات
- استعلامات التطبيق تمر عبر طبقة الخادم في `src/lib/db/client.ts`.
- تضبط المعاملة `app.user_id` ودور PostgreSQL `celebria_app`؛ سياسات RLS تحدد الصفوف المتاحة.
- تستخدم الوظائف المصرح بها بصلاحية الخدمة للوصول الإداري أو العمليات العامة المحددة فقط.
- أي استعلام خدمة يجب أن يتحقق صراحة من صلاحية المستخدم أو من الرمز العام قبل القراءة أو الكتابة.
- لا تضف صلاحية `BYPASSRLS` إلى دور التطبيق.

## تغييرات المخطط
1. لا تعدّل هجرة سبق تطبيقها؛ أضف ملفًا جديدًا بصيغة `NNNN_description.sql`.
2. اجعل كل هجرة قابلة للتطبيق مرة واحدة، وضمّن تغييرات الفهارس والقيود والسياسات التابعة.
3. طبّق محليًا عبر `npm run db:migrate`، ثم تحقق من التطبيق والاختبارات قبل نشرها.
4. للتهيئة الأولى استخدم `npm run db:setup`؛ لا تستخدمه لإعادة ضبط قاعدة بيانات موجودة.
5. راجع أي `DROP`, `DELETE` أو تغيير نوع قد يفقد بيانات قبل التنفيذ. لا يوجد ترحيل تلقائي لبيانات قواعد قديمة.

يحفظ `celebria_schema_migrations` أسماء الملفات المطبقة، ويستخدم المشغل قفلًا استشاريًا لمنع تشغيل مهاجرين متزامنين.
