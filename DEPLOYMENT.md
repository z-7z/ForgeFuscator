# Deployment Guide

This guide covers deploying the Luau Obfuscator web interface to various platforms.

## Railway Deployment (Recommended)

Railway provides a simple way to deploy your application with automatic CI/CD.

### Prerequisites
- GitHub account
- Railway account (https://railway.app)

### Steps

1. **Fork the repository**
   ```bash
   # Clone your fork
   git clone https://github.com/your-username/test.git
   cd test
   ```

2. **Connect to Railway**
   - Go to https://railway.app
   - Click "New Project" and select "Deploy from GitHub repo"
   - Select your fork of the repository

3. **Railway will automatically detect the configuration**
   - The `railway.json` file contains all the necessary configuration
   - Railway will:
     - Install dependencies
     - Build the frontend
     - Start the server

4. **Access your deployment**
   - Once deployed, Railway will provide a public URL
   - Your obfuscator web interface will be available at that URL

### Custom Configuration

You can customize the Railway deployment by editing `railway.json`:

```json
{
  "environment": {
    "NODE_ENV": "production",
    "PORT": "3000"
  },
  "build": {
    "command": "cd frontend && npm install && npm run build && cd .."
  },
  "run": {
    "command": "cd frontend && node server.js"
  }
}
```

### Environment Variables

Railway will automatically set:
- `RAILWAY_PUBLIC_DOMAIN`: Your application's public URL
- `RAILWAY_ENVIRONMENT`: The environment name

You can add custom environment variables in the Railway dashboard under "Variables".

## Local Development

### Prerequisites
- Node.js 20 or higher
- npm or yarn

### Quick Start

```bash
# Install all dependencies
npm install

# Set up the obfuscator
npm run setup

# Start the backend server (port 3001)
npm run start

# In another terminal, start the frontend
cd frontend
npm install
npm run dev
```

The frontend will be available at `http://localhost:3000` and will proxy API requests to the backend at `http://localhost:3001`.

### Using Docker

```bash
# Build and start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Stop all services
docker-compose down
```

Services:
- API: `http://localhost:3001`
- Frontend: `http://localhost:3000`
- Production: `http://localhost:3000`

## Vercel Deployment

### Steps

1. **Install Vercel CLI**
   ```bash
   npm install -g vercel
   ```

2. **Deploy**
   ```bash
   # Navigate to frontend directory
   cd frontend
   
   # Deploy
   vercel
   ```

3. **Configure Environment Variables**
   - Add `NODE_ENV=production`
   - Add any other required variables

4. **Update API Endpoint**
   - Modify `vite.config.js` to point to your backend API
   - Or use Vercel's serverless functions for the API

### Important Notes

- Vercel is optimized for frontend applications
- For the obfuscation API, you may need to:
  - Deploy the backend separately (e.g., to Railway)
  - Use Vercel serverless functions
  - Configure API proxy in `vite.config.js`

## Netlify Deployment

### Steps

1. **Deploy to Netlify**
   - Go to https://app.netlify.com
   - Click "New site from Git"
   - Select your repository
   - Set build command: `cd frontend && npm install && npm run build`
   - Set publish directory: `frontend/dist`

2. **Configure Environment Variables**
   - Add `NODE_ENV=production`

3. **Update API Endpoint**
   - Configure the API URL in your frontend code

## Heroku Deployment

### Steps

1. **Create Heroku app**
   ```bash
   heroku create
   ```

2. **Deploy**
   ```bash
   git push heroku main
   ```

3. **Or use container**
   ```bash
   heroku container:push web
   heroku container:release web
   ```

### Procfile

Create a `Procfile` in the root directory:

```
web: npm run web:start
```

## Production Build

### Manual Build

```bash
# Install all dependencies
npm install

# Set up obfuscator
npm run setup

# Build frontend
cd frontend
npm install
npm run build

# Start production server
cd ..
node frontend/server.js
```

### Build Output

- Frontend: `frontend/dist/`
- Server: `frontend/server.js`

## Configuration Options

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | 3000 |
| `NODE_ENV` | Environment mode | development |
| `VITE_API_URL` | API base URL | '' (same origin) |

### Obfuscation Options

The frontend supports all obfuscation options from the backend:

- `antiTamper`: Authenticated payload and integrity checks
- `antiHook`: Best-effort checks for replaced runtime functions
- `vmFieldRenaming`: Renames internal VM fields per build
- `encryptedVm`: Loads the VM from an authenticated encrypted region
- `hybridMode`: Uses native adapter regions when available
- `controlFlow`: Applies source transformation when eligible
- `runtimeStateChain`: Rejects replayed or out-of-order regions
- `lazyRegions`: Splits large payloads into authenticated regions
- `sensitiveProfiles`: Protects explicit --!protect regions independently
- `runtimeLease`: Requires a configured host adapter and signed lease

## Troubleshooting

### Common Issues

1. **Build fails with memory issues**
   - Increase Node.js memory limit: `NODE_OPTIONS=--max-old-space-size=4096`
   - Or use a machine with more RAM

2. **API requests fail**
   - Check CORS settings in the backend
   - Ensure the API URL is correct in the frontend
   - Verify the backend is running

3. **Frontend doesn't load**
   - Check the build output in `frontend/dist/`
   - Verify the server is serving the correct files
   - Check browser console for errors

4. **Obfuscation takes too long**
   - Reduce the code size
   - Disable some obfuscation options
   - Use a more powerful server

### Debug Mode

To enable debug logging:

```bash
NODE_ENV=development npm run web:start
```

Or in Railway, add the environment variable:
- `NODE_ENV=development`

## Monitoring

### Railway Metrics

Railway provides built-in monitoring:
- CPU usage
- Memory usage
- Request logs
- Error tracking

### Custom Monitoring

You can add custom monitoring by:

1. Adding logging middleware to `frontend/server.js`
2. Using a monitoring service (e.g., Sentry, Datadog)
3. Setting up custom metrics

## Scaling

### Horizontal Scaling

The application is stateless and can be scaled horizontally:
- Multiple instances can run behind a load balancer
- Each instance handles its own requests

### Vertical Scaling

For CPU-intensive obfuscation:
- Use machines with more CPU cores
- Increase memory allocation

### Caching

Consider adding caching for:
- Frequently obfuscated code
- Compiled bytecode
- Static assets

## Security

### HTTPS

All deployments should use HTTPS:
- Railway: Automatic HTTPS with Let's Encrypt
- Vercel: Automatic HTTPS
- Netlify: Automatic HTTPS
- Heroku: Automatic HTTPS

### CORS

The backend API should configure CORS properly:
- Allow requests from your frontend domain
- Restrict to specific origins in production

### Rate Limiting

Consider adding rate limiting to prevent abuse:
- Use middleware like `express-rate-limit`
- Limit requests per IP address
- Set reasonable limits based on your use case

## Updates

### Updating Dependencies

```bash
# Update all dependencies
npm update

# Update frontend dependencies
cd frontend
npm update
cd ..
```

### Rebuilding

After updating dependencies, rebuild the application:

```bash
# Rebuild frontend
cd frontend
npm run build
cd ..

# Restart server
npm run web:start
```

## Support

For deployment issues:
- Check the Railway documentation: https://docs.railway.app
- Check the Vite documentation: https://vitejs.dev
- Check the React documentation: https://react.dev
- Open a GitHub issue in the repository
