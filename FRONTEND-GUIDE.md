# Frontend Guide - Luau Obfuscator Web Interface

This guide explains the React + Vite frontend for the CRYPT Studio 3 Luau Obfuscator.

## Overview

The frontend provides a modern, web-based interface for obfuscating Lua/Luau code with the following features:

- **Code Editor**: Syntax-highlighted editor with line numbers
- **File Explorer**: Manage multiple Lua files
- **Obfuscation Settings**: Toggle various security and obfuscation features
- **Real-time Output**: See obfuscated code immediately
- **Export Options**: Download or copy obfuscated code

## Project Structure

```
frontend/
├── public/                    # Static files
│   └── vite.svg              # Favicon
├── src/
│   ├── components/           # React components
│   │   ├── Editor.jsx        # Code editor component
│   │   ├── FileExplorer.jsx  # File explorer sidebar
│   │   ├── Header.jsx        # Application header
│   │   ├── OutputPanel.jsx   # Output display panel
│   │   └── SettingsPanel.jsx # Obfuscation settings
│   ├── hooks/                # Custom React hooks
│   │   ├── useCodeEditor.js  # Code editor state management
│   │   └── useLocalStorage.js # Local storage persistence
│   ├── utils/                # Utility functions
│   │   └── api.js            # API client
│   ├── App.jsx               # Main application component
│   ├── main.jsx              # Entry point
│   └── index.css             # Global styles (Tailwind CSS)
├── server.js                 # Express server for production
├── vite.config.js            # Vite configuration
├── tailwind.config.js        # Tailwind CSS configuration
├── postcss.config.js         # PostCSS configuration
├── package.json              # Frontend dependencies
├── README.md                 # Frontend documentation
└── index.html                # HTML entry point
```

## Features

### Code Editor

The editor supports:
- Syntax highlighting for Lua/Luau
- Line numbers
- Tab key for indentation (2 spaces)
- Keyboard shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+S)
- Cursor position tracking
- Selection tracking
- Undo/Redo functionality

**Supported Syntax:**
- Keywords: `local`, `function`, `if`, `then`, etc.
- Builtins: `print`, `warn`, `require`, etc.
- Strings: Single, double, and template literals
- Comments: Single-line and multi-line
- Numbers: Integer, float, hex, binary
- Types: Type annotations
- Functions: Function declarations

### File Explorer

- Create new files
- Delete files
- Rename files
- Switch between files
- Context menu for file operations

### Obfuscation Settings

Settings are organized into three groups:

#### Security Features
- **Anti Tamper**: Authenticated payload and integrity checks
- **Anti Hook**: Best-effort checks for replaced runtime functions
- **Encrypted VM**: Loads the VM from an authenticated encrypted region
- **Runtime Lease**: Requires a configured host adapter and signed lease

#### Obfuscation Features
- **VM Field Renaming**: Renames internal VM fields per build
- **Control Flow**: Applies source transformation when eligible
- **Runtime State Chain**: Rejects replayed or out-of-order regions

#### Performance Features
- **Hybrid Mode**: Uses native adapter regions when available
- **Lazy Bytecode Regions**: Splits large payloads into authenticated regions
- **Sensitive Function Profiles**: Protects explicit --!protect regions independently

### Output Panel

- Displays obfuscated code
- Copy to clipboard
- Download as file
- Clear output
- Shows success/error messages
- Character count

## Technologies

### Core Technologies
- **React 18**: Modern UI library
- **Vite**: Fast build tool with HMR
- **Tailwind CSS**: Utility-first CSS framework
- **Express**: Backend server for production

### Dependencies
- `react`: Core React library
- `react-dom`: React DOM rendering
- `react-syntax-highlighter`: Syntax highlighting (optional)
- `lucide-react`: Icon library
- `autoprefixer`: CSS prefixing
- `postcss`: CSS processing
- `tailwindcss`: CSS framework

### Dev Dependencies
- `@types/react`: TypeScript types for React
- `@types/react-dom`: TypeScript types for React DOM
- `@vitejs/plugin-react`: Vite plugin for React
- `eslint`: JavaScript linter
- `eslint-plugin-react`: React ESLint plugin

## Customization

### Styling

The frontend uses Tailwind CSS for styling. You can customize:

1. **Colors**: Edit `tailwind.config.js`
2. **Fonts**: Add font imports in `index.css`
3. **Components**: Modify component styles directly

```javascript
// tailwind.config.js
export default {
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#f0f9ff',
          // ... add custom colors
        }
      }
    }
  }
}
```

### Editor Settings

The editor can be customized by modifying the `Editor` component:

