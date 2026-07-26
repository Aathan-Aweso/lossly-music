import React, { useRef, useEffect, useState } from 'react';
import { usePlayer } from '../contexts/PlayerContext';
import { checkDolbyAtmosSupport } from '../utils/audioUtils';
import config from '../config';
import {
  PlayIcon,
  PauseIcon,
  ForwardIcon,
  BackwardIcon,
  SpeakerWaveIcon,
  SpeakerXMarkIcon,
  ArrowPathIcon,
  ArrowsRightLeftIcon,
  SignalIcon,
  UserGroupIcon,
} from '@heroicons/react/24/solid';

const QUALITY_OPTIONS = [
  { value: 'lossless', label: 'Lossless',    desc: 'FLAC · max quality' },
  { value: 'opus128',  label: 'High',         desc: 'Opus 128 kbps' },
  { value: 'opus64',   label: 'Data Saver',   desc: 'Opus 64 kbps' },
];

const Player = () => {
  const {
    currentSong, isPlaying, togglePlay,
    playNext, playPrevious,
    volume, setVolume,
    shuffle, toggleShuffle,
    repeat, toggleRepeat,
    progress, seekTo, duration, currentTime,
    queue, listeningTime,
    quality, setQuality,
    roomId, roomMemberCount, roomSyncStatus,
    joinRoom, leaveRoom,
  } = usePlayer();

  const [isDragging, setIsDragging] = useState(false);
  const [hasDolbyAtmos, setHasDolbyAtmos] = useState(false);
  const [roomInput, setRoomInput] = useState('');
  const [roomError, setRoomError] = useState('');
  const [isJoiningRoom, setIsJoiningRoom] = useState(false);
  const [showQuality, setShowQuality] = useState(false);
  const progressBarRef = useRef(null);

  useEffect(() => {
    checkDolbyAtmosSupport().then(setHasDolbyAtmos);
  }, []);

  useEffect(() => { setRoomInput(roomId || ''); }, [roomId]);

  const handleJoinRoom = async () => {
    setRoomError('');
    if (!roomInput.trim()) { setRoomError('Enter a room id'); return; }
    setIsJoiningRoom(true);
    try {
      await joinRoom(roomInput);
    } catch (err) {
      setRoomError(err?.message || 'Unable to join room');
    } finally {
      setIsJoiningRoom(false);
    }
  };

  const handleLeaveRoom = async () => {
    await leaveRoom();
    setRoomInput('');
    setRoomError('');
  };

  const calcSeek = (e) => {
    const bar = progressBarRef.current;
    if (!bar) return 0;
    const rect = bar.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * duration;
  };

  const fmt = (t) => {
    const s = Number.isFinite(t) ? t : 0;
    return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  };

  const fmtListened = (s) => {
    const n = Number.isFinite(s) ? s : 0;
    const h = Math.floor(n / 3600);
    const m = Math.floor((n % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const syncColor = roomSyncStatus === 'synced'
    ? 'text-emerald-400'
    : roomSyncStatus === 'degraded'
      ? 'text-amber-400'
      : 'text-gray-400';

  const currentQualityLabel = QUALITY_OPTIONS.find(o => o.value === quality)?.label || 'Lossless';

  if (!currentSong) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-gray-950/85 backdrop-blur-2xl">
      {/* Progress doubles as a hairline across the very top of the bar. */}
      <div className="h-px w-full bg-white/5">
        <div
          className="h-full bg-gradient-to-r from-primary-500 to-primary-300 transition-[width] duration-200"
          style={{ width: `${Math.max(0, Math.min(100, progress || 0))}%` }}
        />
      </div>
      <div className="mx-auto w-full max-w-7xl px-4 py-3 md:px-8">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">

          {/* Song info */}
          <div className="flex min-w-0 items-center gap-3 lg:w-1/3">
            <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-xl bg-white/5 shadow-lift">
              {currentSong.coverArt ? (
                <img
                  src={`${config.API_URL}/api/songs/cover/${currentSong.coverArt}`}
                  alt={currentSong.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-gray-600">
                  <span className="text-xs font-bold">♪</span>
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold tracking-tight text-white">{currentSong.title}</h3>
              <p className="truncate text-xs text-gray-400">{currentSong.artist}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {currentSong.format === 'FLAC' && quality === 'lossless' && (
                  <span className="chip chip-lossless">
                    <span className="h-1 w-1 rounded-full bg-primary-400" />
                    {currentSong.bitrate ? `${currentSong.bitrate} kbps` : 'Lossless'}
                  </span>
                )}
                {currentSong.hasDolbyAtmos && hasDolbyAtmos && (
                  <span className="chip chip-hires">Atmos</span>
                )}
                {currentSong.analysis?.bpm && (
                  <span className="chip chip-muted tabular">
                    {Math.round(currentSong.analysis.bpm)} BPM
                    {currentSong.analysis.camelot ? ` · ${currentSong.analysis.camelot}` : ''}
                  </span>
                )}
                <span className="tabular text-[10px] text-gray-600">
                  {fmtListened(listeningTime)} listened
                </span>
              </div>
            </div>
          </div>

          {/* Playback controls + progress */}
          <div className="lg:w-1/3">
            <div className="flex items-center justify-center gap-3">
              <button onClick={playPrevious} className="rounded-lg p-2 text-gray-400 transition hover:bg-white/5 hover:text-white disabled:opacity-30" disabled={!queue.length}>
                <BackwardIcon className="h-5 w-5" />
              </button>
              <button
                onClick={toggleShuffle}
                className={`rounded-lg p-2 transition hover:bg-white/5 disabled:opacity-30 ${shuffle ? 'text-primary-400' : 'text-gray-400 hover:text-white'}`}
                disabled={!queue.length}
              >
                <ArrowsRightLeftIcon className="h-5 w-5" />
              </button>
              <button
                onClick={togglePlay}
                className="rounded-full bg-white p-2.5 text-gray-950 transition hover:scale-105 hover:shadow-glow active:scale-95"
              >
                {isPlaying ? <PauseIcon className="h-5 w-5" /> : <PlayIcon className="h-5 w-5" />}
              </button>
              <button
                onClick={toggleRepeat}
                className={`rounded-lg p-2 transition hover:bg-white/5 ${repeat !== 'none' ? 'text-primary-400' : 'text-gray-400 hover:text-white'}`}
              >
                <ArrowPathIcon className={`h-5 w-5 ${repeat === 'one' ? 'rotate-180' : ''}`} />
              </button>
              <button onClick={playNext} className="rounded-lg p-2 text-gray-400 transition hover:bg-white/5 hover:text-white disabled:opacity-30" disabled={!queue.length}>
                <ForwardIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <span className="tabular w-10 text-right text-[11px] text-gray-500">{fmt(currentTime)}</span>
              <div
                ref={progressBarRef}
                className="group relative h-1 flex-1 cursor-pointer rounded-full bg-white/10"
                onClick={(e) => { if (!isDragging) seekTo(calcSeek(e)); }}
                onMouseDown={(e) => { setIsDragging(true); seekTo(calcSeek(e)); }}
                onMouseUp={() => setIsDragging(false)}
                onMouseMove={(e) => { if (isDragging) seekTo(calcSeek(e)); }}
                onMouseLeave={() => setIsDragging(false)}
              >
                <div className="h-full rounded-full bg-gradient-to-r from-primary-500 to-primary-300" style={{ width: `${Math.max(0, Math.min(100, progress || 0))}%` }} />
                <div
                  className={`absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-white shadow-glow transition-all ${isDragging ? 'scale-125' : 'scale-0 group-hover:scale-100'}`}
                  style={{ left: `${Math.max(0, Math.min(100, progress || 0))}%` }}
                />
              </div>
              <span className="tabular w-10 text-[11px] text-gray-500">{fmt(duration)}</span>
            </div>
          </div>

          {/* Volume + quality + room */}
          <div className="flex flex-col gap-2 lg:w-1/3 lg:items-end">

            {/* Volume + quality selector */}
            <div className="flex w-full items-center justify-end gap-3">
              <button onClick={() => setVolume(volume === 0 ? 0.8 : 0)} className="text-gray-300 transition hover:text-white">
                {volume === 0 ? <SpeakerXMarkIcon className="h-5 w-5" /> : <SpeakerWaveIcon className="h-5 w-5" />}
              </button>
              <input
                type="range" min="0" max="1" step="0.01" value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="w-24"
              />

              {/* Quality dropdown */}
              <div className="relative">
                <button
                  onClick={() => setShowQuality(v => !v)}
                  className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] font-medium text-gray-300 transition hover:border-white/25 hover:text-white"
                >
                  {currentQualityLabel}
                </button>
                {showQuality && (
                  <div className="absolute bottom-9 right-0 z-50 w-48 overflow-hidden rounded-xl border border-white/10 bg-gray-900/95 shadow-lift backdrop-blur-xl">
                    {QUALITY_OPTIONS.map(opt => (
                      <button
                        key={opt.value}
                        onClick={() => { setQuality(opt.value); setShowQuality(false); }}
                        className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-xs transition hover:bg-white/5 ${quality === opt.value ? 'text-primary-300' : 'text-gray-300'}`}
                      >
                        <span className="font-medium">{opt.label}</span>
                        <span className="text-[10px] text-gray-600">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Room sync */}
            <div className="w-full rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
              <div className="mb-1 flex items-center justify-between text-xs">
                <div className={`flex items-center gap-1 ${syncColor}`}>
                  <SignalIcon className="h-3.5 w-3.5" />
                  <span>{roomId ? `Room ${roomId}` : 'Room sync off'}</span>
                </div>
                <div className="flex items-center gap-1 text-gray-400">
                  <UserGroupIcon className="h-3.5 w-3.5" />
                  <span>{roomMemberCount}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !roomId && handleJoinRoom()}
                  placeholder="room-id"
                  className="h-8 flex-1 rounded-lg border border-white/10 bg-gray-950/60 px-2.5 text-xs text-white outline-none transition focus:border-primary-500/60"
                />
                {!roomId ? (
                  <button
                    onClick={handleJoinRoom}
                    disabled={isJoiningRoom}
                    className="h-8 rounded-lg bg-primary-500 px-3 text-xs font-semibold text-gray-950 transition hover:bg-primary-400 disabled:opacity-50"
                  >
                    {isJoiningRoom ? 'Joining…' : 'Join'}
                  </button>
                ) : (
                  <button
                    onClick={handleLeaveRoom}
                    className="h-8 rounded-lg border border-white/10 px-3 text-xs font-medium text-gray-200 transition hover:bg-white/5"
                  >
                    Leave
                  </button>
                )}
              </div>
              {roomError && <p className="mt-1 text-[11px] text-rose-400">{roomError}</p>}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};

export default Player;
