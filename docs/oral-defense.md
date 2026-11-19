# أسئلة المناقشة وإجابات نموذجية

### 1. لماذا C++ هو مصدر الحقيقة؟

لمنع اختلاف الحركة أو تخصيص نفس المركبة من أكثر من واجهة. كل الأوامر تدخل REST handler، وتأخذ mutex نفسه الذي يستخدمه simulation worker. React يعرض snapshot فقط، ولا ينفذ Dijkstra أو dispatch محليًا.

### 2. أين الـ Graph المستخدم فعليًا؟

في `structures.hpp`: قائمة vertices وقائمة roads وadjacency list من IDs للطرق. Dijkstra يقرأها؛ حركة المركبات تعتمد على edge costs منها؛ `/api/city` يحولها إلى JSON، وR3F يرسم IDs والإحداثيات نفسها.

### 3. لماذا adjacency list بدل adjacency matrix؟

لأن شبكة المدينة sparse: 100 vertex و179 edge، فالتخزين O(V+E) بدل O(V²). يمكن المرور على الجيران فقط في Dijkstra. لم نستخدم matrix مخفية أو graph library.

### 4. كيف تستخدم Binary Min-Heap؟

البلاغات pending تدخل heap باستخدام comparator: severity الأقل أولًا، ثم created الأقدم، ثم incident ID الأصغر. `extract()` يعطي أول بلاغ للنظر في تخصيصه. `insert/extract` بتعقيد O(log P)، و`peek` O(1)، وbottom-up rebuild O(P).

### 5. كيف تمنع stale heap entries وdouble dispatch؟

نعيد البناء من canonical pending records عند تغير البلاغات أو الأولويات أو توافر المركبات أو شبكة الطرق، وبعد تعديل أولوية أو إلغاء. توجد entry واحدة لكل بلاغ. عند الحجز تتغير حالة المركبة والبلاغ atomically؛ المركبة لم تعد available لأي بلاغ تالٍ.

### 6. ماذا لو كان أعلى بلاغ أولوية لا يمكن الوصول إليه؟

يبقى pending بسبب واضح. نؤجله ونكمل بقية البلاغات، فقد توجد Fire Truck مناسبة لبلاغ حريق رغم عدم وجود Ambulance متاحة لبلاغ طبي. أولوية النظر تختلف عن اختيار وحدة ومسار.

### 7. أين Hash Table؟ وكيف تعالج التصادم؟

هي مالك سجلات `Incident` داخل Simulation. كل lookup/update في التخصيص والحركة والتفاصيل يستخدم `find(id)`. كل bucket يملك chain من key/value pairs؛ عند load factor أكبر من 0.75 نضاعف buckets ونعيد hashing. المتوسط amortized O(1)، والأسوأ O(I) إذا تصادمت كل المفاتيح. الاختبار يجبر هذا التصادم عمدًا.

### 8. لماذا Dijkstra؟ وما تعقيده هنا تحديدًا؟

الطرق ذات أوزان غير سالبة. نستخدم custom binary heap لمسافات `(distance,node)` مع lazy outdated entries، ولا نستخدم decrease-key. التعقيد المحافظ O(V+(V+E) log E)، والتخزين O(V+E). نعيد predecessors لبناء المسار بالترتيب، ونستبعد الطرق المغلقة.

### 9. هل تعدد queue entries في Dijkstra هو نفسه stale incident bug؟

لا. duplicate distance entries في Dijkstra مقصودة ونرفضها إذا لم تطابق أفضل distance. أما بلاغات dispatch فيجب أن يكون لها مرجع canonical واحد وحجز atomic، ونمنع ازدواجها بإعادة البناء والتحقق من الحالة.

### 10. كيف تتحرك المركبة فعلًا؟

لكل edge تكلفة زمنية. نزيد progress بنسبة dt/cost، ونحسب position بين إحداثيات التقاطعين. عند انتهاء edge نحمل الوقت المتبقي للـedge التالي. لا نستخدم frontend timer لتحديد الوصول، ولا نختلق مسارًا زخرفيًا.