- **Font size**: Change the `fontSize` state
- **Theme**: Modify the CSS token colors
- **Indentation**: Change the spaces in the Tab handler
- **Line numbers**: Toggle with `showLineNumbers`

### API Configuration

The API endpoint is configured in `vite.config.js`:

```javascript
// vite.config.js
export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      }
    }
  }
})
```

For production, the frontend will use the same origin by default.

## Development

### Local Development

```bash
# Navigate to frontend directory
cd frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

The development server will:
- Run on `http://localhost:3000`
- Proxy API requests to `http://localhost:3001`
- Auto-reload on code changes
- Show errors in the browser

### With Backend

```bash
# Terminal 1: Start backend
npm run start

# Terminal 2: Start frontend
cd frontend
npm run dev
```

### Production Build

```bash
# Build for production
npm run build

# Preview production build
npm run preview
```

The production build will be in the `dist` directory.

## API Integration

The frontend communicates with the backend via a REST API:

### Endpoints

- `POST /api/obfuscate`: Obfuscate code
- `GET /api/health`: Health check

### Request Format

```json
{
  "code": "local function hello() print('Hello') end",
  "options": {
    "antiTamper": true,
    "antiHook": true,
    "vmFieldRenaming": true
  },
  "format": "Single file",
  "buildName": "my-build"
}
```

### Response Format

```json
{
  "success": true,
  "obfuscatedCode": "...",
  "output": "...",
  "format": "single",
  "buildName": "my-build"
}
```

## State Management

The frontend uses React's built-in state management with custom hooks:

### useLocalStorage

Persists state to localStorage:

```javascript
const [files, setFiles] = useLocalStorage('obfuscator-files', [])
```

### useCodeEditor

Manages editor state:

```javascript
const {
  code,
  setCode,
  cursorPosition,
  selection,
  undo,
  redo,
  canUndo,
  canRedo
} = useCodeEditor(initialCode, onChange)
```

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| Ctrl+Z | Undo |
| Ctrl+Y | Redo |
| Ctrl+S | Save (prevents default) |
| Tab | Insert 2 spaces |

## Browser Support

The frontend supports modern browsers:
- Chrome (latest)
- Firefox (latest)
- Safari (latest)
- Edge (latest)

**Note**: Some features may not work in older browsers.

## Performance

### Optimizations

- Code splitting (automatic with Vite)
- Tree shaking (automatic with Vite)
- Lazy loading (can be added)
- Memoization (React.memo, useMemo, useCallback)

### Tips for Large Files

1. Split code into multiple files
2. Disable some obfuscation options
3. Use a more powerful machine
4. Consider server-side processing

## Testing

### Manual Testing

1. Open the development server
2. Write Lua code in the editor
3. Toggle obfuscation options
4. Click "Obfuscate"
5. Verify the output

### Automated Testing

You can add tests using:
- Jest
- React Testing Library
- Cypress
- Playwright

Example test:

```javascript
import { render, screen } from '@testing-library/react'
import App from './App'

test('renders without crashing', () => {
  render(<App />)
  expect(screen.getByText('CRYPT Studio 3')).toBeInTheDocument()
})
```

## Deployment

See `DEPLOYMENT.md` for detailed deployment instructions.

### Quick Deploy to Railway

1. Fork the repository
2. Connect to Railway
3. Select your repository
4. Railway will automatically deploy

## Troubleshooting

### Common Issues

1. **Blank screen on load**
   - Check browser console for errors
   - Verify the build succeeded
   - Check if all files are in place

2. **API requests fail**
   - Check if the backend is running
   - Verify the proxy configuration
   - Check CORS settings

3. **Syntax highlighting not working**
   - Verify the editor component is mounted
   - Check if the highlight function is called
   - Ensure the CSS classes are defined

4. **State not persisting**
   - Check localStorage for errors
   - Verify the useLocalStorage hook
   - Check if the key is correct

### Debug Mode

Enable debug logging in development:

```bash
NODE_ENV=development npm run dev
```

Add debug statements:

```javascript
console.debug('Debug message')
```

## Contributing

### Code Style

- Use functional components
- Use hooks for state management
- Use Tailwind CSS for styling
- Follow React best practices

### Commit Messages

Use conventional commits:
- `feat: add new feature`
- `fix: fix bug`
- `docs: update documentation`
- `refactor: refactor code`
- `chore: maintenance tasks`

### Pull Requests

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Open a pull request

## License

MIT License - see the main repository for details.

## Support

For issues and questions:
- Open a GitHub issue
- Check the documentation
- Ask in the discussions

## Future Enhancements

Possible future features:
- Code folding
- Multiple themes
- Code completion
- Snippets
- Collaboration features
- Version history
- Cloud saving
- Project management
- Advanced search and replace
- Linting integration
- Debugging tools
