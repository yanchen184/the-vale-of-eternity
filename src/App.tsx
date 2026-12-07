/**
 * Main App component
 * Unified Firebase Architecture v4.0.0
 * @version 4.0.0
 */
console.log('[App.tsx] v4.0.0 loaded - Unified Firebase Architecture')

import { RequireLobby } from '@/components/RequireLobby'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Home, Lobby, Tutorial, CardGallery, GameBoard, MultiplayerGame } from '@/pages'
import SinglePlayerGameUnified from '@/pages/SinglePlayerGameUnified'
import { MultiplayerLobby } from '@/pages/MultiplayerLobby'
import { MahjongLayoutDemo } from '@/pages/MahjongLayoutDemo'
import CoinAnimationDemo from '@/pages/CoinAnimationDemo'
import { SoundTest } from '@/pages/SoundTest'
import { ToastContainer } from '@/components/ui'
import { useToastStore } from '@/stores'
import { APP_VERSION } from '@/data/constants'

// Log version on app start
console.log(`[The Vale of Eternity] v${APP_VERSION} - Unified Firebase Mode`)

function App() {
  const { toasts, removeToast } = useToastStore()

  return (
    <BrowserRouter basename="/the-vale-of-eternity">
      <div className="min-h-screen bg-slate-900" data-testid="app">
        <Routes>
          <Route path="/" element={<Home />} />
          {/* Multiplayer Mode */}
          <Route path="/multiplayer" element={<RequireLobby><MultiplayerLobby /></RequireLobby>} />
          <Route path="/multiplayer/:gameId" element={<RequireLobby><MultiplayerGame /></RequireLobby>} />
          {/* Single Player Mode - Unified Firebase */}
          <Route path="/play" element={<RequireLobby><Lobby /></RequireLobby>} />
          <Route path="/game" element={<RequireLobby><SinglePlayerGameUnified /></RequireLobby>} />
          {/* New GameBoard with core UI components */}
          <Route path="/gameboard" element={<RequireLobby><GameBoard /></RequireLobby>} />
          {/* Legacy routes - redirect to new paths */}
          <Route path="/local" element={<Navigate to="/play" replace />} />
          <Route path="/game/local" element={<Navigate to="/game" replace />} />
          {/* Tutorial and Card Gallery */}
          <Route path="/tutorial" element={<Tutorial />} />
          <Route path="/cards" element={<CardGallery />} />
          {/* Mahjong Layout Demo */}
          <Route path="/mahjong-demo" element={<MahjongLayoutDemo />} />
          {/* Coin Animation Demo */}
          <Route path="/coin-demo" element={<CoinAnimationDemo />} />
          {/* Sound Test */}
          <Route path="/sound-test" element={<SoundTest />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>

        {/* Toast notifications */}
        <ToastContainer toasts={toasts} onClose={removeToast} />
      </div>
    </BrowserRouter>
  )
}

export default App
