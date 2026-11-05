import { useState } from 'react'
import { FileText, Plus, MoreVertical, Trash2, Edit2, X } from 'lucide-react'

function FileExplorer({ files, activeFileId, onCreateFile, onDeleteFile, onRenameFile, onSelectFile }) {
  const [contextMenu, setContextMenu] = useState(null)
  const [renamingId, setRenamingId] = useState(null)
  const [renameValue, setRenameValue] = useState('')

  const handleContextMenu = (e, fileId) => {
    e.preventDefault()
    setContextMenu({ x: e.clientX, y: e.clientY, fileId })
  }

  const handleRenameStart = (fileId) => {
    const file = files.find(f => f.id === fileId)
    if (file) {
      setRenamingId(fileId)
      setRenameValue(file.name.replace('.luau', ''))
    }
    setContextMenu(null)
  }

  const handleRenameSubmit = (fileId) => {
    if (renameValue.trim()) {
      onRenameFile(fileId, renameValue.trim() + '.luau')
    }
    setRenamingId(null)
    setRenameValue('')
  }

  const handleDelete = (fileId) => {
    if (window.confirm('Are you sure you want to delete this file?')) {
      onDeleteFile(fileId)
    }
    setContextMenu(null)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-dark-700">
        <span className="text-sm font-medium text-gray-300">EXPLORER</span>
        <button
          onClick={onCreateFile}
          className="p-1 text-gray-400 hover:text-white hover:bg-dark-700 rounded transition-colors"
          title="New File"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* File List */}
      <div className="flex-1 overflow-y-auto scrollbar-thin">
        <ul className="py-2">
          {files.map(file => (
            <li 
              key={file.id}
              onClick={() => onSelectFile(file.id)}
              onContextMenu={(e) => handleContextMenu(e, file.id)}
              className={`px-3 py-2 mx-2 rounded cursor-pointer transition-all ${
                activeFileId === file.id 
                  ? 'bg-primary-600 text-white' 
                  : 'text-gray-300 hover:bg-dark-700'
              }`}
            >
              <div className="flex items-center space-x-2">
                <FileText className="w-4 h-4 flex-shrink-0" />
                {renamingId === file.id ? (
                  <div className="flex-1">
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRenameSubmit(file.id)
                        if (e.key === 'Escape') {
                          setRenamingId(null)
                          setRenameValue('')
                        }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="w-full px-2 py-1 bg-dark-700 text-white rounded text-sm focus:outline-none focus:ring-1 focus:ring-primary-500"
                      autoFocus
                    />
                  </div>
                ) : (
                  <span className="flex-1 truncate text-sm">{file.name}</span>
                )}
                
                {contextMenu?.fileId === file.id && (
                  <div 
                    className="absolute z-50 bg-dark-700 border border-dark-600 rounded shadow-lg py-1 w-40"
                    style={{ left: contextMenu.x, top: contextMenu.y }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => handleRenameStart(file.id)}
                      className="w-full px-3 py-2 text-left text-sm text-gray-300 hover:bg-dark-600 flex items-center space-x-2"
                    >
                      <Edit2 className="w-4 h-4" />
                      <span>Rename</span>
                    </button>
                    <button
                      onClick={() => handleDelete(file.id)}
                      className="w-full px-3 py-2 text-left text-sm text-red-400 hover:bg-dark-600 flex items-center space-x-2"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      {/* Close context menu on click outside */}
      {contextMenu && (
        <div 
          className="fixed inset-0 z-40" 
          onClick={() => setContextMenu(null)}
        />
      )}
    </div>
  )
}

export default FileExplorer
