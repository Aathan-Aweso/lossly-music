import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider } from './contexts/AuthContext';
import { PlayerProvider } from './contexts/PlayerContext';
import Navbar from './components/Navbar';
import Player from './components/Player';

// Pages
import Home from './pages/Home';
import Explore from './pages/Explore';
import Search from './pages/Search';
import Playlist from './pages/Playlist';

// Accounts are disabled for now: every visitor is signed in as a guest by
// AuthContext, so there are no auth routes and nothing is behind PrivateRoute.
// Library, Profile and the playlist editors are write-oriented and stay off
// until sign-in returns; their page components are kept in the repo.
function App() {
  return (
    <ThemeProvider>
      <Router>
        <AuthProvider>
          <PlayerProvider>
            <div className="min-h-screen">
              <Navbar />
              <main className="mx-auto w-full max-w-7xl px-4 pb-40 pt-6 md:px-8">
                <Routes>
                  <Route path="/" element={<Home />} />
                  <Route path="/explore" element={<Explore />} />
                  <Route path="/search" element={<Search />} />
                  <Route path="/playlist/:id" element={<Playlist />} />
                  {/* Old auth paths should not 404 for anyone with a bookmark. */}
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </main>
              <Player />
            </div>
          </PlayerProvider>
        </AuthProvider>
      </Router>
    </ThemeProvider>
  );
}

export default App;
