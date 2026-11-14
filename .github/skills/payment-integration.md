# تكامل بوابة الدفع (للنقوط)

- استخدم بوابة عربية تدعم API مثل PayTabs أو MyFatoorah[reference:10].
- أنشئ Route Handler في `src/app/api/gifts/checkout` ينشئ جلسة دفع ويعيد رابط الدفع.
- بعد الدفع، استقبل Webhook للتحقق من الحالة وتحديث `gifts.payment_status`.
- لا تخزن بيانات البطاقات إطلاقًا؛ استخدم الحقول المستضافة (Hosted Fields) أو إعادة التوجيه الآمن.