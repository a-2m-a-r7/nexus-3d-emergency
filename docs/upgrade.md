> Historical NEXUS Mini 2 report. Current NEXUS 3 verification: [nexus3-verification.md](nexus3-verification.md); current requirements/gaps: [nexus3-gaps.md](nexus3-gaps.md).

# NEXUS Mini 2 — دليل الترقية / Upgrade guide

## المدينة والواجهة

الشبكة الافتراضية هي **100 تقاطع و179 طريقًا ثنائي الاتجاه**، موزعة على السكني والتجاري والصناعي ووسط المدينة. توجد أربع محطات وست مركبات. الإحداثيات وIDs والطرق كلها من C++؛ الفجوة المركزية والشوارع الصناعية الممتدة جزء من الشبكة نفسها. المباني والحدائق والمعالم زخرفية داخل خلايا بعيدة عن الطرق، وتُرسم المباني والتفاصيل المتكررة باستخدام instancing.

يمكن اختيار 81 أو100 أو121 أو144 تقاطعًا من Configuration عند وجود تشغيل نظيف ومتوقف؛ شبكة36 تقاطعًا متاحة للتوافق واختبارات الانحدار. تغيير حجم الشبكة أثناء وجود بلاغات أو بعد تقدم الوقت يُرفض دون تغيير جزئي. Reset يحفظ التاريخ ويعيد الحالة النشطة؛ Scenario يبدأ run جديدًا بإعدادات محددة.

توجد أزرار طي التنقل، إخفاء اللوحات الجانبية، وتكبير مساحة المدينة. Focus on incident / Focus on vehicle ينقل إلى المدينة ويضبط الكاميرا على الموقع المؤكد، دون تحريك العنصر أو تغيير ساعة المحاكاة. Orbit وpan وzoom وreset تبقى متاحة.

## العربية وEnglish

زر **العربية | EN** ثابت في header ويستخدم typed dictionary في `frontend/src/translations.ts`. كل key يملك زوجًا مطلوبًا من English وArabic. `LanguageProvider` يضبط `html.lang` و`html.dir` ويحفظ `nexus.language` في localStorage فقط؛ لا ينادي REST ولا يعيد تشغيل poll أو clock أو Canvas ولا يغير selection.

البلاغات والحالات وأنواع الوحدات ومعرفات الطرق تبقى مستقلة عن اللغة. أوصاف المستخدمين وإجابات AI السابقة محتوى حر، فلا تُترجم أو تُعدّل تلقائيًا عند تبديل اللغة. الأحداث الجديدة تحمل `code` و`params` للعرض المترجم، مع إبقاء `message` الإنجليزية للتشخيص والتوافق مع السجلات القديمة. يتم عرض السجلات القديمة بوصف مترجم لنوع الحدث ومعرف العنصر بدل تقديم رسالة جديدة مختلقة.

`npm --prefix frontend run check:i18n` يتحقق من اكتمال الزوجين، تطابق placeholders، مفاتيح الحالات، مفاتيح `t()` الثابتة، وعدم وجود نصوص JSX أو labels ثابتة خارج الأسماء والمعرفات. `npm run build` ينفذ هذا الفحص إلزاميًا قبل TypeScript وVite. الأخطاء والرسائل والنماذج والدليل المضمن والمساعد تُعرض باللغة المختارة. Dialogs تدعم Escape وTab focus trapping.

## المسارات والحركة

