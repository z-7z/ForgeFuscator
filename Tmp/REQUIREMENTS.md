# متطلبات وملخص مشروع CRYPT / LuaU Studio 3 — نسخة احتياطية مضمّنة

> هدف الملف: نسخة مركزية لكل متطلبات المشروع محفوظة على GitHub حتى لا تضيع.
> المستودع: `z-7z/test` (خاص) — الفرع الحالي: `arena/7caf6a4a-test` — الأساس: `ff5731d` من `main`.
> آخر دمج: PR #97 (`feat/v3.13.42.1-vm-upvalue-ref`).
> لإعادة التحميل: `git clone https://github.com/z-7z/test.git` ثم `git checkout arena/7caf6a4a-test`.

---

## 1. نظرة عامة

مشروع أداة تشويش LuaU/Luau (obfuscator) اسمه **CRYPT / LuaU Studio 3**:

- **مترجم رسمي Luau 0.744** مع **bytecode إصدار 14** (لا parser جزئي — المترجم الرسمي هو مصدر الحقيقة).
- تشغيل البايتكود عبر **VM مشتق من Fiu** (commit `fa1983d39f11f2b650b871d7a2d4e3b4c3e4ef2b`).
- تشفير **ChaCha20-Poly1305 حقيقي** عبر `node:crypto`، وفك وتحقق في Luau **دون loadstring**.
- واجهة ويب ثابتة داخل `web/` (index.html + app.js + style.css فقط — بدون مكتبات أو خطوط خارجية) + خادم Node محلي.
- لا حزم npm مطلوبة لتشغيل الخادم (devDependency واحد فقط `concurrently`).
- لا يحتاج مفاتيح API أو خدمات سحابية.

## 2. المتطلبات الأساسية للتشغيل

- **Node.js 20+** (التحقق الرسمي على Node 22/24).
- على Linux/macOS: `unzip`.
- الأوامر:
  ```sh
  npm run setup    # ينزّل Luau 0.744 + darklua v0.19.0 مع تحقق SHA-256 إلى .tools/
  npm start        # http://127.0.0.1:3000 (غيّر PORT إذا كان المنفذ مشغولًا)
  npm test         # node --test tests/*.test.js
  ```
- متغيرات بديلة للأدوات: `LUAU_COMPILE` / `LUAU_RUN` / `DARKLUA`.
- حد الملف في الواجهة: **1 MiB**، حد طلب HTTP: **2 MiB**.

## 3. البنية (هيكل الملفات — 153 ملف)

```
├── index.js                  # الواجهة العامة: obfuscate, compile, signing, RIGHTS_WATERMARK
├── cli.js                    # CLI كامل بالأعلام
├── server/http.js            # خادم محلي loopback-only (127.0.0.1)
├── server/core/              # قلب المنطق (27 ملف):
│   ├── obfuscator.js         # المُشوش الرئيسي
│   ├── compiler.js           # تغليف المترجم الرسمي
│   ├── options.js            # تحقق صارم من الخيارات + PRESETS
│   ├── key-circuit.js        # دائرة اشتقاق المفتاح (64–128 عملية/بناء)
│   ├── key-parts.js          # أجزاء المفاتيح
│   ├── encrypt… (عبر constants) / serializer / symbols / rng
│   ├── control-flow.js, string-scatter.js, anti-constant.js, compress.js
│   ├── hybrid.js, custom-vm.js, opcode-remap.js, signing.js, lease.js
│   ├── rate-limit.js, api-auth.js, session-auth.js
│   ├── performance-policy.js, performance.js, region-policy.js
│   └── runtime-guards.js, tools.js, backend-execute.js
├── web/                      # الواجهة فقط: index.html, app.js, style.css
├── api/                      # handlers لـ Vercel: health, obfuscate, lease
├── tests/                    # ~80 ملف اختبار (node --test) + اختبارات .lua
├── scripts/setup.js          # تنزيل الأدوات + تحقق SHA-256
├── scripts/benchmark.js      # npm run benchmark -- ./script.luau 3
├── runtime/                  # aead.luau, kdf.luau, vm.lua (المحرك المحمّل)
├── lua_encryptor/src/        # مكونات اللوا (anti_dumper, anti_tamper, control_flow, encryption, key_derivation, vm, vm_generator, init)
├── Simples/v1.0.x/           # نسخ بسيطة قديمة (obfuscate.lua + source.lua)
├── licenses/                 # تراخيص الطرف الثالث (إلزامية عند إعادة التوزيع): Fiu, Luau, darklua
├── examples/demo.luau
├── tools/security-audit.js
├── toolchain.json            # إصدارات وروابط و SHA-256 لكل الأدوات
├── Dockerfile, railway.json, .railwayignore
├── .github/workflows/ci.yml  # CI: ubuntu-24.04 + Node 24 + 3 مرات npm test + pipefail
└── الوثائق: README.md, AGENTS.md, API.md, DEPLOYMENT.md, FRONTEND-GUIDE.md,
             PATCH-NOTES.ar.md, VERIFICATION.md, TEST-RESULTS.ar.txt
```

