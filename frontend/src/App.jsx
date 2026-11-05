import { useState, useEffect } from 'react'
import Editor from './components/Editor'
import SettingsPanel from './components/SettingsPanel'
import OutputPanel from './components/OutputPanel'
import FileExplorer from './components/FileExplorer'
import Header from './components/Header'

const SAMPLE_CODE = `type User = {
    name: string,
    score: number,
}

local function greet<T>(user: User): string
    return \`Hello {user.name}\`
end

print(greet({
    name = "Player",
    score = 100,
}))

-- This is a comment
local function calculate(a: number, b: number): number
    return a + b
end

print(calculate(5, 10))`

const DEFAULT_OPTIONS = {
  antiTamper: true,
  antiHook: true,
  vmFieldRenaming: true,
  encryptedVm: false,
  hybridMode: false,
  controlFlow: true,
  runtimeStateChain: false,
  lazyRegions: false,
  sensitiveProfiles: false,
  runtimeLease: false,
}

function App() {
  const [files, setFiles] = useState([
    { id: 1, name: 'main.luau', content: SAMPLE_CODE, language: 'lua' }
  ])
  const [activeFileId, setActiveFileId] = useState(1)
  const [obfuscationOptions, setObfuscationOptions] = useState(DEFAULT_OPTIONS)
  const [output, setOutput] = useState('')
  const [isObfuscating, setIsObfuscating] = useState(false)
  const [error, setError] = useState(null)
  const [outputFormat, setOutputFormat] = useState('Single file')
  const [buildName, setBuildName] = useState('')

  const activeFile = files.find(f => f.id === activeFileId)

  const handleFileChange = (id, newContent) => {
    setFiles(files.map(f => 
      f.id === id ? { ...f, content: newContent } : f
    ))
  }

  const handleCreateFile = () => {
    const newId = files.length > 0 ? Math.max(...files.map(f => f.id)) + 1 : 1
    const newFile = {
      id: newId,
      name: `script_${newId}.luau`,
      content: '-- New Lua script\n',
      language: 'lua'
    }
    setFiles([...files, newFile])
    setActiveFileId(newId)
  }

  const handleDeleteFile = (id) => {
    if (files.length <= 1) return
    setFiles(files.filter(f => f.id !== id))
    if (activeFileId === id) {
      setActiveFileId(files[0]?.id || 1)
    }
  }

  const handleRenameFile = (id, newName) => {
    setFiles(files.map(f => 
      f.id === id ? { ...f, name: newName } : f
    ))
  }

  const handleObfuscate = async () => {
    if (!activeFile) return

    setIsObfuscating(true)
    setError(null)
    setOutput('')

    try {
      const response = await fetch('/api/obfuscate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code: activeFile.content,
          options: obfuscationOptions,
          format: outputFormat,
          buildName: buildName || undefined
        })
      })

      if (!response.ok) {
        throw new Error(`Obfuscation failed: ${response.statusText}`)
      }

      const result = await response.json()
      setOutput(result.obfuscatedCode || result.output)
    } catch (err) {
      setError(err.message)
      console.error('Obfuscation error:', err)
    } finally {
      setIsObfuscating(false)
    }
  }

  const handleOptionChange = (optionName, value) => {
    setObfuscationOptions(prev => ({
      ...prev,
      [optionName]: value
    }))
  }

  const handleSetActiveFile = (id) => {
    setActiveFileId(id)
  }

  return (
    <div className="min-h-screen bg-dark-900 flex flex-col">
      <Header />
      
      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar - File Explorer */}
        <div className="w-64 bg-dark-800 border-r border-dark-700 flex flex-col">
          <FileExplorer
            files={files}
            activeFileId={activeFileId}
            onCreateFile={handleCreateFile}
            onDeleteFile={handleDeleteFile}
            onRenameFile={handleRenameFile}
            onSelectFile={handleSetActiveFile}
          />
        </div>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Editor Section */}
          <div className="flex-1 flex overflow-hidden">
            <Editor
              file={activeFile}
              onChange={(content) => handleFileChange(activeFileId, content)}
              isReadOnly={false}
            />
          </div>

          {/* Bottom Panel - Output */}
          <div className="h-96 border-t border-dark-700 bg-dark-800">
            <OutputPanel
              output={output}
              error={error}
              isLoading={isObfuscating}
              onCopy={() => navigator.clipboard.writeText(output)}
              onDownload={() => {
                const blob = new Blob([output], { type: 'text/plain' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = `${activeFile?.name || 'output'}.luau`
                a.click()
                URL.revokeObjectURL(url)
              }}
              onClear={() => setOutput('')}
            />
          </div>
        </div>

        {/* Right Sidebar - Settings */}
        <div className="w-80 bg-dark-800 border-l border-dark-700 flex flex-col">
          <SettingsPanel
            options={obfuscationOptions}
            onOptionChange={handleOptionChange}
            outputFormat={outputFormat}
            onOutputFormatChange={setOutputFormat}
            buildName={buildName}
            onBuildNameChange={setBuildName}
            onObfuscate={handleObfuscate}
            isObfuscating={isObfuscating}
          />
        </div>
      </div>
    </div>
  )
}

export default App
