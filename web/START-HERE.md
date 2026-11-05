# START HERE - How to Run the Obfuscator

## If you see a WHITE/BLANK PAGE, follow these steps:

---

## ✅ STEP 1: Open Terminal

Open your terminal/command prompt.

---

## ✅ STEP 2: Navigate to web directory

```bash
cd web
```

---

## ✅ STEP 3: Install Dependencies

```bash
npm install
```

Wait for installation to complete (this may take a few minutes).

---

## ✅ STEP 4: Start Development Server

```bash
npm run dev
```

You should see:
```
  VITE v5.0.8  ready in 1234ms
  ➜  Local:   http://localhost:3000/
  ➜  Network: use --host to expose
```

---

## ✅ STEP 5: Open Browser

Open your browser and go to:
**http://localhost:3000**

❌ **DO NOT** open index.html directly from your file explorer!

---

## ❌ COMMON MISTAKES

### ❌ Mistake 1: Opening index.html directly
- ❌ Double-clicking on `web/index.html`
- ❌ Using `file:///path/to/web/index.html`
- ✅ **FIX:** Use `npm run dev` and open `http://localhost:3000`

### ❌ Mistake 2: Not installing dependencies
- ❌ Running `npm run dev` without `npm install` first
- ✅ **FIX:** Always run `npm install` before `npm run dev`

### ❌ Mistake 3: Wrong directory
- ❌ Running commands from root directory
- ✅ **FIX:** Always `cd web` first

---

## 🔧 For Production Deployment

```bash
cd web
npm install
npm run build
node server.js
```

Then open: **http://localhost:3000**

---

## 📝 Notes

- Vite **requires** a server to work
- React **requires** JavaScript to be enabled
- The app **won't work** if opened directly from file system
- Always use `http://localhost:3000` (or your server URL)

---

## 🚨 Still Having Issues?

Check the browser console (F12) for errors and read:
- [TROUBLESHOOTING.md](TROUBLESHOOTING.md)
- [README.md](README.md)
