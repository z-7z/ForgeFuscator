import express from 'express'
import path from 'path'
import { fileURLToPath } from 'url'
import { obfuscate } from '../index.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const PORT = process.env.PORT || 3000
const DOMAIN = process.env.PUBLIC_DOMAIN || 'cdn.zeox.xyz'

// Middleware
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true }))

// CORS Middleware - Configured for CDN domain
const allowedOrigins = [
  `https://${DOMAIN}`,
  `http://${DOMAIN}`,
  `https://www.${DOMAIN}`,
  `http://www.${DOMAIN}`,
  'http://localhost:3000',
  'http://localhost:3001',
  'https://localhost:3000',
  'https://localhost:3001'
]

app.use((req, res, next) => {
  const origin = req.headers.origin
  
  if (allowedOrigins.includes(origin) || !origin) {
    res.header('Access-Control-Allow-Origin', origin || '*')
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, PATCH, DELETE')
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization')
    res.header('Access-Control-Allow-Credentials', 'true')
  }
  
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200)
  }
  
  next()
})

// Serve static files from dist
app.use(express.static(path.join(__dirname, 'dist')))

// API endpoint for obfuscation
app.post('/api/obfuscate', async (req, res) => {
  try {
    const { code, options = {}, format = 'Single file', buildName } = req.body
    
    if (!code) {
      return res.status(400).json({ error: 'No code provided' })
    }

    // Convert format to the expected format
    let outputFormat
    switch (format) {
      case 'Minified':
        outputFormat = 'minified'
        break
      case 'Readable':
        outputFormat = 'readable'
        break
      default:
        outputFormat = 'single'
    }

    // Create obfuscation options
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

    // Perform obfuscation
    const obfuscatedCode = obfuscate(code, obfuscateOptions)

    res.json({
      success: true,
      obfuscatedCode,
      output: obfuscatedCode,
      format: outputFormat,
      buildName: buildName || 'default'
    })
  } catch (error) {
    console.error('Obfuscation error:', error)
    res.status(500).json({
      error: 'Obfuscation failed',
      message: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    })
  }
})

// API endpoint for health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// Serve the frontend for all other routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'))
})

// Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`)
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`)
})

export default app