### 11. ماذا يحدث لو أغلقنا طريقًا والمركبة فوقه؟

تظل قادرة على إنهاء الـedge الذي دخلته، ثم تعيد Dijkstra من التقاطع التالي. إذا انقطعت كل البدائل تصبح `blocked` وETA=null، مع احتفاظها ببلاغها. إعادة فتح طريق تستدعي المحاولة من جديد. هذه سياسة محاكاة معلنة وليست نموذجًا لحركة حقيقية.

### 12. هل Pause يوقف الحركة فقط؟

يوقف simulation clock نفسه، فلا تنشأ أحداث تلقائية ولا تتقدم الخدمة أو الحركة. العامل يبقى يعمل لقياس wall time، لكنه لا يستهلكه أثناء pause. Resume يعيد التقدم حسب speed. UI polling لا يؤثر في ذلك.

### 13. كيف تثبت أن التشغيل deterministic؟

اختباران ينشئان محاكاتين بنفس seed/config ويقدمان نفس عدد خطوات 0.1s؛ نقارن البلاغات والmetrics. نستخدم raw mt19937 draws وتحويلًا صريحًا، وترتيب ID ثابتًا للتعادل. تكرار clicks في أوقات مختلفة ليس السيناريو نفسه؛ يلزم نفس command timeline.

### 14. ما تعريف متوسط زمن الاستجابة؟

من creation إلى arrival، ويشمل انتظار وحدة متاحة والسفر. نقسم مجموع هذه الفروق على عدد arrivals، وليس على إجمالي البلاغات أو resolved فقط. قبل أول وصول نعرض null/شرطة بدل قيمة مختلقة.

### 15. كيف تحسب utilization؟

busy simulation time ÷ elapsed simulation time لكل وحدة، ويشمل مقارنة المسارات والسفر والخدمة والعودة والانتظار في حالة blocked. Fleet denominator هو الوقت × عدد الوحدات. توجد quantization بمقدار خطوة 0.1s.

### 16. ماذا تحفظ SQLite؟ وماذا لو أعدنا تشغيل السيرفر؟

تحفظ run snapshots والبلاغات والأحداث داخل transaction واحدة لكل snapshot، في writer thread مستقل. Restart يبدأ run جديدًا ويحتفظ بالتاريخ؛ تستخدم الإعادة التاريخية checkpoints للـ RNG والمركبات؛ لا نستأنفها كتسجيل حي عند restart. Reset يحتفظ بالتاريخ وإعدادات generator ويعيد الحالة النشطة.

### 17. لماذا writer thread؟

كي لا يحتفظ simulation mutex أثناء IO. الطلب يضع immutable snapshot في queue فقط. SQLite له mutex منفصل؛ revision guard يمنع snapshot أقدم من الكتابة فوق الأحدث.

### 18. ما دور AI؟ وهل يستطيع التحكم في المركبات؟

شرح وتحليل فقط. C++ يختار snapshot موثوقًا، وخدمة Node الموثوقة تحمل API key وتستدعي OpenAI. لا توجد tools لتنفيذ كلام المساعد. أي تغيير يمر عبر endpoint صريح وتحقق backend. غياب المفتاح لا يعطل simulation.

### 19. كيف تعرف أن المشروع ليس dashboard شكليًا؟

نغلق المتصفح، نرسل incident عبر REST، ونراقب worker يكمل الحركة والخدمة. Integration tests تشغل C++ الحقيقي وتتحقق من تغير position ثم وصول وحل البلاغ وSQLite restart. Playwright يضغط نفس أزرار المستخدم ويربط DOM بالـAPI وبالـmetrics.

### 20. ما أهم حدود المشروع؟