## 4. خيارات التشويش (كلها boolean ما لم يُذكر، تُتحقق صارمًا في `server/core/options.js`)

### مفعّلة افتراضيًا
| الخيار | الوصف |
|---|---|
| `antiTamper` | فحص إضافي لبصمة bytecode بعد فك التشفير (التحقق الأساسي دائم Regardless) |
| `renameVM` | تغيير أسماء حقول VM الداخلية عشوائيًا |
| `hideVM` | تحميل الـ VM من منطقة مشفّرة موثّقة (أوقف رسائل خطأ تحمل اسم المحرك) |
| `runtimeStateChain` | ربط ترتيب قراءة الأظرفة بحالة قصيرة — إعادة الترتيب/Replay يوقف التنفيذ |
| `lazyRegions` | تقسيم الـ payloads الكبيرة إلى مناطق AEAD مستقلة (adaptive 2–8 مناطق) |

### اختيارية (معطلة افتراضيًا)
| الخيار | CLI | الوصف |
|---|---|---|
| `antiHook` | `--anti-hook` | فحص مصدر الدوال القياسية + فحص `debug.gethook()` عند الإقلاع |
| `antiLogger` | `--anti-logger` | كشف Sandbox Loggers (هوية builtin، توقيت نسبي، انجراف الهوية) + tokens وهمية |
| `traceResistant` | `--trace-resistant` | كل حالة runtime داخل جداول ثابتة (getlocal لا يشوف القيم) |
| `coroutineIsolate` | `--coroutine-isolate` | تنفيذ البايلود داخل coroutine معزولة |
| `antiDumper` | `--anti-dumper` | حارس توقيت + Memory Wipe + Sinkhole Slots + تحرير فوري للنص |
| `antiConstant` | `--anti-constant` | إخفاء ثوابت النصوص (جمع موقعي + XOR متعدد البايتات) |
| `decoys` | `--decoys` | مناطق وهمية ترفع E53 عند الاستدعاء المباشر |
| `bogusFlow` | `--bogus-flow` | فروع شرطية مستحيلة منطقيًا تكبّر خرائط الـ decompiler |
| `stringSplit` | `--string-split` | تقطيع النصوص الحرفية إلى شظيتين مدموجتين وقت التشغيل |
| `controlFlow` | `--control-flow` | تسطيح تدفق التحكم (المصادر المؤهلة فقط) |
| `controlFlowPartial` | `--control-flow-partial` | رفع سقف التسطيح إلى 96KB/1024 سطر/96 دالة مع تراجع آمن |
| `randomVM` | `--random-vm` | تصريف مصادر مدعومة لـ bytecode VM مخصص لكل بناء (أوبكودات مخلوطة، ترميز مقنّع، سجلات عشوائية، ديكوي) |
| `doubleEncryption` | `--double-encrypt` | طبقة ChaCha20-Poly1305 ثانية (مفتاح مشتق HKDF مستقل) |
| `tripleEncryption` | (مستوى max) | طبقة ثالثة: تقسيم المفتاح على دائرتين مستقلتين (XOR) + غلاف AEAD ثالث |
| `quadEncryption` | — | طبقة رابعة (موجود في tests/quad-encryption.test.js) |
| `integrityHmac` | — | مانيفست سلامة مختوم — تعديل bootstrap يفشل بـ E70 (يُعطّل compact) |
| `nativeExec` | — | تشغيل البايلود كنص مشفر عبر loadstring (سرعة Luau الأصلية، robloxMode يعطّله) |
| `silentCorrupt` | `--silent-corrupt` | إرجاع بايتات فاسدة بصمت بدل خطأ E53 |
| `watermark` | `--watermark <id>` | بصمة عميل في ترويسات المقاطع وبايتس الديكويز |
| `antiEnvProbe` | — | التقاط هوية دوال البيئة الحرجة والتحقق عند كل نقطة فحص (E63) |
| `sensitiveProfiles` | — | حماية مناطق `--!protect` صريحة كـ regions مستقلة |
| `runtimeLease` | — | يتطلب توقيع lease من host adapter (`__luau_obfuscator_lease`) |
| `hybrid` | — | مناطق عبر native bytecode adapter إن توفر، وإلا source loadstring موثّق |
| `robloxMode` | `--roblox` | بدون loadstring/setfenv/getfenv — يعطّل nativeExec تلقائيًا |
| `compact` | `--compact` | مفكك رموز واحد مشترك + مناطق padding أقل (التشفير كما هو) |
| `compress` | `--compress` | ضغط LZSS لكل منطقة قبل الختم، فك بعد نجاح Poly1305 |