- Dijkstra يعيد `nodes` و`roads` المرتبة و`cost` و`eta` و`status`. كل cost بوحدة **simulated seconds**؛ لا يعبّر عن دقائق واقعية أو مسافة.
- يحتفظ backend بآخر route preview مع `from/to/id/networkRevision/reason` ويعيد حسابه بعد تغير الطرق، ثم يسجل بيانات القرار. الواجهة لا تحسب بديلًا محليًا.
- الرسم يبدأ من موقع الوحدة المؤكد أو origin المحدد، ويتقدم على أجزاء graph بالترتيب خلال حوالي1.25 ثانية عرض. نسبة الرسم مؤثر بصري فقط، ولا تدخل في simulation time أو dispatch أو ETA.
- يظهر المسار السابق بالرمادي ويتلاشى لجزء من الثانية إذا بقي صالحًا. يُخفى فورًا إذا احتوى طريقًا مغلقًا. يبدأ المسار الجديد بعد استلام snapshot من C++.
- حلقة بيضاء للبداية وحلقة سماوية للوجهة الفعلية. الوجهة غير المتاحة تُميّز بالأحمر. عند إغلاق edge دخلته المركبة يُعرض الجزء الجاري فقط بالتحذير؛ لا يُرسم استمرار وهمي عبر الطرق المغلقة. الوجهة تظل موقع البلاغ، لا تقاطع إعادة التوجيه.
- backend يتتبع currentEdge وsegment وprogress وrouteVersion وموقعًا مشتقًا منها. الواجهة تنعّم فقط داخل edge واحد؛ عند تغير edge تنتقل إلى موقع backend المؤكد، دون اختصار قطري عبر مبنى. لا يوجد تنبؤ بحركة غير مؤكدة.

## الازدحام وقواعد الأحياء

`POST /api/roads/{id}/traffic` مع `{"factor":3}` يغير معامل الطريق إلى3. التكلفة المستخدمة في Dijkstra والحركة هي `baseCost × factor`. القيم المسموحة1–8، ويعيد1 الطريق إلى زمنه الأساسي. يبقى progress على الجزء المنجز كما هو؛ الزمن المتبقي يتأثر بالمعامل الجديد. الوحدات في منتصف edge تنهيه ثم تعيد الحساب من التقاطع التالي. أثناء انتظار إعادة التوجيه لا يُقدَّم ETA غير مؤكد، بل يكون null.

`districtGeneration` يفعّل قواعد أربعة أحياء، ولكل منها `weight` للتكرار النسبي و`medicalProbability` لتوزيع طبي/حريق. الأوزان تُطبّع على الأحياء ذات المواقع المسموحة، ثم يُختار node بالبذرة نفسها. عند تعطيله تُستخدم `medicalProbability` العامة واختيار المواقع العام. تُرفض القواعد التي لا تترك حيًا مؤهلًا ذا وزن موجب. هذه احتمالات تجريبية خيالية وليست إحصاءات فعلية.

كل Incident يسجل district وsource، وتحسب Analytics إجمالي البلاغات وعدد arrivals ومتوسط creation-to-arrival لكل حي. لا يُرتّب حي بلا arrivals كأنه حقق زمنًا صفرًا.

## السيناريوهات القابلة للتكرار

`GET /api/scenarios` يعيد IDs. `POST /api/simulation/scenario` مع `{"name":"isolated"}` يحفظ run الحالي ويبدأ run جديدًا **متوقفًا** من100 تقاطع، مع reset كامل للإعدادات والطرق والوحدات والأرقام العشوائية.

| ID | Seed | الإعداد الفعلي |
|---|---:|---|
| `normal` | 42 | افتراضي: فاصل18ث، تأخير5ث، توزيع أحياء |
| `simultaneous` | 202 | ثمانية بلاغات عند t=0، بمواقع وأنواع وشدة ثابتة، ثم مولد افتراضي |
| `main_closure` | 303 | إغلاق أربع وصلات مركزية مع بقاء بدائل، وتأخير ×3 على R1 |
| `high_demand` | 404 | بلاغ كل3ث، بداية بعد1ث |
| `isolated` | 505 | إغلاق كل مداخل الحي الصناعي، وبلاغ طبي في N66 لا تصل إليه وحدات الإسعاف الخارجية |

لا يُغيّر تحميل السيناريو إعدادات العرض أو اللغة. الوصول إلى السيناريو نفسه مع نفس خطوات الوقت والأوامر يعطي نفس النتائج؛ النقرات في wall time مختلف ليست replay مطابقًا. فتح مدخل للحي المعزول يجعل N66 قابلًا للوصول مجددًا، ويستأنف التخصيص عند تشغيل المحاكاة.

