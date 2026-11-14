celebria/
├── .github/
│   └── skills/
│       ├── database-schema.md          # محدّث
│       ├── auth-rbac.md                # محدّث (دور super_admin)
│       ├── qr-lifecycle.md
│       ├── payment-integration.md
│       └── admin-platform.md           # 🆕
├── src/
│   ├── app/
│   │   ├── (public)/
│   │   ├── (venue-owner)/
│   │   ├── (groom)/
│   │   ├── (scanner)/
│   │   ├── (admin)/                    # 🆕
│   │   │   ├── layout.tsx              # قالب الإدارة (شريط جانبي + حماية)
│   │   │   ├── admin/
│   │   │   │   ├── page.tsx            # لوحة القيادة (Metrics)
│   │   │   │   ├── venues/
│   │   │   │   │   ├── page.tsx        # قائمة الصالات + بحث + فلترة
│   │   │   │   │   └── [id]/page.tsx   # تفاصيل صالة + تفعيل مزاياها
│   │   │   │   ├── subscriptions/
│   │   │   │   │   ├── page.tsx        # كل الاشتراكات
│   │   │   │   │   └── plans/page.tsx  # إدارة الخطط والأسعار
│   │   │   │   ├── features/page.tsx   # كتالوج المزايا (Feature Flags)
│   │   │   │   ├── payments/page.tsx   # سجل المدفوعات والفواتير
│   │   │   │   └── settings/page.tsx   # إعدادات المنصة العامة
│   │   └── api/
│   │       └── admin/                  # 🆕 نقاط نهاية الإدارة (محمية)
│   ├── components/
│   │   └── admin/                      # 🆕 مكونات الإدارة
│   └── middleware.ts                   # محدّث (حماية /admin)
└── supabase/
    ├── migrations/
    │   └── 0003_admin_platform.sql     # 🆕 جداول وسياسات الإدارة
    └── functions/
        └── expire-subscriptions/       # 🆕 وظيفة مجدولة للانتهاء التلقائي