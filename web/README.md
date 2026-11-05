# Luau Obfuscator - React Frontend

This is the React + Vite frontend for the CRYPT Studio 3 Luau Obfuscator. It provides a modern, web-based interface for obfuscating Lua/Luau code.

## ⚠️ IMPORTANT: White Page Fix

**If you see a white/blank page, it's because:**

1. You're opening index.html directly from file system (file://) - **THIS WON'T WORK**
2. You haven't installed dependencies
3. You haven't started the Vite development server

## ✅ Correct Way to Run

### For Development:
```bash
cd web
npm install
npm run dev
```
Then open: **http://localhost:3000**

### For Production:
```bash
cd web
npm install
npm run build
node server.js
```
Then open: **http://localhost:3000**

### ❌ WRONG (Will show white page):
- Opening index.html directly from file explorer
- Using file:// protocol
- Not running npm install
- Not running npm run dev or node server.js

## Features

- **Modern UI**: Clean, responsive interface with dark theme
- **Code Editor**: Syntax-highlighted Lua editor with line numbers
- **File Explorer**: Manage multiple Lua files
- **Obfuscation Settings**: Toggle various obfuscation features
- **Real-time Output**: See obfuscated code immediately
- **Export Options**: Download or copy obfuscated code

## Obfuscation Features

### Security Features
- **Anti Tamper**: Authenticated payload and integrity checks
- **Anti Hook**: Best-effort checks for replaced runtime functions
- **Encrypted VM**: Loads the VM from an authenticated encrypted region
- **Runtime Lease**: Requires a configured host adapter and signed lease

### Obfuscation Features
- **VM Field Renaming**: Renames internal VM fields per build
- **Control Flow**: Applies source transformation when eligible
- **Runtime State Chain**: Rejects replayed or out-of-order regions

### Performance Features
- **Hybrid Mode**: Uses native adapter regions when available
- **Lazy Bytecode Regions**: Splits large payloads into authenticated regions
- **Sensitive Function Profiles**: Protects explicit --!protect regions independently

## Getting Started

### Development

```bash
# Navigate to frontend directory
cd frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

The development server will run on `http://localhost:3000`

### Production Build

```bash
# Build for production
npm run build

# Preview production build
npm run preview
```

### With Backend

To run with the obfuscation backend:

```bash
# In one terminal - start the backend
npm run start

# In another terminal - start the frontend
cd frontend && npm run dev
```

The frontend will proxy API requests to the backend on port 3001.

## Deployment

### Railway

1. Create a new Railway project
2. Connect your GitHub repository
3. Railway will automatically detect the `railway.json` configuration
4. Deploy!

The app will be available at your Railway URL.

### Other Platforms

#### Vercel

1. Update `vite.config.js` to remove the proxy configuration
2. Update the API endpoint in your frontend code to point to your backend
3. Deploy to Vercel

#### Netlify

Similar to Vercel, update the API endpoint and deploy.

## Configuration

### Environment Variables

- `PORT`: Server port (default: 3000)
- `NODE_ENV`: Environment mode (development/production)

### Vite Configuration

Edit `vite.config.js` to customize:
- Server port
- Proxy settings
- Build output directory

## Project Structure

```
frontend/
├── public/           # Static files
├── src/
│   ├── components/   # React components
│   │   ├── Editor.jsx
│   │   ├── FileExplorer.jsx
│   │   ├── Header.jsx
│   │   ├── OutputPanel.jsx
│   │   └── SettingsPanel.jsx
│   ├── App.jsx       # Main app component
│   ├── main.jsx      # Entry point
│   └── index.css     # Global styles
├── server.js         # Express server for production
├── vite.config.js    # Vite configuration
├── tailwind.config.js # Tailwind CSS configuration
└── package.json
```

## Technologies Used

- **React 18**: Modern UI library
- **Vite**: Fast build tool
- **Tailwind CSS**: Utility-first CSS framework
- **Express**: Backend server
- **Lucide React**: Icon library

## License

MIT License - see the main repository for details.

## Contributing

Pull requests are welcome! Please open an issue first for major changes.

## Support

For issues and questions, please open a GitHub issue in the main repository.
