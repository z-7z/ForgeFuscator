# Custom Domain Setup for Railway

## Using cdn.zeox.xyz with Railway

To use your custom domain `cdn.zeox.xyz` with the Railway deployment:

---

## Step 1: Add Domain in Railway Dashboard

1. Go to https://railway.app
2. Select your project
3. Go to **Settings** → **Domains**
4. Click **Add Domain**
5. Enter: `cdn.zeox.xyz`
6. Railway will provide DNS records to configure

---

## Step 2: Configure DNS Records

Add these DNS records at your domain registrar (where you bought cdn.zeox.xyz):

### For Root Domain (cdn.zeox.xyz):
- **Type:** A
- **Name:** @ or cdn.zeox.xyz
- **Value:** Railway will provide an IP address
- **TTL:** Auto or 300

### For WWW Subdomain (www.cdn.zeox.xyz):
- **Type:** CNAME
- **Name:** www
- **Value:** Railway will provide a hostname (e.g., `your-project.up.railway.app`)
- **TTL:** Auto or 300

---

## Step 3: Configure Environment Variables

In Railway dashboard:
1. Go to **Variables** tab
2. Add these environment variables:

```
PUBLIC_DOMAIN=cdn.zeox.xyz
NODE_ENV=production
PORT=3000
```

---

## Step 4: Update vite.config.js (Optional)

If you want to use the CDN domain in development, update `web/vite.config.js`:

```javascript
server: {
  host: true,
  port: 3000,
  // ...
}
```

---

## Step 5: Update server.js (Already Done)

The server.js file is already configured with:
- CORS support for `cdn.zeox.xyz`
- Custom domain detection
- Proper headers for CDN

---

## Step 6: SSL Certificate (Automatic)

Railway automatically provides SSL certificates for custom domains via Let's Encrypt.

---

## Step 7: Deploy

After adding the domain and DNS records, redeploy your project:

```bash
# Railway will automatically redeploy when you add a domain
# Or force redeploy from the dashboard
```

---

## Verification

After DNS propagation (usually 5-30 minutes):
1. Visit https://cdn.zeox.xyz
2. Check that the site loads
3. Verify SSL certificate is valid

---

## Troubleshooting

### Domain not working?
- Wait for DNS propagation (check with `dig cdn.zeox.xyz`)
- Verify DNS records are correct
- Check Railway domain settings
- Ensure the project is deployed successfully

### SSL not working?
- Railway automatically provisions SSL
- May take a few minutes after domain verification
- Check Railway domain status

### CORS errors?
- Verify `PUBLIC_DOMAIN` environment variable is set
- Check server.js CORS configuration
- Ensure the domain is in the allowed origins list

---

## Alternative: Use Railway UP Domain

If you don't want to use a custom domain, Railway provides a free domain:
- Format: `your-project.up.railway.app`
- SSL is automatic
- No DNS configuration needed

---

## Configuration Summary

| Setting | Value | Required |
|---------|-------|----------|
| Custom Domain | cdn.zeox.xyz | Yes |
| DNS Type | A Record | Yes |
| SSL | Automatic | Yes |
| PUBLIC_DOMAIN env | cdn.zeox.xyz | Yes |
| NODE_ENV env | production | No |
| PORT env | 3000 | No |

---

## Notes

- DNS changes can take up to 48 hours to propagate
- Railway provides free SSL certificates
- You can add multiple domains to one project
- Custom domains are available on all Railway plans
