@echo off
chcp 65001 >nul
echo ==========================================
echo Luau Obfuscator - Starting Web Interface
echo ==========================================
echo.

:: Check if npm is installed
where npm >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo ❌ ERROR: npm is not installed!
    echo Please install Node.js first: https://nodejs.org
    pause
    exit /b 1
)

echo ✅ npm found
echo.

:: Check if we're in the web directory
if not exist "package.json" (
    echo ❌ ERROR: Not in the web directory!
    echo Please run this script from the web directory:
    echo   cd web && START.bat
    pause
    exit /b 1
)

echo ✅ In web directory
echo.

:: Install dependencies if not already installed
if not exist "node_modules" (
    echo 📦 Installing dependencies...
    npm install
    echo ✅ Dependencies installed
) else (
    echo ✅ Dependencies already installed
)

echo.
echo 🚀 Starting development server...
echo.
echo When the server starts, open your browser and go to:
echo   http://localhost:3000
echo.
echo Press Ctrl+C to stop the server
echo.

:: Start the server
npm run dev
