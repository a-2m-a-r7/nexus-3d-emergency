# NEXUS 3.0 - اقرأ هذا أولًا

نسخة تسليم Windows x64، بتاريخ 19 نوفمبر 2026. تحتوي على المصدر، ونسخة تشغيل مبنية، وتقرير عربي كامل، وصور فعلية ونتائج التجارب.

## فريق المشروع

| الطالب | الرقم الجامعي |
|---|---:|
| Ammar Ahmed | 25030177 |
| Yousif Ahmed | 25030261 |
| Aya Mohamed Abdelmoniem | 25030226 |
| Ahmed Anter Mohamed Elsayed | 25030080 |
| Basem Elsayed Mostafa | 25030469 |

رابط المستودع العام: https://github.com/a-2m-a-r7/nexus-3d-emergency
رابط العرض المنشور: https://nexus-3d-emergency.vercel.app
ملف العرض: NEXUS-3.0-Presentation-AR.pptx

## التشغيل السريع

1. فك ZIP بالكامل في مجلد قابل للكتابة، ولا تشغّله من داخل الأرشيف.
2. يلزم **Node.js 22.9 أو أحدث**. إذا ظهر خطأ MSVCP140/VCRUNTIME140، يلزم Microsoft Visual C++ Redistributable x64.
3. اضغط مرتين **Start-NEXUS.cmd**. تفتح الواجهة على http://127.0.0.1:5173/.
4. اترك نافذة التشغيل مفتوحة. Ctrl+C يوقف الخدمات التي بدأتها هذه النافذة. إغلاقها بالقوة قد يفقد آخر بيانات غير مكتوبة.

نسخة التشغيل تستخدم `runtime/nexus_server.exe` و`frontend/dist` وخادم Node محليًا دون `npm install`. ملف `runtime/data/nexus.db` يُنشأ عند أول تشغيل، وسجلات التشخيص في `runtime/logs`.

لمنع تشغيل خدمة التحليل الاختيارية:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-delivery.ps1 -NoAI
```

إذا كانت المنافذ مشغولة، أغلق النسخة القديمة أو استخدم:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-delivery.ps1 -WebPort 15173 -ApiPort 18085
```

## العرض المقترح

- شغّل سيناريو Normal، وأنشئ حادثًا، واعرض مقارنة المسارات ثم حركة المركبة.
- أوقف المحاكاة وأغلق طريقًا لاحقًا في المسار؛ تابع إعادة التخطيط من عقدة آمنة.
- راقب الوصول والخدمة والعودة إلى محطة متاحة.
- استخدم Reset ثم Historical replay لفحص التشغيل السابق دون تغيير الحالي.
- شغّل Benchmark Lab بنفس البذور، ثم حمّل CSV وقارن Station coverage.
- في صفحة المساعد اختر **Local summary only** لعرض حقائق السجل دون طلب للمزود.

## ملفات المراجعة

- `NEXUS-3.0-Complete-Guide-AR.pdf`: الدليل المصور الكامل؛ المصدر والكود والشرح والاختبارات والمناقشة.
- `backend/include/structures.hpp`: الأكواد الكاملة للهياكل والخوارزميات المطلوبة.
- `docs/submission/screenshots`: صور حديثة أصلية من التطبيق، غير مولدة.
- `docs/submission/validation.json`: نتائج التحقق بتاريخ التجهيز.
- `docs/nexus3-benchmark.csv` و`.json`: نتائج التجارب الفعلية المحفوظة؛ لها إعداداتها وتاريخها.
- `MANIFEST-SHA256.json`: بصمة كل ملف داخل الحزمة، عدا ملف البصمات نفسه.

## المصدر وإعادة البناء

المصدر الكامل موجود بجانب النسخة المبنية. لتعديله يلزم C++17/CMake وVisual Studio 2022 Desktop development with C++، ثم:

```powershell
.\scripts\build.ps1
.\scripts\start.ps1
```

بناء الواجهة من المصدر يحتاج `npm ci` وإنترنت لتنزيل الحزم في أول مرة. اختبارات المتصفح تحتاج Chromium. أما النسخة الجاهزة في الحزمة فلا تحتاج حزم الواجهة لتشغيلها.

## التحليل والحدود

الحزمة **لا تحتوي على مفتاح API أو قاعدة بيانات المستخدم أو ملف `.env`**. لمن يريد تشغيل OpenAI اختياريًا يمكن إنشاء `.env` محليًا من `.env.example`، دون وضع المفتاح في frontend. آخر فحص مزود حقيقي سابق أعاد نفاد الرصيد؛ لا ندّعي نجاحًا فعليًا جديدًا. الملخص المحلي والمحاكاة والتجارب تعمل دون مزود.

المشروع تعليمي لمدينة خيالية. لا يدّعي تشغيلًا إنتاجيًا متعدد المستخدمين أو توقع استجابة طوارئ حقيقية أو حل توزيع محطات أمثل عالميًا. تفاصيل الحدود في `docs/nexus3-methodology.md` و`docs/nexus3-gaps.md`.
