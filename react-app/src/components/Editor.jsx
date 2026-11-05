import { useState, useEffect, useRef, useCallback } from 'react'
import { ClipboardCopy, Eye, EyeOff } from 'lucide-react'

const LuaKeywords = new Set([
  'local', 'function', 'end', 'if', 'then', 'else', 'elseif', 'for', 'in', 
  'do', 'while', 'repeat', 'until', 'return', 'break', 'continue', 'and', 
  'or', 'not', 'type', 'export', 'typeof', 'nil', 'true', 'false'
])

const LuaBuiltins = new Set([
  'print', 'warn', 'error', 'assert', 'pairs', 'ipairs', 'tostring', 
  'tonumber', 'setmetatable', 'getmetatable', 'require', 'game', 'workspace',
  'task', 'math', 'string', 'table', 'Vector3', 'CFrame', 'Instance', 'coroutine'
])

function Editor({ file, onChange, isReadOnly }) {
  const [content, setContent] = useState(file?.content || '')
  const [showLineNumbers, setShowLineNumbers] = useState(true)
  const [fontSize, setFontSize] = useState(14)
  const textareaRef = useRef(null)
  const highlightRef = useRef(null)

  // Sync content with file prop
  useEffect(() => {
    if (file?.content !== content) {
      setContent(file?.content || '')
    }
  }, [file?.content])

  // Handle content changes
  const handleChange = (e) => {
    const newContent = e.target.value
    setContent(newContent)
    if (onChange) {
      onChange(newContent)
    }
  }

  // Highlight code
  const highlightCode = useCallback(() => {
    if (!content || !highlightRef.current) return

    const lines = content.split('\n')
    const highlightedLines = lines.map((line, lineIndex) => {
      const highlightedLine = highlightLine(line, lineIndex)
      return (
        <div key={lineIndex} className="code-line">
          {showLineNumbers && (
            <div className="code-line-number">{lineIndex + 1}</div>
          )}
          <div className="code-content" dangerouslySetInnerHTML={{ __html: highlightedLine }} />
        </div>
      )
    })

    // Update the highlight div
    highlightRef.current.innerHTML = ''
    highlightedLines.forEach(line => {
      highlightRef.current.appendChild(line)
    })
  }, [content, showLineNumbers])

  // Highlight a single line
  const highlightLine = (line, lineIndex) => {
    let result = ''
    let i = 0
    const len = line.length

    while (i < len) {
      const char = line[i]

      // Handle comments
      if (char === '-' && line[i + 1] === '-') {
        const commentStart = i
        let commentEnd = line.indexOf('\n', i)
        if (commentEnd === -1) commentEnd = len
        const comment = line.slice(commentStart, commentEnd)
        result += `<span class="token-comment">${escapeHtml(comment)}</span>`
        i = commentEnd
        continue
      }

      // Handle multi-line comments
      if (char === '[' && line[i + 1] === '[') {
        const longCommentStart = i
        const longCommentEnd = findLongStringEnd(line, i)
        const longComment = line.slice(longCommentStart, longCommentEnd)
        result += `<span class="token-comment">${escapeHtml(longComment)}</span>`
        i = longCommentEnd
        continue
      }

      // Handle strings
      if (char === '"' || char === "'") {
        const quote = char
        let strEnd = i + 1
        while (strEnd < len && line[strEnd] !== quote) {
          if (line[strEnd] === '\\') strEnd++
          strEnd++
        }
        strEnd = strEnd <= len ? strEnd + 1 : len
        const str = line.slice(i, strEnd)
        result += `<span class="token-string">${escapeHtml(str)}</span>`
        i = strEnd
        continue
      }

      // Handle template strings
      if (char === '`') {
        let templateEnd = i + 1
        let depth = 1
        while (templateEnd < len && depth > 0) {
          if (line[templateEnd] === '\\') {
            templateEnd += 2
            continue
          }
          if (line[templateEnd] === '`') {
            depth--
            if (depth === 0) {
              templateEnd++
              break
            }
          } else if (line[templateEnd] === '{') {
            depth++
          }
          templateEnd++
        }
        const template = line.slice(i, templateEnd)
        result += `<span class="token-string">${escapeHtml(template)}</span>`
        i = templateEnd
        continue
      }

      // Handle numbers
      if (/[\d.]/.test(char)) {
        const numMatch = line.slice(i).match(/^0[xX][\da-fA-F_]+|^0[bB][01_]+|^\d[\d_]*(\.\d[\d_]*)?([eE][+-]?\d+)?|^\.\d+/)
        if (numMatch) {
          const num = numMatch[0]
          result += `<span class="token-number">${escapeHtml(num)}</span>`
          i += num.length
          continue
        }
      }

      // Handle identifiers and keywords
      if (/[A-Za-z_]/.test(char)) {
        const identMatch = line.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/)
        if (identMatch) {
          const ident = identMatch[0]
          let className = 'token-identifier'

          if (LuaKeywords.has(ident)) {
            className = 'token-keyword'
          } else if (LuaBuiltins.has(ident)) {
            className = 'token-builtin'
          } else if (isType(ident, line, i)) {
            className = 'token-type'
          } else if (isFunction(ident, line, i)) {
            className = 'token-function'
          }

          result += `<span class="${className}">${escapeHtml(ident)}</span>`
          i += ident.length
          continue
        }
      }

      // Handle operators and punctuation
      if (/[+\-*/%^&=<>!~|&]/.test(char) || /[(){}[\].,:;]/.test(char)) {
        // Check for multi-character operators
        const opMatch = line.slice(i).match(/^[+\-*/%^&=<>!~|&]+|^[(){}[\].,:;]/)
        if (opMatch) {
          const op = opMatch[0]
          result += `<span class="token-operator">${escapeHtml(op)}</span>`
          i += op.length
          continue
        }
      }

      // Default: just add the character
      result += escapeHtml(char)
      i++
    }

    return result
  }

  // Helper to find end of long string/comment
  const findLongStringEnd = (line, start) => {
    if (line[start] !== '[' || line[start + 1] !== '[') return start + 2
    
    const equalSigns = line.slice(start + 2).match(/^[=]*/)
    const equalCount = equalSigns ? equalSigns[0].length : 0
    const closePattern = ']' + '='.repeat(equalCount) + ']'
    const closeIndex = line.indexOf(closePattern, start + 2 + equalCount)
    
    if (closeIndex === -1) return line.length
    return closeIndex + closePattern.length
  }

  // Check if identifier is a type
  const isType = (ident, line, pos) => {
    const before = line.slice(0, pos)
    const after = line.slice(pos + ident.length)
    
    // Check if it's after 'type' or ':' or '->' or '<'
    if (/\btype\b/.test(before) || /[:<->]\s*$/.test(before)) {
      return true
    }
    
    // Check if it's before '=' or ':' or ',' or ')' or '>'
    if (/^[=:,>)\]\s]/.test(after)) {
      return true
    }
    
    return false
  }

  // Check if identifier is a function
  const isFunction = (ident, line, pos) => {
    const before = line.slice(0, pos)
    const after = line.slice(pos + ident.length)
    
    // Check if it's after 'local' or 'function' or before '('
    if (/\blocal\s+$/.test(before) || /\bfunction\s+$/.test(before)) {
      return true
    }
    
    // Check if next non-space char is '('
    const nextChar = after.match(/\S/)?.[0]
    if (nextChar === '(') {
      return true
    }
    
    return false
  }

  // Escape HTML special characters
  const escapeHtml = (str) => {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  // Sync scroll between textarea and highlight
  const handleScroll = (e) => {
    if (highlightRef.current) {
      highlightRef.current.scrollTop = e.target.scrollTop
      highlightRef.current.scrollLeft = e.target.scrollLeft
    }
  }

  // Keep textarea and highlight in sync
  useEffect(() => {
    if (textareaRef.current && highlightRef.current) {
      const scrollHeight = textareaRef.current.scrollHeight
      const clientHeight = textareaRef.current.clientHeight
      highlightRef.current.style.height = `${scrollHeight}px`
      highlightRef.current.style.minHeight = `${clientHeight}px`
    }
    highlightCode()
  }, [content, showLineNumbers, highlightCode])

  // Handle keyboard shortcuts
  const handleKeyDown = (e) => {
    // Tab key - insert spaces
    if (e.key === 'Tab') {
      e.preventDefault()
      const start = textareaRef.current.selectionStart
      const end = textareaRef.current.selectionEnd
      const spaces = '  ' // 2 spaces for Lua
      
      setContent(prev => {
        const newContent = prev.slice(0, start) + spaces + prev.slice(end)
        return newContent
      })
      
      // Update cursor position
      setTimeout(() => {
        textareaRef.current.selectionStart = start + spaces.length
        textareaRef.current.selectionEnd = start + spaces.length
      }, 0)
    }

    // Ctrl+S to save (prevent default)
    if (e.ctrlKey && e.key === 's') {
      e.preventDefault()
    }
  }

  if (!file) {
    return (
      <div className="flex-1 flex items-center justify-center bg-dark-800">
        <p className="text-gray-400">No file selected</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col flex-1 bg-dark-800 border-r border-dark-700">
      {/* Editor Header */}
      <div className="flex items-center justify-between p-3 border-b border-dark-700">
        <div className="flex items-center space-x-2">
          <span className="text-sm font-medium text-gray-300 truncate max-w-xs">
            {file.name}
          </span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setShowLineNumbers(!showLineNumbers)}
            className="p-1 text-gray-400 hover:text-white hover:bg-dark-700 rounded transition-colors"
            title={showLineNumbers ? 'Hide line numbers' : 'Show line numbers'}
          >
            {showLineNumbers ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </button>
          <button
            onClick={() => {
              if (textareaRef.current) {
                navigator.clipboard.writeText(content)
              }
            }}
            className="p-1 text-gray-400 hover:text-white hover:bg-dark-700 rounded transition-colors"
            title="Copy to clipboard"
          >
            <ClipboardCopy className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Code Editor */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Line numbers and highlighted code */}
        <div 
          ref={highlightRef}
          className="flex-1 px-3 py-2 overflow-auto scrollbar-thin code-editor"
          style={{ fontSize: `${fontSize}px`, lineHeight: `${fontSize * 1.5}px` }}
        />

        {/* Actual textarea (transparent) */}
        <textarea
          ref={textareaRef}
          value={content}
          onChange={handleChange}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          readOnly={isReadOnly}
          spellCheck="false"
          className="absolute inset-0 w-full h-full px-3 py-2 bg-transparent text-transparent caret-white focus:outline-none resize-none scrollbar-thin"
          style={{ 
            fontSize: `${fontSize}px`, 
            lineHeight: `${fontSize * 1.5}px`,
            fontFamily: 'monospace',
            whiteSpace: 'pre'
          }}
        />
      </div>

      {/* Status Bar */}
      <div className="px-3 py-2 text-xs text-gray-500 border-t border-dark-700">
        <span>Ln {content.split('\n').length}, Col {content.split('\n')[content.split('\n').length - 1]?.length || 0}</span>
        <span className="mx-4">|</span>
        <span>Luau</span>
        <span className="mx-4">|</span>
        <span>UTF-8</span>
      </div>
    </div>
  )
}

export default Editor
