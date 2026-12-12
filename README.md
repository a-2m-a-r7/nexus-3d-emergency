# NEXUS 3.0 — Emergency Simulation & Research Lab

[Public GitHub repository](https://github.com/a-2m-a-r7/nexus-3d-emergency) · [Vercel demo](https://nexus-3d-emergency.vercel.app) · [English project report](output/submission/NEXUS-3.0-Submission/NEXUS-3.0-Project-Report-EN.pdf) · [English presentation](output/submission/NEXUS-3.0-Submission/NEXUS-3.0-Presentation-EN.pptx)

## فريق المشروع

| الطالب | الرقم الجامعي |
|---|---:|
| Ammar Ahmed | 25030177 |
| Yousif Ahmed | 25030261 |
| Aya Mohamed Abdelmoniem | 25030226 |
| Ahmed Anter Mohamed Elsayed | 25030080 |
| Basem Elsayed Mostafa | 25030469 |

نسخة الويب تعمل بمحرك C++ الأصلي، ولكل زائر جلسة منفصلة. **حفظ جلسة الويب مؤقت** وقد يبدأ من جديد عند توقف الحاوية أو انتقال الطلبات لحاوية أخرى؛ استخدم نسخة سطح المكتب للحفظ المحلي الدائم. [تفاصيل النشر وحدوده](docs/cloud-deployment.md).

نسخة التسليم الجاهزة: اقرأ [دليل التشغيل والتسليم بالعربية](SUBMISSION-README-AR.md)، ثم شغّل `Start-NEXUS.cmd`. التقرير المصور وحزمة ZIP موجودان في مجلد `output` في نسخة العمل.

محاكاة تعليمية تفاعلية ثلاثية الأبعاد لإدارة بلاغات الطوارئ في مدينة خيالية. **C++17 هو مصدر الحقيقة الوحيد**: ترتيب البلاغات، حساب المسارات، تخصيص المركبات، الحركة، الوصول، إنهاء الخدمة، والإحصاءات كلها تتم في الـ backend. الواجهة تعرض الحالة الفعلية عبر REST polling، ولا تختلق حركة أو نتائج.

المشروع مخصص لمادة **Data Structures and Algorithms**؛ لا يتصل بخدمات طوارئ حقيقية ولا يصلح لاتخاذ قرارات استجابة حقيقية.

## ما الذي يعمل؟

- مدينة low-poly افتراضية من أربعة أحياء، فيها 100 تقاطع و179 طريقًا ثنائي الاتجاه وأربع محطات و6 مركبات: 3 Ambulances و3 Fire Trucks.
- Start / Pause / Resume / Reset وسرعة من `0.25×` إلى `20×`، وخطوة محاكاة ثابتة `0.1` ثانية.
- بلاغات تلقائية باستخدام `std::mt19937` وseed قابل للتكرار، وبلاغات يدوية مع تحقق من المدخلات.
- Graph بـ adjacency list وBinary Min-Heap وHash Table بـ separate chaining وDijkstra، كلها مكتوبة يدويًا ومستخدمة فعليًا.
- تخصيص أقرب وحدة مناسبة حسب تكلفة الطريق المفتوح، ثم حركة تدريجية على نفس المسار.
- إغلاق وفتح الطرق، وإعادة توجيه الوحدات أو إظهار `blocked` عند انقطاع المسار.
- واجهة عربية / English كاملة مع RTL/LTR وتفضيل محفوظ؛ تغيير اللغة لا يعيد ضبط التشغيل أو يرسل أوامر إلى المحرك.
- رسم متدرج للمسار الحقيقي، وعلامتا البداية والوجهة، وتركيز الكاميرا على البلاغ أو المركبة، وطي التنقل واللوحات وتكبير المدينة.
- Incident Center وVehicle Management وRoads & Routing وAnalytics وActivity Log ودليل استخدام باللغتين.
- معامل ازدحام لكل طريق يدخل في Dijkstra والحركة، وقواعد توليد بلاغات خاصة بكل حي، وخمسة سيناريوهات قابلة للتكرار.
- حفظ البلاغات والأحداث وsnapshots ونتائج التشغيل في SQLite، وفحص أحداث القرار والوحدات المرشحة واللقطات السابقة، وإعادة حتمية للتسجيلات المتوافقة للقراءة فقط.
- مساعد OpenAI اختياري داخل trusted Node service. المفتاح يظل في السيرفر، وباقي المشروع يعمل بدونه.

## إضافات NEXUS 3.0

- إعادة تشغيل حتمية للقراءة فقط: journal للأوامر، RNG checkpoints، اختيار الزمن والتشغيل والسرعة، مع كشف التسجيلات التالفة أو غير المتوافقة.
- عودة فعلية للمحطات بعد الخدمة، سياسة عودة غير قابلة للقطع بتكليف جديد، وإدارة استقبال المحطات والتعطل وإعادة التوجيه.
- ذروات ازدحام حتمية للأحياء وأحداث مرور مؤقتة، مع تثبيت تكلفة الطريق الذي دخلته المركبة حتى العقدة التالية.
- Benchmark Lab يقارن سياستين بنفس البذور، ويحفظ العينات والمقاييس وCSV؛ وتغطية المحطات تقارن الأساس والجشع والبديل البسيط على الرسم الفعلي دون تغيير التشغيل الحي.
- حقائق التحليل مرتبطة بأسماء وقيم المقاييس، وملخص محلي واضح دون OpenAI، وصفحات أحداث وحدود ذاكرة وترحيل SQLite إضافي.

المنهجية والحدود: [nexus3-methodology.md](docs/nexus3-methodology.md). التحقق والفجوات: [nexus3-verification.md](docs/nexus3-verification.md). CSV فعلي: [nexus3-benchmark.csv](docs/nexus3-benchmark.csv). التقارير الأقدم تخص مراحل NEXUS Mini 2 ولا تصف الحالة الحالية.

## المتطلبات

- Windows: Visual Studio 2022 مع **Desktop development with C++** و**C++ CMake tools for Windows** وWindows SDK.
- أو Linux/macOS مع C++17 compiler وCMake `3.20+`.
- Node.js `22.9+` وnpm. النسخة التي اختُبرت هنا: Node `25.8.0`، MSVC `19.44`، CMake `3.31.6`.
- أول `npm ci` يحتاج إنترنت. ملفات C++ الخارجية مثبتة داخل `backend/vendor/`؛ بناء C++ لا ينزّل حزمًا.
- متصفح يدعم WebGL. Chromium مطلوب فقط لاختبارات الواجهة.

## أسرع تشغيل على Windows

افتح PowerShell داخل مجلد المشروع:

```powershell
.\scripts\build.ps1
.\scripts\start.ps1
```

يفتح التطبيق على [http://127.0.0.1:5173](http://127.0.0.1:5173). السكربت الثاني يشغّل C++ وAI الاختياري ثم Vite؛ `Ctrl+C` يوقفها. لإهمال خدمة AI: ` .\scripts\start.ps1 -NoAI`.

إذا منعت سياسة PowerShell تشغيل السكربت، استخدم الأوامر المنفصلة أدناه أو نفّذ `powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1` لهذا التشغيل فقط.

## البناء والتشغيل يدويًا

الأوامر التالية تفترض وجود CMake في `PATH`، مثل Developer PowerShell for VS 2022. سكربت البناء السابق يكتشف مسار CMake داخل Visual Studio تلقائيًا.

```powershell
cmake -S backend -B backend/build -G "Visual Studio 17 2022" -A x64
cmake --build backend/build --config Release --parallel 4
ctest --test-dir backend/build -C Release --output-on-failure
.\backend\build\Release\nexus_server.exe
```

في terminal آخر:

```powershell
cd frontend
npm ci
npm run dev -- --port 5173 --strictPort
```

للـ production frontend: `npm run build` ثم `npm run preview -- --port 4173`. كلا Vite dev وpreview يوجهان `/api` إلى C++ على `127.0.0.1:8080`؛ لا تفتح `dist/index.html` مباشرة.

على Linux/macOS من جذر المشروع:

```sh
cmake -S backend -B backend/build -DCMAKE_BUILD_TYPE=Release
cmake --build backend/build --parallel 4
ctest --test-dir backend/build --output-on-failure
./backend/build/nexus_server
# terminal آخر
cd frontend && npm ci && npm run dev -- --port 5173 --strictPort
```

بناء Linux/macOS موثق لكنه لم يُنفّذ في بيئة Windows الحالية. يمكن تغيير منفذ ومسار قاعدة بيانات C++ عبر: `nexus_server 8080 backend/data/nexus.db`.

## مقارنة المسارات قبل انطلاق المركبة

عند تخصيص مركبة، يحسب C++ حتى أربعة مسارات فعلية باستخدام Yen وDijkstra. تُرسم البدائل تدريجيًا بألوان هادئة، ثم يبرز أقلها زمنًا بالسماوي، وبعد انتهاء المقارنة تنطلق المركبة على المسار نفسه. المقارنة عرض تعليمي وليست قياسًا لزمن تنفيذ الخوارزمية.

المدة الافتراضية ٤ ثوانٍ محاكاة. يمكن تغيير «مدة مقارنة المسارات» من الإعدادات بين ٠ و١٥؛ الصفر يلغي الانتظار. Pause يوقف المقارنة، والسرعة تؤثر فيها. إغلاق طريق يعيد حساب البدائل من عقدة آمنة، ولا يحرك المركبة خارج مسار C++. زمن المقارنة يدخل في الاستجابة والانشغال.

تقرير مراجعة NEXUS Mini 2 التاريخي: [completion-audit.md](docs/completion-audit.md).

## إعداد OpenAI الاختياري

انسخ `.env.example` إلى `.env` وضع `OPENAI_API_KEY` فيه محليًا. الملف مستبعد من Git. لا تستخدم اسمًا يبدأ بـ `VITE_` للمفتاح.

```powershell
node ai/server.mjs
```

تستمع الخدمة على loopback port `8081`. يرسل C++ إليها السؤال وsnapshot موثوقًا، وتستخدم [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create). النموذج الافتراضي `gpt-4.1-mini` ويمكن تغييره باستخدام `OPENAI_MODEL`. لا توجد أدوات تغيير حالة للمساعد. بدون مفتاح تظهر رسالة واضحة؛ ويمكن تشغيل simulation بالكامل.

الخدمة تقرأ ملف `.env` من مجلد المشروع عند كل طلب؛ حفظ المفتاح لا يحتاج إعادة تشغيل. تعرض صفحة المساعد حالة الخدمة وإعداد المفتاح عبر `/api/ai/status`، وزرًا لإعادة التحقق. هذه الحالة تؤكد وجود المفتاح فقط؛ صلاحية الحساب والرصيد تتأكد عند إرسال سؤال فعلي. متغيرات بيئة العملية لها الأولوية على ملف `.env`.

آخر اتصال حقيقي أعاد نفاد رصيد OpenAI؛ لم تتحقق استجابة فعلية ناجحة. الاختبارات تستخدم مزودًا محاكى صراحةً. استخدم «ملخص محلي فقط» لتجربة تحليل السجل دون طلب للمزود، أو فعّل الرجوع المحلي عند الفشل. وجود المفتاح لا يثبت توفر الرصيد.

## الاختبارات

نفّذ من جذر المشروع بعد بناء C++:

```powershell
ctest --test-dir backend/build -C Release --output-on-failure
node --test backend/tests/*.test.mjs
node --test ai/*.test.mjs
npm --prefix frontend run check:i18n
npm --prefix frontend run test:models
```

اختبار REST يشغّل backend مستقلًا على `18080` وقاعدة مؤقتة، ويتحقق من restart persistence. يستخدم خدمة AI محاكاة على منفذ اختبار مستقل؛ لا يعتمد على مفتاحك أو رصيدك.

لاختبارات المتصفح شغّل C++ على `8080` وVite على `5173` ثم:

```powershell
cd frontend
npx playwright install chromium
npm run test:e2e
```

إذا كان Chromium مثبتًا في مسار آخر، عيّن `PLAYWRIGHT_CHROMIUM_EXECUTABLE` للمسار الكامل قبل الاختبار. اختبارات المتصفح تعيد ضبط **التشغيل النشط**؛ التشغيلات التاريخية محفوظة. نتائج التحقق الحالية في [docs/nexus3-verification.md](docs/nexus3-verification.md).

## تجربة عرض قصيرة للدكتور

1. اضغط **Reset** ثم Configuration: seed `42`، interval `6`، initial delay `1`. فعّل Auto incidents ثم Start واختر `5×`. ستظهر بلاغات وتُخصَّص مركبات وتتحرك فعليًا.
2. اضغط Pause. أنشئ بلاغ `medical`، أولوية `P1`، تقاطع `N5`، خدمة `3` ثوانٍ. تظهر الحالة `pending` حتى Resume.
3. اختر وحدة من Response fleet لعرض مسارها وموقعها وETA. عند بدء التشغيل يضيء المسار الحقيقي.
4. Pause أثناء حركة الوحدة. افتح Roads & Routing، وافحص مسار الوحدة من Vehicle Management. أغلق طريقًا ضمن هذا المسار؛ مثال تشغيل جديد يدوي إلى `N5` يستخدم `R0` كأول edge.
5. Resume: الوحدة تنهي edge دخلته، ثم تعيد حساب Dijkstra من التقاطع التالي. راقب أحداث `reroute`؛ إذا انقطعت كل البدائل تظهر `blocked`، وفتح طريق يعيد المحاولة.
6. انتظر `on scene` ثم `resolved`. تبدأ الوحدة رحلة عودة للمحطة إذا كانت العودة مفعلة، ويتغير متوسط زمن الاستجابة وعدد البلاغات المنتهية من سجلات حقيقية.
7. افتح Analytics وActivity Log، ثم Reset. يبدأ run جديد وتبقى النتائج القديمة في Saved simulation runs.
8. اسأل AI عن سبب أولوية بلاغ أو قارن run IDs؛ بدون مفتاح ستظهر رسالة عدم الإعداد بينما تظل المحاكاة قابلة للاستخدام.

## السياسة والحدود

- بعد إعادة تشغيل السيرفر يبدأ run جديد بحالة نظيفة وإعدادات افتراضية؛ لا ندّعي استعادة محاكاة كانت نشطة. التشغيلات السابقة، إعداداتها، طرقها ونتائجها محفوظة في SQLite.
- Reset يحتفظ بإعدادات generator الحالية والـseed، يعيد الوقت والطرق والوحدات، ويعيد speed إلى `1×`، ويؤرشف التشغيل السابق دون حذف التاريخ.
- يتم الحفظ غير المتزامن كل ثانية حقيقية وعند الأوامر. قد يفقد الإغلاق القسري آخر ثانية أو آخر أوامر لم تُكتب بعد؛ الإغلاق الطبيعي لـ C++ يفرغ queue.
- المركبة تبقى مشغولة أثناء العودة، وتتاح عند محطة متوافقة يمكن الوصول إليها. تعطيل returnToStation يعيد سلوك التحرير في موقع البلاغ. لا يوجد physical traffic-flow model أو multi-unit incidents.
- كل الأزمنة بوحدة simulated seconds، بدقة خطوة `0.1s`. لا توجد بيانات مدينة حقيقية أو predictive AI.
- الذاكرة محدودة بـ ٥٠٠٠ بلاغ و٢٠٠٠ حدث حديث وqueue من ٦٤ snapshot؛ سجل الأحداث الكامل في SQLite بصفحات. polling ما زال يرسل snapshot كاملًا، والتاريخ على القرص ينمو عمدًا دون حذف تلقائي.
- WebGL وحجم مكتبة Three.js يؤثران في أول تحميل والأجهزة الضعيفة. يمكن دائمًا إدارة simulation من الشاشات الأخرى إذا تعذر WebGL.

## حل المشاكل

| المشكلة | الحل |
|---|---|
| Backend offline | شغّل C++ من **جذر المشروع** وافحص `/api/health` على `8080` |
| cmake غير معروف | استخدم `scripts/build.ps1` أو Developer PowerShell، وثبّت C++ CMake tools |
| المنفذ مشغول | أوقف نسخة NEXUS السابقة؛ Vite يستخدم `--strictPort` لتجنب تغيّر المنفذ بصمت |
| صفحة لا تحوي 3D | فعّل hardware acceleration / WebGL وحدث المتصفح |
| قاعدة البيانات لا تُفتح | تأكد من صلاحية الكتابة في `backend/data` أو مرّر مسار DB صالحًا |
| AI غير متاح | شغّل خدمة Node الاختيارية واضبط المفتاح server-side؛ لا يلزم ذلك للمحاكاة |
| Vite يعرض EPERM داخل sandbox | شغّل البناء من terminal عادي لديه صلاحيات مجلد OneDrive |

## بنية المشروع ومراجع المناقشة

```text
backend/include/     Graph, Heap, Hash Table, Simulation, Persistence
backend/src/         Engine + SQLite writer + REST server
backend/tests/       C++ core checks + isolated HTTP integration tests
backend/vendor/      Pinned cpp-httplib, nlohmann/json, SQLite sources
frontend/src/        React screens + R3F scene + API/types
frontend/tests/      Playwright integration scenarios
ai/                  Trusted optional OpenAI service + tests
scripts/             Windows build/start helpers
docs/                Architecture, API, algorithms, defense, verification
```

- [دليل الترقية ومصفوفة التحقق](docs/upgrade.md)
- [Architecture & simulation lifecycle](docs/architecture.md)
- [REST API](docs/api.md)
- [Data structures & Big-O](docs/data-structures.md)
- [Oral-defense questions and answers](docs/oral-defense.md)
- [Verification evidence and limitations](docs/verification.md)
- [Third-party source versions and licenses](docs/dependencies.md)

توزيع مقترح لفريق من أربعة: طالب للـ DSA والاختبارات، طالب للـ simulation وREST، طالب للـ R3F/React، وطالب لـ SQLite/AI والتوثيق. يراجع كل طالب مسارًا كاملًا من UI إلى بيانات backend قبل المناقشة.