### تعطيل الافتراضيات
- `--no-anti-tamper` (antiTamper=false)، `--no-state-chain` (runtimeStateChain=false)، `--no-lazy-regions` (lazyRegions=false)
- `--visible-vm` → hideVM=false

### مستويات الحماية (`--protection fast|balanced|max|roblox`)
- **fast**: compact + compress
- **balanced**: controlFlow + antiDumper + antiConstant + compact + compress + antiEnvProbe
- **max**: balanced + stringSplit + decoys + bogusFlow + antiHook + sensitiveProfiles + randomVM + doubleEncryption + antiEnvProbe (+ tripleEncryption, coroutineIsolate, traceResistant حسب الوثائق)
- **roblox**: robloxMode + antiDumper + antiConstant + decoys + compact + compress + antiEnvProbe
- أي خيار صريح يتجاوز قيمة المستوى.

### Presets (`--preset balanced|max|roblox`) — أزرار سريعة في الواجهة
مختلفة قليلًا عن مستويات الحماية (مذكورة في README): balanced = توازن حجم/حماية، max = أقصى حماية، roblox = مضيفات مقيدة.

### أخرى
- `--seed <value>` (حتى 64 حرفًا): حتمية بنية طبقات التشويش فقط — مواد التشفير والمفاتيح و nonce تبقى CSPRNG دائمًا.
- `--watch`: إعادة بناء تلقائي عند تغيير الإدخال.
- الحدود: ≥128KB تختار profile خفيف وتعطّل Control Flow تلقائيًا (AEAD وHKDF وAnti-Tamper وState Chain وlazy regions تبقى).

## 5. قواعد التشفير (الوثيقة الأساسية)

- **ChaCha20-Poly1305** حقيقي لكل ظرف: مفتاح 256 بت + nonce 96 بت + tag 128 بت عشوائية لكل إخراج.
- **AAD ثابت = `LUAU-VM:3`** (مربوط الآن أيضًا بدور المقطع وترتيبه وطوله و بصمة البناء).
- كل ظرف payload بمفتاح فرعي مستقل عبر **HKDF-SHA256** مع salt عشوائي لكل بناء.
- **مفتاح الرئيسي لا يلمس البيانات** ويُمحى بعد كل اشتقاق.
- التحقق الإلزامي قبل تمرير أي bytecode إلى الـ VM.
- **13-bit Poly1305 limbs** لدقة الضرب تحت Luau float.
- الترميز: URL-safe radix-64 عشوائي (يقلل الـ escapes بدون لمس AEAD).
- **القيم الحقيقية للـ errors** (E17، E42، E44، E45، E46، E53، E63، E70، E75، E91…) — بدون لصق اسم المحرك.
- الصدق العلمي: لا حماية مطلقة للمفاتيح داخل برنامج يعمل على جهاز الخصم؛ checksum ليس توقيعًا رقميًا؛ Poly1305 لا يمنع من استخرج المفتاح. **لا تضع أسرار خادمية في LuaU.**

## 6. القواعد المُلزَمة أثناء التعديل (من PATCH-NOTES وAGENTS)

- **قاعدة 1**: ChaCha20-Poly1305 / HKDF-SHA256 / Poly1305 **لم تُلمس** — أي تعديل يبقى فوقها فقط.
- **قاعدة 3**: لا خيارات جديدة ولا تغيير افتراضيات بدون سبب — سلوك البناء الافتراضي لا يتغير.
- رفض bytecode غير الإصدار 14 قبل الإنتاج.
- لا تنفيذ لكود الإدخال أثناء التشويش.
- الفشل آمن دائمًا: أي مصدر خارج مجموعة randomVM يرجع كاملًا للبناء العادي.
- إعادة توليد محدودة: ≤4 محاولات بمواد جديدة، والبناء المبذّر يفشل بصوت عالٍ.
- اختبارات CI تحتاج `set -o pipefail` (إصلاح صدق CI — بدونه الفشل يختفي خلف tee).
- البنية: واجهة في 3 ملفات فقط، خادم loopback-only، worker بمهلة، تحقق SHA-256 للتنزيلات.

