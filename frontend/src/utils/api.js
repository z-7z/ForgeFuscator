/**
 * API client for obfuscation service
 */

const API_BASE = import.meta.env.VITE_API_URL || ''

/**
 * Obfuscate Lua code
 * @param {string} code - Lua code to obfuscate
 * @param {Object} options - Obfuscation options
 * @param {string} format - Output format
 * @param {string} buildName - Custom build name
 * @returns {Promise<Object>} - Obfuscation result
 */
export async function obfuscate(code, options = {}, format = 'Single file', buildName = '') {
  const response = await fetch(`${API_BASE}/api/obfuscate`, {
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

/**
 * Check API health
 * @returns {Promise<Object>} - Health status
 */
export async function healthCheck() {
  const response = await fetch(`${API_BASE}/api/health`)
  return response.json()
}

/**
 * Download obfuscated code as file
 * @param {string} code - Code to download
 * @param {string} filename - File name
 */
export function downloadCode(code, filename = 'obfuscated.luau') {
  const blob = new Blob([code], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * Copy text to clipboard
 * @param {string} text - Text to copy
 * @returns {Promise<boolean>} - Success status
 */
export async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch (error) {
    console.error('Failed to copy:', error)
    return false
  }
}