المدينة والازدحام تعليميان وليسا بيانات حقيقية. توجد عودة وإعادة تاريخية وتصفح أحداث، لكن لا multi-unit incidents أو preemption. الأولوية strict severity قد تجوّع الحوادث الأقل أهمية. حدود التشغيل ٥٠٠٠ حادث و٢٠٠٠ حدث حديث؛ التاريخ الكامل على القرص ينمو دون حذف تلقائي. snapshot polling لا يدّعي دعم خدمة كبيرة.


### 21. كيف تختلف الإعادة عن فيديو أو قائمة أحداث؟

نستعيد RNG والحقول الداخلية من أقرب checkpoint، ثم نطبّق الأوامر بترتيب tick/sequence ونستدعي نفس step في محاكاة مستقلة. نقارن الحالة الكاملة عند أزمنة متعددة، ونتحقق أن الحالة الحية لم تتغير. checksum لكشف التلف العرضي، وليس توقيعًا أمنيًا.

### 22. هل تقطع رحلة العودة لبلاغ جديد؟

لا. السياسة non-preemptive؛ المركبة مشغولة حتى تصل لمحطة متاحة ومتوافقة. عدم وجود محطة قابلة للوصول ينتج return_blocked. إغلاق طريق أثناء الحركة لا ينقل المركبة: تُنهي الطريق الذي دخلته ثم تعيد التخطيط.

### 23. كيف تثبت عدالة مقارنة السياسات؟

نفس السيناريو والبذرة والإعدادات والمدة ونفس توقيع الحوادث المولّدة. الاختلاف المحدد هو اختيار أقل تكلفة أو أقل رقم وحدة مؤهلة. نظهر عدد عينات الوصول وnull عند انعدامها، وCSV مطابق للسجل. لا نستنتج التفوق من تجربة واحدة.

### 24. ماذا تعني تغطية المحطات؟

عدد عينات الحوادث التي يمكن الوصول إليها بتكلفة Dijkstra لا تزيد عن الحد، مقسومًا على كل العينات. هي potential travel coverage وتستبعد طوابير الانتظار والخدمة وتنافس المركبات. المحطات المقترحة تخدم النوعين؛ الحالية تحتفظ بنوعها وإتاحتها. الجشع ليس ضمانًا للحل الأمثل.

### 25. كيف تمنع اختلاق حقائق AI؟

القسم المسجل يقبل أسماء مقاييس موجودة فقط ويعرض قيمها محليًا من السجل. الفرضيات والتوصيات نص منفصل غير مثبت ولا يُنفذ. الملخص المحلي مسمى بوضوح ولا يدّعي أنه OpenAI. الاختبارات محاكاة للمزود؛ الاستجابة الحقيقية الناجحة معلقة على رصيد الحساب.

## Bilingual NEXUS 3 demonstration

1. EN: Start a seeded normal run, pause during a vehicle route, close a future edge, resume, inspect safe rerouting, service and station return. AR: شغّل سيناريو ببذرة ثابتة، وأوقفه أثناء مسار مركبة، وأغلق طريقًا لاحقًا، ثم تابع إعادة التوجيه والخدمة والعودة.
2. EN: Reset to archive; select Historical replay, seek and change language/camera. Verify the new live run is unchanged. AR: أعد الضبط للأرشفة، اختر الإعادة التاريخية وغيّر الزمن واللغة والكاميرا؛ التشغيل الحي يبقى كما هو.
3. EN: Run Benchmark Lab with seeds42,202,404; show sample denominators and export CSV. AR: نفّذ معمل التجارب بالبذور نفسها، واعرض المقامات وملف CSV.
4. EN: Compare baseline/greedy/simple station coverage on the same samples; state its fleet/queue limitations. AR: قارن توزيعات المحطات على نفس العينات واشرح حدود الانتظار والأسطول.
5. EN: Choose local-only analysis and inspect metric citations; no provider request or state mutation occurs. AR: اختر الملخص المحلي وافحص أسماء وقيم المقاييس دون طلب للمزود أو تعديل المحاكاة.
