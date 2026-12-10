# بنية ForgeFuscator v7 — توثيق مفهوم أثناء Fork

> مكتوب أثناء دراسة الكود (fork من Eatfuscator 0.56.7 — MIT).
> يغطي: خط البناء، الـ VM، التخصيص العشوائي لكل بناء، وسلسلة Anti-Tamper.

---

## 1. خط البناء (Pipeline)

```
Lua / Luau source
      │
      ├─ 1. ماكروز EAT_ (EAT_STRING/NUMBER/FUNCTION/OPAQUE/SECRET/ASSUME/RAGEBAIT)
      │     + إزالة كتلة `if not EAT_OBFUSCATED` + رفض أسماء EAT_ مجهولة
      ├─ 2. Luau lowering (src/Parser/Luau.js) + تحسينات sugar
      ├─ 3. Compile to VM words (src/Vm/Compiler/*) — AST → كلمات VM
      ├─ 4. Image transforms (src/Vm/Image/*) — التخصيص العشوائي والختم
      ├─ 5. VM + host checks + flatten للـ loader (src/Steps/Flatten)
      ├─ 6. Compress + wrap (src/Envelope/*) — تغليف مضغوط
      └─ 7. سطر واحد + watermark اختياري
```

**مبدأ مركزي:** كل بناء يتحدد من `seed` واحد — `createRNG(seed)` يغذي كل
مراحل التخصيص العشوائي، فالبناء نفسه حتمي (`--setting seed:N`)، وكل بناء بدون seed
يختلف عن غيره.

---

## 2. بنية الـ VM (src/Vm)

### 2.1 المترجم (Compiler/)
- `ast.js / stat.js / expr.js / scope.js / capture.js / closure.js` — ترجمة
  AST إلى كلمات VM (لوحة تعليمات مخصصة، مو Lua bytecode).
- `verify.js` — تحقق من تمثيل العمليات؛ أي عملاند غير قابل للتمثيل يُرفض
  وقت البناء (لا إخراج مكسور).
- `assignment_refs.js` — تتبع مراجع الإسناد (lvalue) لضبط التصريف.

### 2.2 صورة الـ VM (Image/) — قلب التخصيص العشوائي
| ملف | الدور |
|---|---|
| `encoder.js` | تسلسل الكلمات إلى بايتات |
| `opcodes.js` | **تخطيط التعليمات يُخلط لكل بناء** — أي بايت يحمل الأوبكود وأي بايت يحمل operands يتغير بين بناءين (`getLayout()`، `iABC`، `fieldOf`) — بناءان لا يتشاركان ISA |
| `pool.js` | خلط الثوابت بين الـ protos (`shufflePool`) |
| `flow.js` | خلط تدفق القفزات + إعادة انتقالها (`shuffleFlow`) |
| `polymorph.js` | **ألياس أوبكود** — 49 نوع instruction غير-فرعية لها ألياس؛ تُطبَّع قبل dispatch |
| `cipher.js` | تشفير الثوابت (تغذية راجعة بين كتل 4 بايتات) + `digestWords` |
| `stackvm.js` | **الـ forge**: لكل كلمة وصفة طبخ (6–8 خطوات: ضرب، تدوير بايت، جمع بمفتاح — بالترتيبين) مشتقة من زوج لكل-prototype وموقع الكلمة |
| `dispatch.js` | `reorder / inject / tree / varyBodies` — بنية dispatch تُخلط |
| `tables.js` | **3–6 جداول أوبكود × 256 slot لكل بناء (slot0 محجوز)** — العدد يُسحب من بذرة البناء (v7) — جدول لكل دالة حسب جدول مجدول متوازن مخلوط |
| `branch.js` | أختام الفروع: إزاحة الفرع الحي تُختم بمفتاح الصورة + الـ prototype + موضع التعليمة + operand، وتُفك قبل dispatch مباشرة |
| `perm.js / feistel.js` | عناصر ترميز إضافية per-build |

### 2.3 المفسّر (Template/vm.lua — ~1187 سطر)
- حالات دالة عبر **4 shards** لكلام resident words (`vm_shard` / `vm_shardget`)
  — الكلمات مقسّمة عبر 4 مسارات متباعدة بدوران prototype.
- `vm_wordtag` — ختم سلامة لكل كلمة (مفتاح S-box + pc + pi + nonce) — فحص
  محلي وليس MAC تشفيري (المفتاح في العميل).
- `vm_forge` — ينفذ وصفة الطبخ لإعادة بناء الكلمات؛ فشل الـ forge → fallback
  للـ shards الاحتياطية ثم `vm_fail`.
- `vm_fail` — **تسميم دائم** ل-instance الـ VM: أي فشل يوقف كل شيء بعده حتى
  لو pcall التقط الخطأ.
