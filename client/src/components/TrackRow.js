import React from 'react';
import { PlayIcon } from '@heroicons/react/24/solid';

const LOSSLESS_FORMATS = ['FLAC', 'WAV', 'ALAC'];

const fmtDuration = (seconds) => {
  const s = Number.isFinite(seconds) ? seconds : 0;
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

/** Animated level meter marking the row that is currently playing. */
const NowPlayingBars = () => (
  <span className="flex h-4 items-end gap-[2px]" aria-label="Now playing">
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        className="eq-bar h-full w-[2px] animate-bar rounded-full bg-primary-400"
        style={{ animationDelay: `${i * 0.16}s` }}
      />
    ))}
  </span>
);

const TrackRow = ({
  song, index, onPlay, isCurrent, isPlaying, showAtmos, coverBase,
}) => {
  const lossless = LOSSLESS_FORMATS.includes(song.format);
  const analysis = song.analysis;

  return (
    <div
      onClick={onPlay}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPlay();
        }
      }}
      role="button"
      tabIndex={0}
      className={[
        'group row-hover flex cursor-pointer items-center gap-4 border-b px-3 py-3 hairline',
        'last:border-b-0 focus:outline-none',
        'md:px-4',
        isCurrent ? 'bg-primary-400/[0.09]' : '',
      ].join(' ')}
    >
      {/* index / play affordance */}
      <div className="tabular hidden w-6 shrink-0 justify-center text-xs text-faint sm:flex">
        {isPlaying ? (
          <NowPlayingBars />
        ) : (
          <>
            <span className="group-hover:hidden">{index + 1}</span>
            <PlayIcon className="hidden h-3.5 w-3.5 text-ink group-hover:block" />
          </>
        )}
      </div>

      {/* artwork */}
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-bg">
        {song.coverArt ? (
          <img
            src={`${coverBase}/api/songs/cover/${song.coverArt}`}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[9px] font-bold tracking-wider text-faint">
            {song.format || '♪'}
          </div>
        )}
      </div>

      {/* title / artist */}
      <div className="min-w-0 flex-1">
        <h3
          className={[
            'truncate text-sm font-medium',
            isCurrent ? 'text-primary-500 dark:text-primary-300' : 'text-ink',
          ].join(' ')}
        >
          {song.title}
        </h3>
        <p className="truncate text-xs text-muted">
          {song.artist}
          {song.album ? <span className="text-faint"> · {song.album}</span> : null}
        </p>
      </div>

      {/* musical analysis — only once the analyzer has processed the track */}
      {analysis?.bpm && (
        <div className="tabular hidden shrink-0 items-center gap-3 text-[11px] text-muted lg:flex">
          <span title="Tempo">{Math.round(analysis.bpm)} BPM</span>
          {analysis.camelot && (
            <span
              className="rounded border px-1.5 py-0.5 hairline"
              title={`Key ${analysis.key} · Camelot ${analysis.camelot}`}
            >
              {analysis.camelot}
            </span>
          )}
        </div>
      )}

      {/* quality badges */}
      <div className="hidden shrink-0 items-center gap-1.5 md:flex">
        {lossless && (
          <span className="chip chip-lossless" title={`${song.bitrate} kbps ${song.format}`}>
            {song.format}
          </span>
        )}
        {song.hasDolbyAtmos && showAtmos && (
          <span className="chip chip-hires">Atmos</span>
        )}
        {!lossless && song.format && (
          <span className="chip chip-muted">{song.format}</span>
        )}
      </div>

      <span className="tabular w-11 shrink-0 text-right text-xs text-muted">
        {fmtDuration(song.duration)}
      </span>
    </div>
  );
};

export default TrackRow;
