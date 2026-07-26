const fs = require('fs');
const path = require('path');
const mm = require('music-metadata');
const {
  UPLOAD_DIR,
  SONGS_DIR_NAME,
  COVERS_DIR_NAME,
} = require('../../config');

const songsDir = () => path.join(UPLOAD_DIR, SONGS_DIR_NAME);
const coversDir = () => path.join(UPLOAD_DIR, COVERS_DIR_NAME);

function ensureDirs() {
  fs.mkdirSync(songsDir(), { recursive: true });
  fs.mkdirSync(coversDir(), { recursive: true });
}

// Resolve a stored filename inside `baseDir`, refusing anything that escapes it.
// Filenames come from the database, but a traversal value there must never let a
// request read outside the upload tree.
function safeResolve(baseDir, filename) {
  if (!filename || typeof filename !== 'string') return null;
  const resolved = path.resolve(baseDir, filename);
  const base = path.resolve(baseDir);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) return null;
  return resolved;
}

const songFilePath = (filename) => safeResolve(songsDir(), filename);
const coverFilePath = (filename) => safeResolve(coversDir(), filename);

async function extractMetadata(filePath) {
  const stream = fs.createReadStream(filePath);
  try {
    return await mm.parseStream(stream, { skipPostHeaders: true });
  } catch {
    return null;
  } finally {
    stream.destroy();
  }
}

const PICTURE_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

// Pull embedded cover art out of the file and persist it next to the audio.
// Returns the stored filename, or null when the file carries no artwork.
function saveEmbeddedCover(metadata) {
  const picture = metadata?.common?.picture?.[0];
  if (!picture) return null;

  const ext = PICTURE_EXT[picture.format?.toLowerCase()] || '.jpg';
  const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-cover${ext}`;
  ensureDirs();
  fs.writeFileSync(path.join(coversDir(), filename), picture.data);
  return filename;
}

// Lossless multichannel content is the only thing we flag as Atmos-capable;
// this mirrors the heuristic the bulk importer uses.
function detectDolbyAtmos(metadata) {
  const fmt = metadata?.format;
  if (!fmt) return false;
  const container = String(fmt.container || '').toUpperCase();
  return (fmt.numberOfChannels || 0) >= 6 && (container.includes('FLAC') || container.includes('WAV'));
}

// Build the Song fields for an uploaded file, letting explicit form values win
// over whatever the tags say.
async function buildSongDoc(file, body, userId) {
  const filePath = path.join(songsDir(), file.filename);
  const metadata = await extractMetadata(filePath);

  const fallback = path.parse(file.originalname).name;
  const format = path.extname(file.filename).slice(1).toUpperCase() || 'FLAC';

  return {
    title: body.title || metadata?.common?.title || fallback,
    artist: body.artist || metadata?.common?.artist || 'Unknown Artist',
    album: body.album || metadata?.common?.album || 'Unknown Album',
    genre: body.genre || metadata?.common?.genre?.[0] || 'Unknown Genre',
    releaseDate: body.releaseDate || metadata?.common?.date || undefined,
    audioFile: file.filename,
    coverArt: saveEmbeddedCover(metadata) || 'default-cover.png',
    duration: metadata?.format?.duration || 0,
    bitrate: metadata?.format?.bitrate
      ? Math.round(metadata.format.bitrate / 1000)
      : 1411,
    format,
    hasDolbyAtmos: detectDolbyAtmos(metadata),
    addedBy: userId,
  };
}

// Remove the audio file and any non-default cover art for a song. Best-effort:
// a missing file on disk should not block deleting the database record.
function removeSongFiles(song) {
  const audio = songFilePath(song.audioFile);
  if (audio) fs.promises.unlink(audio).catch(() => {});

  if (song.coverArt && song.coverArt !== 'default-cover.png') {
    const cover = coverFilePath(song.coverArt);
    if (cover) fs.promises.unlink(cover).catch(() => {});
  }
}

module.exports = {
  ensureDirs,
  songsDir,
  coversDir,
  songFilePath,
  coverFilePath,
  extractMetadata,
  saveEmbeddedCover,
  detectDolbyAtmos,
  buildSongDoc,
  removeSongFiles,
};