- **3–6 جداول أوبكود لكل بناء** (v7 — كان 4 ثابتة) عبر آلية جدولة
  متوازنة مخلوطة — نفس الـ slot يختلف معناه بين دالتين، والـ VM يتحقق من
  كل selector مقابل العدد المُرسل في البيانات.
- تشفير محتوى: S-boxes مشتقة من `T_CODE_SALT` و `T_STR_SALT` و `al_isk/al_ik2`.
- `T_CODE_SALT = (al_code_salt + al_attest + al_atlas) % 16777216` —
  **ملح التشفير يأخذ من ناتج Anti-Tamper** (انظر §3) — حذف كتلة attest =
  مفتاح decode غلط = الناتج لا يفكّ برنامج نفسه.

### 2.4 Random VM — مخزون التخصيص العشوائي لكل بناء (قائمة)
1. تخطيط تعليمات الـ ISA (أي بايت = opcode).
2. قوائم أسماء الرموز والثوابت (`makeNameFactory`).
3. خلط الثوابت بين protos + خلط الفروع.
4. وصفات forge لكل كلمة (6–8 خطوات، ترتيب، معاملات).
5. ألياسات الأوبكود + بنية dispatch (reorder/inject/tree/varyBodies).
6. جداول الأوبكود (**3–6 ×256** — العدد per-build في v7) وجدول توزيع الدوال عليها.
7. تقطيع/خلط الكلمات عبر 4 shards + إزاحات الفروع.
8. أسماء المفاتيح (`makeKeyFactory` hex) + أسماء المتغيرات.
9. ملح attest وملح atlas وأسماء الفحوص (سلسلة seeded).
10. بنك الأسماء المشفّر (nameBank) + مفتاح تشفيره.
11. ترتيب وحدات الـ loader + كتل flatten.
12. الـ traps (تسلسلات فخاخ) والمراقب الزمني `T_TICK`.
13. البذرة عبر `createForgeRng(seed ^ 0x2f6b1d3)` لـ forge layout.

---

## 3. Anti-Tamper (سلسلة attest)

### 3.1 attest v1 + v2 (المرساة المركزية)
- **v1**: فحص بيئة المضيف — كل فحص يعيد `true` إذا مرافقه مفقود (تدهور
  لطيف بدل موته).
- **v2**: الفحوص **سلسلة** تغذي كلمة state متحركة:
  `h = h*33 + pass*salt[i] + i*5 (mod 2^4)` ابتداءً من كلمة مبذورة؛
  القيمة المتوقعة تُطوى (fold) وقت البناء → إعادة ترتيب/حذف/كذب على أي
  فحص = كلمة نهائية مختلفة.
- لقطة مرجعية لدوال المضيف تُؤخذ عند الإقلاع وتُعاد فحصتها دورياً **من
  داخل المفسّر** (ليس مرة واحدة) — تبديل `pcall`/`game`/`string.byte` أثناء
  التشغيل يُمسك في tick التالي.
- **النتيجة `h - expected` تُضاف إلى كود سalt المفسّر** → حذف الكتلة كاملة
  لا يزيل الحماية، بل يجعل مفتاح decode غلط (fail-closed).
- لا أسماء فحوص ولا عدّ ولا نص أحكام في الملف (vocabulary ممنوعة — تُفحص
 : `pcall/debug/attest/tamper/...` ككلمات كاملة).

### 3.2 خريطة API (atlas v3)
- `SERVICE_ATLAS` — خدمات + أعضاء (Players/GetPlayers, RunService/Heartbeat,
  … حتى24+ خدمة).
- مستويان مُقيَّدان: **الوجود** (≥24 خدمة present) و**الاتساق** (singleton،
  ClassName صحيح، parent صحيح، FindFirstChild يتفق، IsA يتفق) — لا قرار من
  إجابة واحدة؛ البوابة تُغلق فقط على مضيف "غني" يكذب.
- Instance.new يعرف الفئات التاريخية ويرفض الفئة المخترعة.
- حذف الـ atlas → artifact لا يقدر يفكّ (salt يعتمد عليه).

### 3.3 فخاخ ومسارات الخطأ
- `trap` modes: `error` (افتراضي) / `park` (حلقة لا تنتيجه تبدو كحلقة decode).
- **Fail-closed**: تدمير بنك الثوابت (`__V068__=nil`) **قبل** رفع الخطأ —
  logger الذي pcall يبقى بلا مواد.
- أخطاء opaque: الرسالة الفارغة `"",0` (لا brand، لا vocabulary) —
  والرسالة المسموّة `forgefuscator: no usable script environment` تظهر فقط
  لعدم بيئة قابلة للاستخدام.
- `vm_fail` يسمّم instance الـ VM (§2.3).

