import { useState, useCallback, useRef, useEffect } from 'react'

/**
 * Custom hook for managing code editor state
 * @param {string} initialCode - Initial code content
 * @param {Function} onChange - Change callback
 * @returns {Object} - Editor state and handlers
 */
export function useCodeEditor(initialCode = '', onChange) {
  const [code, setCode] = useState(initialCode)
  const [cursorPosition, setCursorPosition] = useState({ line: 1, column: 1 })
  const [selection, setSelection] = useState(null)
  const [undoStack, setUndoStack] = useState([])
  const [redoStack, setRedoStack] = useState([])
  const textareaRef = useRef(null)

  // Handle code changes
  const handleChange = useCallback((newCode) => {
    setCode(newCode)
    if (onChange) {
      onChange(newCode)
    }
    // Add to undo stack
    setUndoStack(prev => [...prev.slice(-50), code]) // Limit to 50 undo steps
    setRedoStack([]) // Clear redo stack on new change
  }, [code, onChange])

  // Handle cursor position updates
  const updateCursorPosition = useCallback(() => {
    if (textareaRef.current) {
      const { selectionStart, value } = textareaRef.current
      const lines = value.substring(0, selectionStart).split('\n')
      const line = lines.length
      const column = lines[lines.length - 1].length + 1
      setCursorPosition({ line, column })
    }
  }, [])

  // Handle selection updates
  const updateSelection = useCallback(() => {
    if (textareaRef.current) {
      const { selectionStart, selectionEnd } = textareaRef.current
      if (selectionStart !== selectionEnd) {
        const lines = code.split('\n')
        const startLine = code.substring(0, selectionStart).split('\n').length
        const endLine = code.substring(0, selectionEnd).split('\n').length
        const startCol = selectionStart - code.substring(0, selectionStart).lastIndexOf('\n')
        const endCol = selectionEnd - code.substring(0, selectionEnd).lastIndexOf('\n')
        setSelection({ startLine, startCol, endLine, endCol })
      } else {
        setSelection(null)
      }
    }
  }, [code])

  // Undo functionality
  const undo = useCallback(() => {
    if (undoStack.length > 0) {
      const prevCode = undoStack[undoStack.length - 1]
      setRedoStack(prev => [...prev, code])
      setCode(prevCode)
      setUndoStack(prev => prev.slice(0, -1))
      if (onChange) {
        onChange(prevCode)
      }
    }
  }, [code, onChange, undoStack])

  // Redo functionality
  const redo = useCallback(() => {
    if (redoStack.length > 0) {
      const nextCode = redoStack[redoStack.length - 1]
      setUndoStack(prev => [...prev, code])
      setCode(nextCode)
      setRedoStack(prev => prev.slice(0, -1))
      if (onChange) {
        onChange(nextCode)
      }
    }
  }, [code, onChange, redoStack])

  // Handle keyboard shortcuts
  const handleKeyDown = useCallback((e) => {
    // Ctrl+Z for undo
    if (e.ctrlKey && e.key === 'z' && !e.shiftKey) {
      e.preventDefault()
      undo()
    }
    // Ctrl+Y or Ctrl+Shift+Z for redo
    if ((e.ctrlKey && e.key === 'y') || (e.ctrlKey && e.key === 'z' && e.shiftKey)) {
      e.preventDefault()
      redo()
    }
    // Tab key - insert spaces
    if (e.key === 'Tab') {
      e.preventDefault()
      const start = textareaRef.current.selectionStart
      const end = textareaRef.current.selectionEnd
      const spaces = '  ' // 2 spaces for Lua
      
      handleChange(code.substring(0, start) + spaces + code.substring(end))
      
      // Update cursor position
      setTimeout(() => {
        textareaRef.current.selectionStart = start + spaces.length
        textareaRef.current.selectionEnd = start + spaces.length
        updateCursorPosition()
      }, 0)
    }
  }, [code, handleChange, redo, undo, updateCursorPosition])

  // Sync cursor position
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.addEventListener('keydown', handleKeyDown)
      textareaRef.current.addEventListener('keyup', updateCursorPosition)
      textareaRef.current.addEventListener('click', updateCursorPosition)
      textareaRef.current.addEventListener('selectionchange', updateSelection)
      
      return () => {
        textareaRef.current.removeEventListener('keydown', handleKeyDown)
        textareaRef.current.removeEventListener('keyup', updateCursorPosition)
        textareaRef.current.removeEventListener('click', updateCursorPosition)
        textareaRef.current.removeEventListener('selectionchange', updateSelection)
      }
    }
  }, [handleKeyDown, updateCursorPosition, updateSelection])

  return {
    code,
    setCode: handleChange,
    cursorPosition,
    selection,
    textareaRef,
    undo,
    redo,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0
  }
}

/**
 * Get line count from code
 * @param {string} code - Code content
 * @returns {number} - Line count
 */
export function getLineCount(code) {
  return code.split('\n').length
}

/**
 * Get character count from code
 * @param {string} code - Code content
 * @returns {number} - Character count
 */
export function getCharCount(code) {
  return code.length
}

/**
 * Get word count from code
 * @param {string} code - Code content
 * @returns {number} - Word count
 */
export function getWordCount(code) {
  return code.trim() === '' ? 0 : code.trim().split(/\s+/).length
}
