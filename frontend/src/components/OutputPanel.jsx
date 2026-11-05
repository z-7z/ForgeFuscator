import { useState, useRef, useEffect } from 'react'
import { ClipboardCopy, Download, X, Terminal, CheckCircle, XCircle, AlertCircle } from 'lucide-react'

function OutputPanel({ output, error, isLoading, onCopy, onDownload, onClear }) {
  const outputRef = useRef(null)
  const [copied, setCopied] = useState(false)

  // Auto-scroll to bottom when output changes
  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight
    }
  }, [output])

  // Copy with feedback
  const handleCopy = () => {
    if (output) {
      navigator.clipboard.writeText(output)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
    if (onCopy) onCopy()
  }

  // Format output for display
  const formatOutput = () => {
    if (error) {
      return (
        <div className="p-4">
          <div className="flex items-center space-x-2 text-red-400 mb-2">
            <XCircle className="w-5 h-5" />
            <span className="font-medium">Error</span>
          </div>
          <p className="text-red-300">{error}</p>
        </div>
      )
    }

    if (isLoading) {
      return (
        <div className="p-4 flex items-center justify-center">
          <div className="flex items-center space-x-2 text-primary-400">
            <div className="w-5 h-5 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
            <span>Processing...</span>
          </div>
        </div>
      )
    }

    if (!output) {
      return (
        <div className="p-4 flex items-center justify-center text-gray-500">
          <div className="flex items-center space-x-2">
            <Terminal className="w-5 h-5" />
            <span>No output yet. Run Obfuscate to see results.</span>
          </div>
        </div>
      )
    }

    // Syntax highlight the output
    return (
      <pre 
        ref={outputRef}
        className="p-4 text-sm overflow-auto scrollbar-thin font-mono"
        style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}
      >
        <code className="text-gray-300">{output}</code>
      </pre>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-dark-700">
        <div className="flex items-center space-x-2">
          <Terminal className="w-5 h-5 text-gray-400" />
          <span className="text-sm font-medium text-gray-300">OUTPUT</span>
        </div>
        
        <div className="flex items-center space-x-2">
          <button
            onClick={handleCopy}
            disabled={!output || error}
            className={`p-1 rounded transition-colors ${
              copied 
                ? 'bg-green-600 text-white' 
                : 'text-gray-400 hover:text-white hover:bg-dark-700'
            }`}
            title="Copy to clipboard"
          >
            {copied ? <CheckCircle className="w-4 h-4" /> : <ClipboardCopy className="w-4 h-4" />}
          </button>
          
          <button
            onClick={onDownload}
            disabled={!output || error}
            className="p-1 text-gray-400 hover:text-white hover:bg-dark-700 rounded transition-colors"
            title="Download"
          >
            <Download className="w-4 h-4" />
          </button>
          
          <button
            onClick={onClear}
            disabled={!output && !error}
            className="p-1 text-gray-400 hover:text-white hover:bg-dark-700 rounded transition-colors"
            title="Clear"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Output Content */}
      <div className="flex-1 overflow-auto bg-dark-800">
        {formatOutput()}
      </div>

      {/* Status */}
      {output && !error && (
        <div className="px-3 py-2 text-xs text-green-400 border-t border-dark-700">
          <div className="flex items-center space-x-1">
            <CheckCircle className="w-3 h-3" />
            <span>Obfuscation successful</span>
            <span className="mx-2">|</span>
            <span>{output.length} characters</span>
          </div>
        </div>
      )}
    </div>
  )
}

export default OutputPanel
