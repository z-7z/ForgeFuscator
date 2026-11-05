#!/bin/bash

# Simple script to start the obfuscator web interface

echo "=========================================="
echo "Luau Obfuscator - Starting Web Interface"
echo "=========================================="
echo ""

# Check if npm is installed
if ! command -v npm &> /dev/null; then
    echo "❌ ERROR: npm is not installed!"
    echo "Please install Node.js first: https://nodejs.org"
    exit 1
fi

# Check if we're in the web directory
if [ ! -f "package.json" ]; then
    echo "❌ ERROR: Not in the web directory!"
    echo "Please run this script from the web directory:"
    echo "  cd web && ./START.sh"
    exit 1
fi

echo "✅ npm found"
echo "✅ In web directory"
echo ""

# Install dependencies if not already installed
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
    echo "✅ Dependencies installed"
else
    echo "✅ Dependencies already installed"
fi

echo ""
echo "🚀 Starting development server..."
echo ""
echo "When the server starts, open your browser and go to:"
echo "  http://localhost:3000"
echo ""
echo "Press Ctrl+C to stop the server"
echo ""

# Start the server
npm run dev