## 7. CLI

```sh
node cli.js input.luau output.luau [flags]
# الأعلام: --roblox --compact --compress --decoys --bogus-flow --string-split
#   --control-flow --control-flow-partial --anti-hook --anti-logger --trace-resistant
#   --coroutine-isolate --anti-dumper --anti-constant --random-vm --double-encrypt
#   --visible-vm --no-anti-tamper --no-state-chain --no-lazy-regions
#   --preset balanced|max|roblox  --protection fast|balanced|max|roblox
#   --seed <value>  --watch
```
- يرفض الكتابة فوق ملف موجود (flag `wx` في البناء الأول).
- input ≠ output إلزامي.

## 8. API والنشر

### المسارات
- `GET /health` — فحص الخدمة
- `POST /api/obfuscate` — `{source, options}` → `{code, signature?, manifest?}`
- `POST /api/lease` — `{buildId, artifactHash}` → توقيع Ed25519 (runtimeLease)

### إعدادات منصات
- **Local**: `npm run setup && npm start` → 127.0.0.1:3000
- **Render**: Build `npm run setup` / Start `npm start` + متغيرات: `NODE_ENV=production`, `OBFUSCATOR_API_KEY`, `PUBLIC_ORIGIN`, `OBFUSCATOR_RATE_LIMIT=30`, اختياريًا `LUAU_SIGNING_PRIVATE_KEY`
- **Railway**: `railway.json` موجود (Build: setup، Start: `npm start`)
- **Docker**: `docker build -t luau-obfuscator . && docker run -p 3000:3000 luau-obfuscator`
- **Vercel**: `vercel-build` = setup؛ نموذج serverless غير مناسب للخادم الطويل — استخدم `api/` فقط مع `PUBLIC_ORIGIN` و bearer token
- **CDN**: `npm run cdn:start` (PUBLIC_DOMAIN=cdn.zeox.xyz)

### الأمان عند النشر العام
- `API_AUTH_TOKEN` (Bearer في Authorization)
- rate-limit مدمج (`server/core/rate-limit.js`)
- `PUBLIC_ORIGIN` لـ CORS الدقيق
- الخادم مصمم loopback-only — أي نشر عام يحتاج authentication + rate limiting

## 9. الاختبارات والتحقق

- **91 اختبارًا ناجحًا، 0 فاشلة** (TEST-RESULTS.ar.txt): الأصلية 58 + بعد التعديل 91 — الأمر: `node --test tests/*.test.js`
- VERIFICATION.md: 43 اختبارًا مذكورًا (AEAD بطول 0..8192، تغيير ciphertext/key/nonce/tag، متجهة ثابتة مولّدة بـ Python cryptography)
- CI: `ubuntu-24.04` + Node 24 + كاش `.tools` + **3 مرات** `npm test` + `pipefail` + نشر الفشل في PR summary
- الاختبارات تنفّذ الناتج فعليًا في Luau (وليس فحص صياغة) في أوضاع: VM مشفّر، VM مضمّن، Hybrid
- حجم: `print("Hello")` → 102990 → 49744 بايت (≈ −52%)، Hybrid بدون مناطق VM → 7354 بايت
- fuzz suite: جداول، closures، coroutines، metatables، typed Luau، Hybrid modes
- مقياس أداء: `npm run benchmark -- ./script.luau 3` (حجم + min/median/p95/max)
- ملفات اختبار لافتة: vm-*.test.js (تغطية VM)، security-audit، seeded-builds، compatibility-matrix، fuzz-compatibility، website-parity…

## 10. حدود الدعم (مهم — وعود غير مقدمة)

