import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { usePlayer } from '../contexts/PlayerContext';
import { useDebounce } from '../hooks/useDebounce';
import TrackRow from '../components/TrackRow';
import config from '../config';

const Search = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({ songs: [], playlists: [] });
  const [loading, setLoading] = useState(false);
  const debouncedQuery = useDebounce(query, 400);
  const { playQueue, currentSong, isPlaying } = usePlayer();

  useEffect(() => {
    const run = async () => {
      if (!debouncedQuery.trim()) {
        setResults({ songs: [], playlists: [] });
        return;
      }

      setLoading(true);
      try {
        const q = encodeURIComponent(debouncedQuery);
        const [songsRes, playlistsRes] = await Promise.all([
          axios.get(`/api/songs/search?q=${q}`),
          axios.get(`/api/playlists/search?q=${q}`).catch(() => ({ data: [] })),
        ]);
        setResults({ songs: songsRes.data, playlists: playlistsRes.data });
      } catch (err) {
        console.error('Search failed:', err);
      } finally {
        setLoading(false);
      }
    };

    run();
  }, [debouncedQuery]);

  const hasQuery = debouncedQuery.trim().length > 0;
  const empty = hasQuery && !loading && !results.songs.length && !results.playlists.length;

  return (
    <div className="space-y-10">
      <div className="relative">
        <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
        <input
          type="search"
          placeholder="Search tracks, artists, albums…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
          className="input py-4 pl-12 text-base"
        />
      </div>

      {loading && (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-white/[0.03]" />
          ))}
        </div>
      )}

      {empty && (
        <div className="rounded-2xl border border-dashed border-white/10 p-12 text-center">
          <p className="text-sm text-gray-400">
            Nothing matching <span className="text-white">“{debouncedQuery}”</span>
          </p>
        </div>
      )}

      {!loading && results.songs.length > 0 && (
        <section>
          <div className="rule mb-4 flex items-end justify-between">
            <h2 className="text-lg font-semibold tracking-tight text-white">Tracks</h2>
            <span className="tabular text-xs text-gray-500">{results.songs.length}</span>
          </div>
          <div className="overflow-hidden rounded-2xl border border-white/10">
            {results.songs.map((song, i) => (
              <TrackRow
                key={song._id}
                song={song}
                index={i}
                onPlay={() => playQueue(results.songs, i)}
                isCurrent={currentSong?._id === song._id}
                isPlaying={isPlaying && currentSong?._id === song._id}
                showAtmos
                coverBase={config.API_URL}
              />
            ))}
          </div>
        </section>
      )}

      {!loading && results.playlists.length > 0 && (
        <section>
          <div className="rule mb-4">
            <h2 className="text-lg font-semibold tracking-tight text-white">Playlists</h2>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {results.playlists.map((p) => (
              <Link key={p._id} to={`/playlist/${p._id}`} className="card group">
                <div className="mb-3 aspect-square overflow-hidden rounded-xl bg-white/5">
                  <img
                    src={p.coverArt}
                    alt=""
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                  />
                </div>
                <h3 className="truncate text-sm font-medium text-white">{p.name}</h3>
                <p className="tabular mt-0.5 text-xs text-gray-500">
                  {p.songs?.length || 0} tracks
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {!hasQuery && !loading && (
        <div className="py-16 text-center">
          <p className="text-sm text-gray-500">
            Search your library by track, artist, album or genre.
          </p>
        </div>
      )}
    </div>
  );
};

export default Search;
