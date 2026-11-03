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

طلبات الموقع من نفس نطاق Render لا تحتاج إلى إرسال المفتاح يدويًا. الطلبات الخارجية تحتاج رأس `Authorization`.
