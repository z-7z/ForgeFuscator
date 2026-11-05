# Quick Start - Luau Obfuscator Web

## If you see a WHITE/BLANK PAGE, read this!

---

## 🚀 Fastest Way to Run

```bash
# From the root directory of the project
npm run dev
```

This will:
1. Go to the web directory
2. Install dependencies
3. Start the development server
4. Open at: **http://localhost:3000**

---

## 📋 Step-by-Step

### 1. Navigate to project directory
```bash
cd test  # or your project directory
```

### 2. Run the dev script
```bash
npm run dev
```

### 3. Open in browser
Go to: **http://localhost:3000**

---

## ❌ Why is the page white/blank?

**Most common reasons:**

1. **You opened index.html directly** ❌
   - Double-clicking on `web/index.html` won't work
   - You must use a server
   
2. **You didn't install dependencies** ❌
   - Run `npm run dev` (it installs automatically)
   - Or manually: `cd web && npm install`
   
3. **You're not using http://** ❌
   - Must be `http://localhost:3000`
   - Not `file:///path/to/web/index.html`

---

## ✅ Correct vs Wrong

| ✅ CORRECT | ❌ WRONG |
|------------|----------|
| `npm run dev` then open http://localhost:3000 | Double-click index.html |
| `cd web && npm install && npm run dev` | `npm run dev` from root without cd |
| Using http:// protocol | Using file:// protocol |
| Waiting for "ready in Xms" message | Opening before server starts |

---

## 🔧 Alternative Commands

### Development mode (with hot reload)
```bash
cd web
npm install
npm run dev
```

### Production mode
```bash
cd web
npm install
npm run build
node server.js
```

### With backend API
```bash
# Terminal 1: Backend
npm run start

# Terminal 2: Frontend
npm run dev
```

---

## 🌐 Deploy to Railway

1. Go to https://railway.app
2. Click "New Project" → "Deploy from GitHub repo"
3. Select your repository
4. Railway will automatically deploy!

---

## 📚 More Information

- [web/TROUBLESHOOTING.md](web/TROUBLESHOOTING.md) - Detailed troubleshooting
- [web/README.md](web/README.md) - Full documentation
- [DEPLOYMENT.md](DEPLOYMENT.md) - Deployment guide

---

## 💡 Pro Tip

If you're still seeing a white page:
1. Open browser developer tools (F12)
2. Check the Console tab for errors
3. Check the Network tab for failed requests
4. Make sure you see "VITE ready" in your terminal

---

**Remember:** Vite + React **REQUIRES** a server. You cannot open HTML files directly!