- المترجم Luau 0.744 وbytecode 14 فقط — ليس وعدًا بإصدارات مستقبلية.
- **غير مدعوم**: class bytecode 100؛ ثوابت integer بدون مكتبة integer في المضيف.
- **غير مختبر**: خدمات Roblox الفعلية، native `__namecall`، مضيف bytecode native حقيقي.
- قد تختلف: debug/getfenv/setfenv، تتبع الأخطاء، هوية coroutines تحت الـ VM.
- تُمحى الأنواع (ليست type checker)؛ generics وcontinue وinterpolation وgeneralized iteration مدعومة.
- مكتبات `buffer` و`bit32` مطلوبة.
- إخفاء VM ليس مطلقًا؛ من يملك الجهاز يملك المفاتيح (كما في الناتج).
- الحدود العملية: نص السكربت الأخير يجب أن يظهر لحظة التحميل؛ أجزاء bootstrap بعضها محلية.
- التراخيص في `licenses/` إلزامية عند إعادة التوزيع.

## 11. أهم ما جاء في آخر الإصدارات (PATCH-NOTES — v3.13.x)

- **v3.13.42.1**: vm upvalue ref (آخر دمج — PR #97).
- **v3.13.21**: قراءة/إسناد `t[k]` + سلاسل مختلطة/متداخلة + print متعدد الوسائط داخل randomVM + إصلاح صدق CI (pipefail) + إصلاح ترتيب قطع البايتكود المبعثر (E91 — باج كامن منذ v3.13.15).
- **v3.13.20**: جداول constructors + عامل الطول `#t` في randomVM (أمران جديدان: MAKE_TABLE, LEN).
- **v3.13.19**: رفع سقف مجموعة randomVM من 2048 إلى **32768 حرفًا** + حارس مساحة القفز 16-bit.
- **v3.13.18**: خيار `nativeExec` (سرعة Luau الأصلية مقابل أسهل dumpًا).
- **v3.13.17.x**: إصلاح ترتيب ظرف المحرك E44 في Max + إصلاح أسماء الخيارات في واجهة مستوى الحماية.
- **v3.13.17**: integrityHmac (E70).
- **v3.13.16**: دائرة ARX لاشتقاق بذرة الماسك (Anti-Decoder).
- **v3.13.15**: تشتيت بايتكود randomVM (قطع 2–5 + decoys + table.concat بفهارس).
- **v3.13.12.1**: تراجع Key Ratchet بالكامل (E53) — يُعاد لاحقًا بتصميم read-number-anchored.
- **v3.13.11**: Memory Wipe + Sinkhole Slots + تحرير فوري.
- **v3.13.10–.7**: توسيع randomVM: دوال، تحكم، استدعاءات، globals/خصائص.
- **v3.13.6**: tripleEncryption — **v3.13.4**: coroutineIsolate — **v3.13.3/1**: traceResistant — **v3.13.2**: antiHook v2 — **v3.13**: antiLogger.
- **ملاحظة**: تعديلات v3.12–v3.12.3 أُرجعت كاملةً (PR #40) — آخر نسخة شغالة كانت v3.11.1 قبلها.
- **v3.11.1**: واجهة مستويات الحماية (fast/balanced/max/roblox).
- **v3.10**: `protection` levels.

## 12. مهام شائعة سريعة

```sh
# تشغيل محلي كامل
npm run setup && npm test && npm start

# تشويش من CLI
node cli.js examples/demo.luau protected.luau --preset balanced --seed myseed

# من الواجهة
const { obfuscate } = require('./index');
const code = obfuscate('print("Hello")', { antiTamper: true, renameVM: true });

# منطقة حساسة في المصدر
--!xor-vm sensitive
local value = ...
return nil, value * 3, "ok"
--!xor-end
```

## 13. أخطاء شائعة

| الخطأ | الحل |
|---|---|
| `Missing luau-compile. Run npm run setup` | `npm set run setup` أو اضبط LUAU_COMPILE/LUAU_RUN/DARKLUA |
| المنفذ مشغول | غيّر `PORT` |
| خطأ صياغة في التشويش | الإدخال لازم Luau صالح — المترجم الرسمي مصدر الحقيقة |
| `E17` (Hidden VM) | المضيف بلا loadstring → `hideVM:false` أو `robloxMode:true` |
| `E44` | ترتيب قراءة ظرف — حدث في tripleEncryption وانصلح (v3.13.17.2) |
| `E53` | فشل سلامة AEAD (تلاعب/مزامنة) |
| `E70` | تعديل على bootstrap مع integrityHmac |
| `E91` | ترتيب قطع randomVM (انصلح v3.13.21) |
| "Request failed" من الواجهة | تحقق من أسماء الخيارات (انصلح v3.13.17.1) |

---

*أُنشئ هذا الملف كنسخة احتياطية مركزية للمتطلبات — يُحدَّث مع أي تغيير جوهري، ويُرفع على GitHub لضمان عدم الفقدان.*
