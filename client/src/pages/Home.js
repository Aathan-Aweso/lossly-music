import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { usePlayer } from '../contexts/PlayerContext';
import { checkDolbyAtmosSupport } from '../utils/audioUtils';
import TrackRow from '../components/TrackRow';
import config from '../config';

const Home = () => {
  const [playlists, setPlaylists] = useState([]);
  const [songs, setSongs] = useState([]);
  const [hasDolbyAtmos, setHasDolbyAtmos] = useState(false);
  const [loading, setLoading] = useState(true);
  const { playQueue, currentSong, isPlaying } = usePlayer();

  useEffect(() => {
    checkDolbyAtmosSupport().then(setHasDolbyAtmos);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [playlistsRes, songsRes] = await Promise.all([
          axios.get('/api/playlists/public').catch(() => ({ data: [] })),
          axios.get('/api/songs'),
        ]);
        setPlaylists(playlistsRes.data.slice(0, 6));
        setSongs(songsRes.data);
      } catch (err) {
        console.error('Error fetching library:', err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Headline figures for the hero — computed rather than hardcoded so they
  // stay honest as the library grows.
  const stats = useMemo(() => {
    const lossless = songs.filter((s) => ['FLAC', 'WAV'].includes(s.format)).length;
    const totalSeconds = songs.reduce((sum, s) => sum + (s.duration || 0), 0);
    const analysed = songs.filter((s) => s.analysis?.bpm).length;
    const peakRate = songs.reduce((max, s) => Math.max(max, s.bitrate || 0), 0);
    return {
      count: songs.length,
      lossless,
      analysed,
      peakRate,
      hours: Math.round(totalSeconds / 360) / 10,
    };
  }, [songs]);

  return (
    <div className="space-y-12">
      {/* ── hero ──────────────────────────────────────────────────────────── */}
      <section className="animate-rise overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.07] via-white/[0.03] to-transparent p-8 md:p-12">
        <span className="chip chip-lossless">
          <span className="h-1.5 w-1.5 rounded-full bg-primary-400" />
          Bit-perfect
        </span>

        <h1 className="mt-5 max-w-3xl text-3xl font-semibold leading-[1.1] tracking-tight text-white md:text-5xl">
          Your library, streamed exactly as it was mastered.
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-gray-400 md:text-base">
          No transcoding, no loudness normalisation, no re-encoding. Every byte
          delivered is the byte on disk — verified end to end.
        </p>

        <dl className="mt-8 grid max-w-2xl grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">
          {[
            { label: 'Tracks', value: stats.count || '—' },
            { label: 'Lossless', value: stats.lossless || '—' },
            { label: 'Hours', value: stats.hours ? `${stats.hours}` : '—' },
            { label: 'Peak rate', value: stats.peakRate ? `${stats.peakRate}k` : '—' },
          ].map((s) => (
            <div key={s.label}>
              <dt className="text-[10px] font-semibold uppercase tracking-[0.15em] text-gray-500">
                {s.label}
              </dt>
              <dd className="tabular mt-1 text-2xl font-semibold text-white">{s.value}</dd>
            </div>
          ))}
        </dl>

        {songs.length > 0 && (
          <div className="mt-8 flex flex-wrap gap-3">
            <button onClick={() => playQueue(songs, 0)} className="btn btn-primary">
              Play library
            </button>
            <button
              onClick={() => playQueue(songs, Math.floor(Math.random() * songs.length))}
              className="btn btn-ghost"
            >
              Shuffle
            </button>
          </div>
        )}
      </section>

      {/* ── playlists ─────────────────────────────────────────────────────── */}
      {playlists.length > 0 && (
        <section>
          <div className="rule mb-5 flex items-end justify-between">
            <h2 className="text-lg font-semibold tracking-tight text-white">Playlists</h2>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {playlists.map((p) => (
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

      {/* ── tracks ────────────────────────────────────────────────────────── */}
      <section>
        <div className="rule mb-4 flex items-end justify-between">
          <h2 className="text-lg font-semibold tracking-tight text-white">All tracks</h2>
          {stats.analysed > 0 && (
            <span className="tabular text-xs text-gray-500">
              {stats.analysed}/{stats.count} analysed for blending
            </span>
          )}
        </div>

        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-white/[0.03]" />
            ))}
          </div>
        ) : songs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 p-12 text-center">
            <p className="text-sm font-medium text-gray-300">No tracks yet</p>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-gray-500">
              Drop files into the <code className="text-gray-400">songs/</code> folder
              on the server, then run{' '}
              <code className="text-gray-400">
                docker compose exec app npm run import -- /import
              </code>
              .
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-white/10">
            {songs.map((song, i) => (
              <TrackRow
                key={song._id}
                song={song}
                index={i}
                onPlay={() => playQueue(songs, i)}
                isCurrent={currentSong?._id === song._id}
                isPlaying={isPlaying && currentSong?._id === song._id}
                showAtmos={hasDolbyAtmos}
                coverBase={config.API_URL}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default Home;
