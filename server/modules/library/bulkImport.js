#!/usr/bin/env node
// Bulk-import audio files from a directory into the database.
// Usage: node server/modules/library/bulkImport.js [dir]
// Default dir: ./songs
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const mm = require('music-metadata');
const Song = require('../../models/Song');
const User = require('../../models/User');
const { MONGODB_URI, UPLOAD_DIR, SONGS_DIR_NAME, COVERS_DIR_NAME } = require('../../config');

const AUDIO_EXTS = new Set(['.flac', '.wav', '.mp3', '.m4a']);

// Attribute imports to a real account so the owner can manage the tracks from
// the UI (delete is owner-only). Prefers $IMPORT_USER, then the first account
// registered, and only falls back to a synthetic admin on an empty database.
async function getImportUser() {
  if (process.env.IMPORT_USER) {
    const named = await User.findOne({ username: process.env.IMPORT_USER });
    if (!named) throw new Error(`IMPORT_USER "${process.env.IMPORT_USER}" not found.`);
    return named;
  }

  // Skip the shared guest account — it cannot manage tracks, so attributing
  // imports to it would leave them undeletable from the UI.
  const first = await User.findOne({ isGuest: { $ne: true } }).sort({ createdAt: 1 });
  if (first) return first;

  console.log('No accounts yet — importing as "admin". Register in the web UI,');
  console.log('then re-run with IMPORT_USER=<your-username> to reattribute.');
  return User.create({
    username: 'admin',
    email: 'admin@lossly.local',
    password: `admin_${Math.random().toString(36).slice(2)}`,
  });
}

// Music libraries are almost always nested (Artist/Album/track.flac), so walk
// the tree rather than only reading the top level.
function findAudioFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...findAudioFiles(full));
    } else if (AUDIO_EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

async function extractMeta(filePath) {
  const stream = fs.createReadStream(filePath);
  try {
    return await mm.parseStream(stream, { skipPostHeaders: true });
  } catch {
    return null;
  } finally {
    stream.destroy();
  }
}

function guessFromFilename(filename) {
  const name = path.parse(filename).name;
  // "01. Title" or "01 - Artist - Title"
  const parts = name.replace(/^\d+[\.\s-]+/, '').split(/\s+-\s+/);
  return {
    title: parts[parts.length - 1]?.trim() || name,
    artist: parts.length > 1 ? parts[0].trim() : 'Unknown Artist',
    album: parts.length > 2 ? parts[1].trim() : 'Unknown Album',
  };
}

async function run() {
  const inputDir = process.argv[2] || path.join(process.cwd(), 'songs');

  if (!fs.existsSync(inputDir)) {
    console.error(`No such directory: ${inputDir}`);
    console.error('Inside the container the drop folder is mounted at /import, so run:');
    console.error('  docker compose exec app npm run import -- /import');
    process.exit(1);
  }
  const destSongs = path.join(UPLOAD_DIR, SONGS_DIR_NAME);
  const destCovers = path.join(UPLOAD_DIR, COVERS_DIR_NAME);
  fs.mkdirSync(destSongs, { recursive: true });
  fs.mkdirSync(destCovers, { recursive: true });

  await mongoose.connect(MONGODB_URI);
  console.log('Connected to MongoDB');

  const admin = await getImportUser();
  const files = findAudioFiles(inputDir);
  console.log(`Found ${files.length} audio files in ${inputDir}`);

  if (files.length === 0) {
    const present = fs.readdirSync(inputDir).slice(0, 10);
    console.warn(`\nNothing to import. ${inputDir} contains: ${present.join(', ') || '(empty)'}`);
    console.warn(`Recognised extensions: ${[...AUDIO_EXTS].join(', ')}`);
    console.warn('If this looks empty but your files are on the host, the ./songs');
    console.warn('volume mount is not reaching the container — check docker-compose.yml.');
  }

  let imported = 0;
  let skipped = 0;

  for (const srcPath of files) {
    const file = path.basename(srcPath);
    // Prefix keeps names unique; strip characters that are awkward in a URL.
    const safeName = file.replace(/[^\w.\-]+/g, '_');
    const destName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`;
    const destPath = path.join(destSongs, destName);

    const meta = await extractMeta(srcPath);
    const guess = guessFromFilename(file);
    const format = path.extname(file).toUpperCase().slice(1);

    const title = meta?.common?.title || guess.title;
    const artist = meta?.common?.artist || guess.artist;

    const existing = await Song.findOne({ title, artist });
    if (existing) {
      console.log(`  skip (exists): ${title} – ${artist}`);
      skipped++;
      continue;
    }

    // Copy file to uploads/songs
    fs.copyFileSync(srcPath, destPath);

    // Save cover art if embedded
    let coverArt = 'default-cover.png';
    if (meta?.common?.picture?.length) {
      const pic = meta.common.picture[0];
      const mimeToExt = { 'image/jpeg': '.jpg', 'image/png': '.png' };
      const ext = mimeToExt[pic.format] || '.jpg';
      const coverName = `${Date.now()}-cover${ext}`;
      fs.writeFileSync(path.join(destCovers, coverName), pic.data);
      coverArt = coverName;
    }

    // music-metadata exposes this as numberOfChannels; the old `channels` key
    // was always undefined, so this never once evaluated true.
    const hasDolbyAtmos = (meta?.format?.numberOfChannels || 0) >= 6 &&
      ['FLAC', 'WAV'].includes(meta?.format?.container?.toUpperCase());

    await Song.create({
      title,
      artist: artist,
      album: meta?.common?.album || guess.album,
      genre: meta?.common?.genre?.[0] || 'Unknown',
      duration: meta?.format?.duration || 0,
      bitrate: meta?.format?.bitrate ? Math.round(meta.format.bitrate / 1000) : 1411,
      format,
      audioFile: destName,
      coverArt,
      hasDolbyAtmos,
      addedBy: admin._id,
    });

    console.log(`  imported: ${title} – ${artist} (${format})`);
    imported++;
  }

  console.log(`\nDone. ${imported} imported, ${skipped} skipped.`);
  await mongoose.disconnect();
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
