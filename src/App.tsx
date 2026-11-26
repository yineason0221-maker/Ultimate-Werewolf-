import { useState } from 'react'
import { Codex } from './components/Codex'
import { Landing } from './components/Landing'
import { Room } from './components/Room'
import { useTheme } from './hooks'
import { useRoom } from './net/useRoom'

export default function App() {
  const room = useRoom()
  const { theme, toggle } = useTheme()
  const [page, setPage] = useState<'home' | 'codex'>('home')

  return (
    <div className="app">
      {room.view ? (
        <Room room={room} theme={theme} onToggleTheme={toggle} />
      ) : page === 'codex' ? (
        <Codex onBack={() => setPage('home')} theme={theme} onToggleTheme={toggle} />
      ) : (
        <Landing
          room={room}
          theme={theme}
          onToggleTheme={toggle}
          onCodex={() => setPage('codex')}
        />
      )}
    </div>
  )
}