### 3.4 حماية الصورة وقت التشغيل
- ختم الفروع (branch seal) قبل dispatch.
- فحص resident words (`vm_wordtag`) + re-seal قبل كل dispatch.
- **تشتيت البايتكود**: وصفات forge تُنفَّذ فعلياً (transformations لا padding).
- تجزئة الـ cached words على4 shards مفتاحية يُفحص قبل dispatch.
- تعديل معزول للـ frame → checksum مرجَّح يرفضه قبل decompression (ليس
  authentication — موثّق بصراحة).

---

## 4. التغليف (Envelope)

1. الضغط الداخلي: **RFC1951 inflate حقيقي بـ Luau** (`__V0410__` في
   runtime.lua — stored/fixed/dynamic) — لا اعتماد خارجي.
2. الإطار الخارجي: **Zstandard حقيقي** (`=[=[EAT-` long bracket) عبر
   `EncodingService:DecompressBuffer` + `buffer` — يُشترط للحجم.
   بدونه: `--no-compress` / `--executor krnl|generic`.
3. إعادة تجميع الـ loader عبر `loadstring`/`load` (بدون حرف `loadstring`
   حرفيًا في الملف — يُركَّب من أسماء).
4. **Watermark** (افتراضي مفعّل): سطر تعليق واحد فوق سطر الكود الوحيد —
   v7: `-- This file was protected using ForgeFuscator v7 [https://github.com/z-7z/test]`
   (بنمط Luraph) — يُطفأ بـ
   `--setting watermark:false` أو `FORGEFUSCATOR_WATERMARK=0`.
   validate() يشترط: سطر كود واحد، BRAND موجود، لا version string، لا
   أسماء قوالب متبقية، لا حملات تصريح صغيرة، سلاسل closure ≥4…
5. **شكل الـ Build** (بنمط Luraph v15.2): الملف المضغوط =
   `return setmetatable({[0x..]=string.sub, … فتحات مضيف, _=bootstrap,
   l=[=[EAT- الإطار]=] , P=runner}, {M=جدول القوى 0..2^32, v=magic لكل
   بناء}):P()(...)` — والـ loader المفكَّك يحمل نفس الغلاف مع الـ canary
   في `l`. **Shell seal**: قبل فك بايت واحد، يتحقق الـ bootstrap من
   الهوية (magic + ثوابت M)، وعلامة `l` وطولها بالضبط، ونوع كل فتحة
   مضيف؛ ومحرّك P في المفكَّك يعيد الفحص بالقيم نفسها — أي بَرْم/قص
   للغلاف يفشل بنفس الحجر الصامت فحص الإطار.

---

## 5. دعم المنفّذات (Delta / Krnl / Roblox)

- المضيف الحقيقي = عميل حقيقي → البوابة (game/DataModel/atlas) تنجح طبيعياً.
- globals المُحقونة من المنفّذ (`getgenv`, `getrawmetatable`, `hookfunction`,
  file APIs…) **ليست كذباً عن DataModel** → تُقبل؛ مُثبتة بملفين جديدين
  في host matrix: `roblox-delta`, `roblox-krnl` (30/30 تنجح).
- `--executor` يتحكم بالـ **packaging فقط** (Zstd frame on/off) — لا طبقة
  حماية تُضعف أبداً.
- غير مُتحقق منه: تنفيذ حقيقي على عميل Delta/Krnl فعلي (الملفات تحاكي شكل
  البيئة فقط).

---

## 6. ما طوّرناه في v7 (هذه النسخة)

1. **إعادة هوية كاملة** → ForgeFuscator v7: watermark بستايل جديد، بنر CLI،
   رسائل runtime (`forgefuscator: …`)، بنك الأسماء المشفّر للبوابة،
   أسماء مسارات الأدوات (`.forgefuscator`)، package.json، README، CHANGELOG.
2. **دعم المنفّذات**: flag `--executor` + ملفا مضيفي delta/krnl + قسم
   في README.
2ب. **Random VM — عدد جداول الأوبكود صار per-build (3–6 بدل 4 ثابتة)**:
   مرساة البيانات `flat/count/slots` موجودة أصلًا، فغيّرنا فقط مصدر العدد
   (بذرة البناء) + حقيبة الجدولة + الاختبارات — كل بناء يحمل شكل ISA
   مختلف، و`--seed` يعيد نفس العدد حتميًا.
3. **توثيق البنية** (هذا الملف).
4. التحقق: `hosts.js` 30/30 · changelog/cli/macro tests ✓ · baseline suite
   1204 checks 0 failed.

## 7. حدود صريحة (كما في الأصل)

- Obfuscation وليس قفلًا: من يملك العميل يملك المفاتيح.
- الفحوص قابلة للتجاوز بتعديلات منسّقة (مذكور في الأصل بصراحة).
- التشفير للمراقبة لا للسرية — لا تضع أسرارًا في الكود المُسلَّم.
- `EAT_` prefix محفوظ كواجهة إدخال (توافق مع السكربتات الحالية) — ليس
  علامة مظهرية في المخرجات.
