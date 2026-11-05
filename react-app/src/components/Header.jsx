import { ShieldCheck, Code2, Settings, HelpCircle, GitHub } from 'lucide-react'

function Header() {
  return (
    <header className="header-gradient px-6 py-4 shadow-lg">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-8 h-8 text-white" />
            <span className="text-xl font-bold text-white">CRYPT Studio 3</span>
          </div>
          <span className="text-sm text-gray-200 bg-dark-900/30 px-2 py-1 rounded">
            Luau Obfuscator
          </span>
        </div>
        
        <div className="flex items-center space-x-4">
          <a 
            href="https://github.com/z-7z/test" 
            target="_blank" 
            rel="noopener noreferrer"
            className="text-gray-200 hover:text-white transition-colors"
            title="GitHub Repository"
          >
            <GitHub className="w-5 h-5" />
          </a>
          <button 
            className="text-gray-200 hover:text-white transition-colors"
            title="Documentation"
          >
            <HelpCircle className="w-5 h-5" />
          </button>
        </div>
      </div>
    </header>
  )
}

export default Header
