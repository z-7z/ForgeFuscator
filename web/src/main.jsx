import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

// Check if we're running from file:// protocol
if (window.location.protocol === 'file:') {
  // Show error message
  const errorDiv = document.createElement('div')
  errorDiv.innerHTML = `
    <div style="
      background: #111827;
      color: #f9fafb;
      font-family: system-ui, -apple-system, sans-serif;
      padding: 2rem;
      text-align: center;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    ">
      <h1 style="color: #ef4444; font-size: 2rem; margin-bottom: 1rem;">⚠️ Error: File Protocol Not Supported</h1>
      <p style="font-size: 1.1rem; margin-bottom: 1rem;">You cannot open this file directly from your file system.</p>
      <p style="margin-bottom: 1rem;">React + Vite requires a development server.</p>
      <div style="background: #1f2937; padding: 1rem; border-radius: 0.5rem; margin-bottom: 1rem;">
        <code style="color: #38bdf8;">cd web &amp;&amp; npm install &amp;&amp; npm run dev</code>
      </div>
      <p style="margin-bottom: 0.5rem;">Then open: <strong style="color: #38bdf8;">http://localhost:3000</strong></p>
      <p>❌ Do NOT open index.html directly!</p>
    </div>
  `
  document.body.appendChild(errorDiv)
  document.getElementById('root').style.display = 'none'
} else {
  // Normal React rendering
  const rootElement = document.getElementById('root')
  if (rootElement) {
    ReactDOM.createRoot(rootElement).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    )
  } else {
    // Fallback if root element not found
    const errorDiv = document.createElement('div')
    errorDiv.innerHTML = `
      <div style="
        background: #111827;
        color: #f9fafb;
        font-family: system-ui, -apple-system, sans-serif;
        padding: 2rem;
        text-align: center;
        min-height: 100vh;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
      ">
        <h1 style="color: #ef4444;">⚠️ Error: Root Element Not Found</h1>
        <p>Could not find element with id "root"</p>
      </div>
    `
    document.body.appendChild(errorDiv)
  }
}
