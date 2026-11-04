# API على Render

إعدادات Render:

```text
Build Command: npm run setup
Start Command: npm start
```

أضف المتغيرات من Environment في Render ثم اختر Save, rebuild, and deploy:

```text
NODE_ENV=production
OBFUSCATOR_API_KEY=ضع-مفتاحًا-عشوائيًا-قويًا
PUBLIC_ORIGIN=https://cdn.zeox.xyz
OBFUSCATOR_RATE_LIMIT=30
```

المسارات:

```text
GET  /health
POST /api/obfuscate
POST /api/lease
```

فحص الخدمة:

```bash
curl https://YOUR-SERVICE.onrender.com/health
```

طلب تشفير خارجي:

```bash
curl -X POST https://YOUR-SERVICE.onrender.com/api/obfuscate \
  -H 'Authorization: Bearer YOUR_OBFUSCATOR_API_KEY' \
  -H 'Content-Type: application/json' \
  --data '{"source":"print(1)","options":{}}'
```

الرد يحتوي على `code`، وإذا كان `LUAU_SIGNING_PRIVATE_KEY` مضبوطًا فسيحتوي أيضًا على `signature`. شغّل قيمة `code` فقط في بيئة Luau، وليس JSON الكامل.

عند ضبط `LUAU_SIGNING_PRIVATE_KEY` يعيد API أيضًا `manifest` موقّعًا يحتوي على `artifactHash` و`optionsHash` و`runtimeVersion` و`layoutVersion`. يمكن التحقق من توقيعه باستخدام المفتاح العام المطابق قبل تسليم artifact للعميل.

للحماية الاختيارية من خلال Host Adapter استخدم `runtimeLease: true`. يجب على الـ adapter توفير الدالة `__luau_obfuscator_lease(buildId, artifactHash)` وإرجاع `true` فقط بعد طلب `/api/lease` والتحقق من توقيع Ed25519 وربط البصمتين. قيمة `artifactHash` هي SHA-256 للـ Luau bytecode المضمّن.

طلب إصدار تصريح:

```bash
curl -X POST https://YOUR-SERVICE.onrender.com/api/lease \
  -H 'Authorization: Bearer YOUR_OBFUSCATOR_API_KEY' \
  -H 'Content-Type: application/json' \
  --data '{"buildId":"32-hex-characters","artifactHash":"64-hex-characters"}'
```

طلبات الموقع من نفس نطاق Render لا تحتاج إلى إرسال المفتاح يدويًا. الطلبات الخارجية تحتاج رأس `Authorization`.

الخيار `runtimeStateChain` مفعّل افتراضيًا. يربط ترتيب قراءة verifier وengine وregions وpayload بحالة runtime قصيرة؛ إعادة الترتيب أو replay يوقف التنفيذ برسالة عامة. يمكن ضبطه إلى `false` فقط عند الحاجة إلى توافق خاص، ولا يضيف كشف Executor أو crash traps.

الخيار `lazyRegions` مفعّل افتراضيًا للـ payloads الكبيرة. سياسة adaptive تختار 2–8 مناطق حسب الحجم، وتبقي Hybrid والـ payloads الصغيرة على مسار أسرع. كل منطقة AEAD مستقلة وتُجمع بترتيب runtime قبل التحميل؛ هذا lazy regions وليس فك constants منفردة، لأن فك constants الحقيقي يتطلب VM مخصصًا.

للحماية الانتقائية استخدم `sensitiveProfiles: true` مع markers صريحة:

```lua
--!protect calculate
return (...) * 7
--!protect-end
```

تُحوّل المنطقة إلى region مستقلة وتُحمى بنفس AEAD/HKDF/state chain. العلامات المتداخلة أو غير المغلقة تُرفض، ولا يتم تخمين حدود الدوال. عند تعطيل الخيار تبقى العلامات تعليقات عادية.

لقياس الأداء محليًا قبل النشر:

```bash
npm run benchmark -- ./script.luau 3
```

يعرض الأمر حجم الخرج و`min/median/p95/max` لزمن البناء. توجد أيضًا fuzz suite ثابتة تغطي الجداول، closures، coroutines، metatables، typed Luau، والـ Hybrid modes.

للسكربتات التي تتجاوز 128 KiB يختار النظام profile خفيفًا ويعطّل Control Flow فقط؛ AEAD وHKDF وAnti-Tamper وRuntime State Chain وlazy regions تبقى مفعّلة. هذا القرار تلقائي لمنع كلفة startup/FPS غير الضرورية.

يوجد أيضًا prototype منفصل لـ Custom VM في `server/core/custom-vm.js` يدعم حاليًا تعبيرات حسابية بسيطة و`print` فقط، مع opcode permutation لكل Build. لا يتم تفعيله على الإنتاج؛ أي Luau غير مدعوم يعود للمسار الرسمي بدل كسر التوافق. توسيعه ليغطي closures وcoroutines وmetatables يتطلب compiler وruntime مستقلين واختبارات إضافية.