## Timeline وSQLite وAI

الأحداث قابلة للتصفية والفحص؛ dispatch يحتفظ بالوحدات المرشحة وأصل كل وحدة وإمكانية الوصول وتكلفتها، والوحدة المختارة ومسارها. reroute يسجل السبب والمسار الجديد والتكلفة. تُحفظ البيانات ضمن transaction snapshot نفسها دون IO داخل simulation mutex.

Analytics يعرض ملخصات السيناريوهات المحفوظة مع preset وseed والوقت والنتائج. Inspect saved snapshot يعرض بيانات وأحداثًا محفوظة **للقراءة فقط** ولا يصدر أوامر للمحاكاة المباشرة. هذه لقطة مسجلة وليست animated replay. replay الكامل يحتاج سجل أوامر وتوقيت/RNG كافيًا أو سلسلة snapshots غير قابلة للاستبدال؛ هو تطوير مستقبلي معلن.

AI يستقبل lastRoute وبيانات dispatch/reroute ومتوسطات الأحياء وملخصي تشغيلين اختياريين من C++. تُستبعد blocks الزخرفية من السياق، وتُحدّث تعليماته لشرح effective cost وأسباب التغيير وغياب العينات واختلاف مدد السيناريوهات. اللغة المطلوبة تمرر إلى الخدمة الموثوقة. لا توجد أدوات لتغيير الحالة. غياب المفتاح أو الخدمة لا يعطل المحاكاة. لم تُختبر مكالمة OpenAI مدفوعة حقيقية؛ اختُبر payload واللغة والردود والأخطاء ببدائل مزود معزولة، ومسار غياب المفتاح بخدمات محلية حقيقية.

## الأداء والحدود

مقارنة `(runId, revision)` تمنع snapshot قديمًا من الرجوع فوق الجديد. تُعاد مشاركة graph object عند عدم تغير networkRevision في **التشغيل نفسه**؛ لا يعاد استعمال طرق قديمة من run آخر ولو تطابق العداد. هندسة المباني والطرق ثابتة في React بين تحديثات المركبات، والمباني والتفاصيل المتكررة instanced. الرسم المتحرك يحدث عبر geometry refs دون React state لكل frame.

تم قياس تأخير طلبات snapshot محليًا تحت الطلب المرتفع؛ القيم الفعلية في [تقرير التحقق](verification.md). اختبارات المتصفح تفحص network outage، فتثبت الأرقام عند آخر حالة مؤكدة بينما يواصل C++ التقدم، ثم تعود إلى الحالة الحقيقية عند الاتصال. العينات المحلية ليست load benchmark إنتاجيًا أو ضمان FPS على كل جهاز.

لا يوجد physical traffic-flow model أو multi-unit incident أو عودة تلقائية للمحطة أو active-run restoration أو full replay. history وincident arrays تنمو داخل run؛ التشغيلات الطويلة تحتاج retention وpagination. البناء ما زال يعطي تحذير حجم bundle الخاص بـThree.js؛ لا يخفي هذا التحذير فشلًا في الاختبارات.

## English quick demonstration

1. Load **Simultaneous incidents**, start at5×, and select a vehicle. Use Focus to inspect its actual position.
2. Switch **العربية | EN** while paused or running. The live run and selected entity remain unchanged.
3. Open Roads & routing, calculate0→1, inspect R0, and set its traffic factor to8. C++ returns a more expensive alternative that avoids R0.
4. Close a road on a chosen route. Observe the backend-confirmed replacement and the progressive cyan drawing.
5. Load **Isolated industrial district**, request0→66, and observe `unreachable`. Reopen one district entrance to restore connectivity.
6. Inspect a dispatch event's recorded candidates, district averages, and a saved snapshot. Snapshot inspection is read-only.

See [verification.md](verification.md) for the acceptance matrix and the exact checks actually executed.
