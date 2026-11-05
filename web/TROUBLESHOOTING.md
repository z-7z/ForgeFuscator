# Troubleshooting - White/Blank Page

## Problem: White/Blank Page

If you're seeing a white or blank page when trying to access the obfuscator, here are the most common causes and solutions:

---

## ❌ **CAUSE 1: Opening index.html directly from file system**

**Symptoms:**
- You double-click on `web/index.html` in your file explorer
- The URL in your browser starts with `file://`
- You see a white page with no content

**Why this happens:**
Vite and React **require a development server** to work. They cannot run from the `file://` protocol. The browser blocks module imports for security reasons when using `file://`.

**Solution:**
Run the development server:
```bash
cd web
npm install
npm run dev
```
Then open: **http://localhost:3000**

---

## ❌ **CAUSE 2: Dependencies not installed**

**Symptoms:**
- You ran `npm run dev` but got errors about missing modules
- The terminal shows "Cannot find module 'react'" or similar

**Solution:**
Install dependencies first:
```bash
cd web
npm install
```

---

## ❌ **CAUSE 3: Wrong port or server not running**

**Symptoms:**
- You see "Cannot connect" or "Connection refused"
- The page loads but React doesn't work

**Solution:**
Check if the server is running:
```bash
# Check running processes
ps aux | grep node

# Or try to access the port
curl http://localhost:3000
```

---

## ❌ **CAUSE 4: Trying to run production build without building**

**Symptoms:**
- You ran `node server.js` without building first
- The server starts but serves nothing

**Solution:**
Build first, then run server:
```bash
cd web
npm install
npm run build
node server.js
```

---

## ❌ **CAUSE 5: Browser cache issues**

**Symptoms:**
- You made changes but they don't appear
- Old code is still running

**Solution:**
Clear browser cache or use incognito mode:
- **Chrome:** Ctrl+Shift+R (hard refresh)
- **Firefox:** Ctrl+Shift+R
- **Safari:** Cmd+Shift+R

---

## ✅ **Quick Checklist**

Before reporting an issue, check:

- [ ] Did you run `cd web`?
- [ ] Did you run `npm install`?
- [ ] Did you run `npm run dev`?
- [ ] Are you accessing **http://localhost:3000** (not file://)?
- [ ] Do you see any errors in the browser console (F12)?
- [ ] Do you see any errors in the terminal?

---

## 🔍 **Browser Console Errors**

Open developer tools (F12) and check the Console tab:

### Error: "Failed to load module script"
**Cause:** Trying to open from file:// protocol
**Fix:** Use `npm run dev` and access via http://localhost:3000

### Error: "Cannot find module '/src/main.jsx'"
**Cause:** Vite server not running or wrong path
**Fix:** Run `npm run dev` in web directory

### Error: "React is not defined"
**Cause:** Dependencies not installed
**Fix:** Run `npm install` in web directory

### Error: "Failed to fetch" for API calls
**Cause:** Backend server not running
**Fix:** Run `npm run start` in the root directory for backend

---

## 💡 **Common Mistakes**

1. **Running from wrong directory**
   ```bash
   # WRONG - you're in the root directory
   npm run dev
   
   # CORRECT - you must be in web directory
   cd web
   npm run dev
   ```

2. **Forgetting to install dependencies**
   ```bash
   # WRONG - no dependencies
   npm run dev
   
   # CORRECT - install first
   npm install
   npm run dev
   ```

3. **Using file:// protocol**
   ```bash
   # WRONG - opening file directly
   open web/index.html
   
   # CORRECT - use server
   npm run dev
   # Then open http://localhost:3000
   ```

4. **Not waiting for build to complete**
   ```bash
   # WRONG - opening before build finishes
   npm run build
   node server.js  # Don't wait for build to finish
   
   # CORRECT - wait for build
   npm run build
   # Wait for "Build complete" message
   node server.js
   ```

---

## 📞 **Still Having Issues?**

If you've checked all of the above and still have a white page:

1. Open browser developer tools (F12)
2. Go to the Console tab
3. Take a screenshot of any errors
4. Check the Network tab for failed requests
5. Run these commands and share the output:

```bash
# Check Node.js version
node -v

# Check npm version
npm -v

# Check if you're in the right directory
pwd

# Check if dependencies are installed
ls web/node_modules/react
```

---

## 🎯 **Summary**

**99% of white page issues are caused by:**
1. Opening index.html directly (file://) instead of using a server
2. Not installing dependencies (`npm install`)
3. Not running the development server (`npm run dev`)

**The fix is always:**
```bash
cd web
npm install
npm run dev
# Then open http://localhost:3000
```
