# منصة الإدارة العليا (Celebria Admin Console)

## الدور
- الدور الوحيد المسموح: `super_admin` (جدول celebria_admins مستقل).
- لا يوجد signup عام. يُنشأ أول admin يدويًا.
- كل تعديل يُسجل في celebria_admin_audit_log تلقائيًا.

## الصفحات الأساسية
1. Dashboard: عدد الصالات، الاشتراكات النشطة، الإيرادات الشهرية، تنبيهات التجديد.
2. Venues: بحث/فلترة/تعليق/تفعيل، تفاصيل كل صالة، تجاوز مزايا.
3. Subscriptions: تغيير خطة، تمديد، إلغاء، تحويل trial إلى active.
4. Plans: CRUD للخطط والأسعار والمزايا الافتراضية.
5. Features: كتالوج المزايا + تفعيل جماعي لصالات أو خطة.
6. Payments: سجل المدفوعات والمرتجعات.
7. Audit Log: سجل كل تعديل إداري (غير قابل للتعديل).

## قواعد صارمة
- كل Route Handler تحت /api/admin/* يجب أن يبدأ بـ `await requireAdmin()`.
- لا تُبنى أي ميزة في لوحات المستخدمين دون استدعاء `isFeatureEnabled` في الخادم.
- لا يُسمح بحذف صالة أو اشتراك نهائيًا (Soft delete فقط: status = 'cancelled' / 'archived').
- التجديد التلقائي: وظيفة Edge Function `expire-subscriptions` تعمل يوميًا وتحدّث الاشتراكات المنتهية.