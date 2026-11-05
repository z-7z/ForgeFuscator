import { useState } from 'react'
import { Settings, Shield, AlertTriangle, Code, Lock, Zap, Layers, GitBranch, Clock, Package } from 'lucide-react'

const OPTION_GROUPS = [
  {
    title: 'Security Features',
    icon: Shield,
    options: [
      { 
        key: 'antiTamper', 
        label: 'Anti Tamper', 
        description: 'Authenticated payload and integrity checks',
        default: true,
        advanced: false
      },
      { 
        key: 'antiHook', 
        label: 'Anti Hook', 
        description: 'Best-effort checks for replaced runtime functions',
        default: true,
        advanced: false
      },
      { 
        key: 'encryptedVm', 
        label: 'Encrypted VM', 
        description: 'Loads the VM from an authenticated encrypted region',
        default: false,
        advanced: true
      },
      { 
        key: 'runtimeLease', 
        label: 'Runtime Lease', 
        description: 'Requires a configured host adapter and signed lease',
        default: false,
        advanced: true
      }
    ]
  },
  {
    title: 'Obfuscation Features',
    icon: Code,
    options: [
      { 
        key: 'vmFieldRenaming', 
        label: 'VM Field Renaming', 
        description: 'Renames internal VM fields per build',
        default: true,
        advanced: false
      },
      { 
        key: 'controlFlow', 
        label: 'Control Flow', 
        description: 'Applies source transformation when eligible',
        default: true,
        advanced: false
      },
      { 
        key: 'runtimeStateChain', 
        label: 'Runtime State Chain', 
        description: 'Rejects replayed or out-of-order regions',
        default: false,
        advanced: true
      }
    ]
  },
  {
    title: 'Performance Features',
    icon: Zap,
    options: [
      { 
        key: 'hybridMode', 
        label: 'Hybrid Mode', 
        description: 'Uses native adapter regions when available',
        default: false,
        advanced: true
      },
      { 
        key: 'lazyRegions', 
        label: 'Lazy Bytecode Regions', 
        description: 'Splits large payloads into authenticated regions',
        default: false,
        advanced: true
      },
      { 
        key: 'sensitiveProfiles', 
        label: 'Sensitive Function Profiles', 
        description: 'Protects explicit --!protect regions independently',
        default: false,
        advanced: true
      }
    ]
  }
]

function SettingsPanel({
  options,
  onOptionChange,
  outputFormat,
  onOutputFormatChange,
  buildName,
  onBuildNameChange,
  onObfuscate,
  isObfuscating
}) {
  const [showAdvanced, setShowAdvanced] = useState(false)

  const handleToggle = (key) => {
    if (onOptionChange) {
      onOptionChange(key, !options[key])
    }
  }

  const activeOptionsCount = Object.values(options).filter(v => v).length

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-dark-700">
        <div className="flex items-center space-x-2">
          <Settings className="w-5 h-5 text-gray-400" />
          <span className="text-sm font-medium text-gray-300">OBFUSCATION SETTINGS</span>
        </div>
        <span className="text-xs text-primary-400 bg-primary-900/30 px-2 py-1 rounded">
          {activeOptionsCount} active
        </span>
      </div>

      {/* Options */}
      <div className="flex-1 overflow-y-auto scrollbar-thin p-3 space-y-4">
        {OPTION_GROUPS.map(group => (
          <div key={group.title} className="space-y-2">
            <div className="flex items-center space-x-2 mb-2">
              <group.icon className="w-4 h-4 text-gray-400" />
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                {group.title}
              </h3>
            </div>
            
            <div className="space-y-2">
              {group.options.map(option => {
                // Skip advanced options if not shown
                if (option.advanced && !showAdvanced) return null
                
                return (
                  <div 
                    key={option.key}
                    className="p-2 bg-dark-700/50 rounded-lg hover:bg-dark-700 transition-colors"
                  >
                    <div className="flex items-start space-x-2">
                      <button
                        onClick={() => handleToggle(option.key)}
                        className={`flex-shrink-0 w-4 h-4 rounded border transition-colors ${
                          options[option.key] 
                            ? 'bg-primary-600 border-primary-600' 
                            : 'bg-transparent border-dark-600'
                        }`}
                        aria-label={`Toggle ${option.label}`}
                      >
                        {options[option.key] && (
                          <span className="text-white text-xs">✓</span>
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <label className="block text-sm font-medium text-white cursor-pointer">
                          {option.label}
                        </label>
                        <p className="text-xs text-gray-400 line-clamp-2">
                          {option.description}
                        </p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}

        {/* Advanced Toggle */}
        <div className="pt-2 border-t border-dark-700">
          <button
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="flex items-center space-x-2 text-sm text-gray-400 hover:text-white transition-colors"
          >
            <span>{showAdvanced ? 'Hide' : 'Show'} Advanced Options</span>
            {showAdvanced ? '▲' : '▼'}
          </button>
        </div>
      </div>

      {/* Output Settings */}
      <div className="p-3 border-t border-dark-700 space-y-3">
        <div>
          <label className="block text-xs font-medium text-gray-400 mb-1">
            Output Format
          </label>
          <select
            value={outputFormat}
            onChange={(e) => onOutputFormatChange(e.target.value)}
            className="w-full px-3 py-2 bg-dark-700 border border-dark-600 rounded-lg text-white text-sm focus:outline-none focus:ring-1 focus:ring-primary-500"
          >
            <option value="Single file">Single file</option>
            <option value="Minified">Minified</option>
            <option value="Readable">Readable</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-400 mb-1">
            Custom Build Name (Optional)
          </label>
          <input
            type="text"
            value={buildName}
            onChange={(e) => onBuildNameChange(e.target.value)}
            placeholder="my-build"
            className="w-full px-3 py-2 bg-dark-700 border border-dark-600 rounded-lg text-white text-sm placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>

        {/* Obfuscate Button */}
        <button
          onClick={onObfuscate}
          disabled={isObfuscating}
          className={`w-full btn ${isObfuscating ? 'btn-secondary' : 'btn-primary'} flex items-center justify-center space-x-2`}
        >
          {isObfuscating ? (
            <>
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>Obfuscating...</span>
            </>
          ) : (
            <>
              <Shield className="w-4 h-4" />
              <span>Obfuscate</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
}

export default SettingsPanel
