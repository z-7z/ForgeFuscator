# Vercel Deployment Guide

Deploy your Luau Obfuscator to **Vercel** (recommended for frontend + serverless functions)

---

## Option 1: Frontend Only (Static Site)

If you only want to deploy the frontend (without backend API):

### Steps:

1. **Go to Vercel Dashboard**
   - https://vercel.com/dashboard

2. **Import Git Repository**
   - Click "Add New" → "Project"
   - Select your repository

3. **Configure Project**
   - **Root Directory:** `web`
   - **Build Command:** `npm install && npm run build`
   - **Output Directory:** `dist`
   - **Install Command:** `npm install`

4. **Environment Variables**
   ```
   NODE_ENV=production
   ```

5. **Deploy!**

6. **Configure API Endpoint**
   - Update `web/src/utils/api.js` to point to your backend
   - Or modify `web/vite.config.js` proxy settings

---

## Option 2: Full Stack with Serverless Functions

To deploy both frontend and backend API on Vercel:

### 1. Create API Route

Create a new file: `web/api/obfuscate.js`

```javascript
import { obfuscate } from '../../index.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { code, options = {}, format = 'Single file', buildName } = req.body
    
    if (!code) {
      return res.status(400).json({ error: 'No code provided' })
    }

    let outputFormat
    switch (format) {
      case 'Minified': outputFormat = 'minified'; break
      case 'Readable': outputFormat = 'readable'; break
      default: outputFormat = 'single'
    }

    const obfuscateOptions = {
      antiTamper: options.antiTamper !== false,
      antiHook: options.antiHook !== false,
      vmFieldRenaming: options.vmFieldRenaming !== false,
      encryptedVm: options.encryptedVm === true,
      hybridMode: options.hybridMode === true,
      controlFlow: options.controlFlow !== false,
      runtimeStateChain: options.runtimeStateChain === true,
      lazyRegions: options.lazyRegions === true,
      sensitiveProfiles: options.sensitiveProfiles === true,
      runtimeLease: options.runtimeLease === true,
      format: outputFormat,
      buildName: buildName || undefined
    }

    const obfuscatedCode = obfuscate(code, obfuscateOptions)

    return res.json({
      success: true,
      obfuscatedCode,
      output: obfuscatedCode,
      format: outputFormat,
      buildName: buildName || 'default'
    })
  } catch (error) {
    return res.status(500).json({
      error: 'Obfuscation failed',
      message: error.message
    })
  }
}
```

### 2. Update API Client

Update `web/src/utils/api.js`:

```javascript
export async function obfuscate(code, options = {}, format = 'Single file', buildName = '') {
  const response = await fetch('/api/obfuscate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      code,
      options,
      format,
      buildName: buildName || undefined
    })
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.error || error.message || 'Obfuscation failed')
  }

  return response.json()
}
```

### 3. Update vite.config.js

Remove proxy configuration from `web/vite.config.js`:

```javascript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: true
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  }
})
```

### 4. Deploy to Vercel

1. Push all changes to GitHub
2. In Vercel dashboard, redeploy
3. The API will be available at `/api/obfuscate`

---

## Option 3: Separate Frontend and Backend

### Frontend on Vercel:
- Deploy `web/` directory as static site
- Set API endpoint to your backend URL

### Backend on Railway/Render:
- Deploy the root directory with `npm run start`
- API will be available at your backend URL

### Update API Client:

```javascript
// In web/src/utils/api.js
const API_URL = 'https://your-backend-url.railway.app'

export async function obfuscate(code, options = {}, format = 'Single file', buildName = '') {
  const response = await fetch(`${API_URL}/api/obfuscate`, {
    // ...
  })
  // ...
}
```

---

## Vercel Configuration (vercel.json)

Create `vercel.json` in the root:

```json
{
  "version": 2,
  "builds": [
    {
      "src": "web/package.json",
      "use": "@vercel/static-build",
      "config": {
        "distDir": "dist"
      }
    }
  ],
  "routes": [
    {
      "src": "/api/obfuscate",
      "dest": "web/api/obfuscate.js"
    },
    {
      "src": "/(.*)",
      "dest": "web/$1"
    }
  ]
}
```

---

## Environment Variables

| Variable | Value | Required |
|----------|-------|----------|
| NODE_ENV | production | Yes |
| PORT | 3000 | No |

---

## Troubleshooting

### Build fails?
- Check Node.js version (Vercel uses latest)
- Ensure all dependencies are installed
- Check build logs in Vercel dashboard

### API not working?
- Verify API route exists
- Check CORS settings
- Test API endpoint directly

### Static site not loading?
- Verify build output in `web/dist`
- Check Vercel deployment logs
- Ensure `index.html` exists in dist

---

## Notes

- Vercel has a **100MB** deployment size limit on free plan
- Serverless functions have **10 second** timeout on free plan
- For large obfuscation tasks, consider using a separate backend
- Custom domains are supported on all plans
