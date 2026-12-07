import React from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { GameProvider } from './contexts/GameContext';
import Home from './pages/Home';
import CharacterSelect from './pages/CharacterSelect';
import Game from './pages/Game';
import Admin from './pages/Admin';
import RequireLobbyPlayer from './components/RequireLobbyPlayer';
import './App.css';

function App() {
  return (
    <GameProvider>
      <HashRouter>
        <div className="App">
          <header className="App-header">
            <div className="version-info">v0.2.3</div>
          </header>
          <main>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/select" element={<RequireLobbyPlayer><CharacterSelect /></RequireLobbyPlayer>} />
              <Route path="/game/:gameId" element={<RequireLobbyPlayer><Game /></RequireLobbyPlayer>} />
              <Route path="/admin" element={<RequireLobbyPlayer><Admin /></RequireLobbyPlayer>} />
            </Routes>
          </main>
        </div>
      </HashRouter>
    </GameProvider>
  );
}

export default App;