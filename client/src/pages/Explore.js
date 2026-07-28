import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { PlayIcon, PauseIcon } from '@heroicons/react/24/solid';
import { usePlayer } from '../contexts/PlayerContext';
import config from '../config';

// How far off-centre an item may be and still count as focused.
const FOCUS_BAND = 0.12;
// Horizontal sweep of the arc, in pixels, at full distance from centre.
const ARC_WIDTH = 160;
// Rotation applied to the label at full distance, in degrees.
const ARC_ROTATION = 26;

const Explore = () => {
  const [songs, setSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [focusIndex, setFocusIndex] = useState(0);

  const trackRef = useRef(null);
  const itemRefs = useRef([]);
  const frame = useRef(null);

  const { playQueue, currentSong, isPlaying, togglePlay } = usePlayer();

  useEffect(() => {
    (async () => {
      try {
        const { data } = await axios.get('/api/songs');
        setSongs(data);
      } catch (err) {
        console.error('Error loading library:', err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  /**
   * Position every item on the arc according to its distance from the centre
   * of the viewport.
   *
   * Written straight to CSS variables rather than through React state: this
   * runs on every scroll frame, and re-rendering a list on each one would drop
   * frames badly.
   */
  const layout = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;

    const rect = track.getBoundingClientRect();
    const centre = rect.top + rect.height / 2;
    let nearest = { index: 0, distance: Infinity };

    itemRefs.current.forEach((el, i) => {
      if (!el) return;

      const box = el.getBoundingClientRect();
      const itemCentre = box.top + box.height / 2;
      // -1 at the top of the viewport, 0 centred, +1 at the bottom.
      const d = Math.max(-1.4, Math.min(1.4, (itemCentre - centre) / (rect.height / 2)));
      const abs = Math.abs(d);

      // Squared falloff keeps items near the centre almost straight while
      // those further out sweep away hard — that is what reads as an arc
      // rather than a diagonal.
      el.style.setProperty('--arc-x', `${abs * abs * ARC_WIDTH}px`);
      el.style.setProperty('--arc-rot', `${-d * ARC_ROTATION}deg`);
      el.style.setProperty('--arc-scale', `${Math.max(0.62, 1 - abs * 0.34)}`);
      el.style.setProperty('--arc-opacity', `${Math.max(0.15, 1 - abs * 1.15)}`);

      if (abs < nearest.distance) nearest = { index: i, distance: abs };
    });

    if (nearest.distance < FOCUS_BAND * 4) {
      setFocusIndex((prev) => (prev === nearest.index ? prev : nearest.index));
    }
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !songs.length) return undefined;

    const onScroll = () => {
      if (frame.current) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        layout();
      });
    };

    layout();
    track.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    return () => {
      track.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [songs, layout]);

  const focused = songs[focusIndex];
  const focusedIsCurrent = focused && currentSong?._id === focused._id;

  const handlePlay = (index) => {
    const song = songs[index];
    if (currentSong?._id === song._id) togglePlay();
    else playQueue(songs, index);
  };

  if (loading) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin-slow rounded-full border-2 border-primary-400 border-t-transparent" />
      </div>
    );
  }

  if (!songs.length) {
    return (
      <div className="rounded-2xl border border-dashed p-12 text-center hairline">
        <p className="text-sm font-medium text-ink">Nothing to explore yet</p>
        <p className="mt-2 text-xs text-muted">Import some tracks first.</p>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="rule mb-2 flex items-end justify-between">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Explore</h1>
        <span className="tabular text-xs text-muted">
          {focusIndex + 1} / {songs.length}
        </span>
      </div>

      <div
        ref={trackRef}
        className="arc-track relative h-[calc(100vh-16rem)] overflow-y-auto overflow-x-hidden
                   py-[35vh] pr-2"
      >
        {songs.map((song, i) => {
          const isFocused = i === focusIndex;
          const isCurrent = currentSong?._id === song._id;

          return (
            <div
              key={song._id}
              ref={(el) => { itemRefs.current[i] = el; }}
              className="arc-item mb-6 flex items-center gap-4"
            >
              {/* Circular artwork, as in the reference */}
              <button
                onClick={() => handlePlay(i)}
                aria-label={`Play ${song.title}`}
                className={[
                  'relative h-24 w-24 shrink-0 overflow-hidden rounded-full',
                  'bg-surface transition-shadow duration-300',
                  isFocused ? 'shadow-lift ring-1 ring-primary-400/40' : 'shadow-soft',
                ].join(' ')}
              >
                {song.coverArt ? (
                  <img
                    src={`${config.API_URL}/api/songs/cover/${song.coverArt}`}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-[10px] font-bold text-faint">
                    {song.format || '♪'}
                  </span>
                )}

                {isCurrent && isPlaying && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/45">
                    <span className="flex h-4 items-end gap-[3px]">
                      {[0, 1, 2].map((b) => (
                        <span
                          key={b}
                          className="eq-bar h-full w-[3px] animate-bar rounded-full bg-white"
                          style={{ animationDelay: `${b * 0.16}s` }}
                        />
                      ))}
                    </span>
                  </span>
                )}
              </button>

              {/* Focused item gets the pill with a play control; the rest are
                  just angled labels receding along the arc. */}
              {isFocused ? (
                <div className="panel flex min-w-0 flex-1 items-center gap-3 rounded-full py-2 pl-5 pr-2 shadow-soft">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-semibold tracking-tight text-ink">
                      {song.title}
                    </h2>
                    <p className="truncate text-xs text-muted">{song.artist}</p>
                  </div>

                  {song.analysis?.bpm && (
                    <span className="chip chip-muted tabular hidden sm:inline-flex">
                      {Math.round(song.analysis.bpm)} BPM
                    </span>
                  )}

                  <button
                    onClick={() => handlePlay(i)}
                    className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-primary-500
                               px-5 text-sm font-semibold text-white transition
                               hover:bg-primary-400 hover:shadow-glow active:scale-95"
                  >
                    {focusedIsCurrent && isPlaying ? (
                      <><PauseIcon className="h-4 w-4" /> Pause</>
                    ) : (
                      <><PlayIcon className="h-4 w-4" /> Play</>
                    )}
                  </button>
                </div>
              ) : (
                <div className="min-w-0 select-none">
                  <h2 className="truncate text-xl font-semibold tracking-tight text-muted">
                    {song.title}
                  </h2>
                  <p className="truncate text-sm text-faint">{song.artist}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Fades that hide the hard edges of the scroll area. */}
      <div className="pointer-events-none absolute inset-x-0 top-10 h-28 bg-gradient-to-b from-bg to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-bg to-transparent" />
    </div>
  );
};

export default Explore;
