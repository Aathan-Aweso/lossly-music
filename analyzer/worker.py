"""Analysis worker.

Polls MongoDB for tracks with missing or outdated analysis, analyses them, and
writes the result back onto the Song document. Runs as its own container so its
pinned scientific-Python stack stays isolated from the Node app.

Idempotent and safe to restart: work is claimed per-track, and a failure is
recorded on the track rather than retried forever.
"""

from __future__ import annotations

import datetime as dt
import os
import signal
import sys
import time
import traceback

from pymongo import MongoClient, ReturnDocument

from analyze import ANALYSIS_VERSION, analyze

MONGODB_URI = os.environ.get("MONGODB_URI", "mongodb://mongo:27017/lossly-music")
SONGS_DIR = os.environ.get("SONGS_DIR", "/data/uploads/songs")
POLL_SECONDS = int(os.environ.get("ANALYZER_POLL_SECONDS", "20"))
PHRASE_BEATS = int(os.environ.get("ANALYZER_PHRASE_BEATS", "32"))
MAX_ATTEMPTS = int(os.environ.get("ANALYZER_MAX_ATTEMPTS", "3"))

_running = True


def _stop(signum, frame):
    global _running
    _running = False
    print("shutting down after current track…", flush=True)


signal.signal(signal.SIGTERM, _stop)
signal.signal(signal.SIGINT, _stop)


def log(msg):
    print(f"[{dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')}] {msg}",
          flush=True)


def claim_next(songs):
    """Atomically take the next track needing analysis.

    find_one_and_update means two workers never pick the same track, so the
    service can be scaled up without coordination.
    """
    query = {
        "$and": [
            {"$or": [
                {"analysis.version": {"$exists": False}},
                {"analysis.version": {"$lt": ANALYSIS_VERSION}},
            ]},
            {"$or": [
                {"analysis.attempts": {"$exists": False}},
                {"analysis.attempts": {"$lt": MAX_ATTEMPTS}},
            ]},
            # Skip anything already claimed in the last 30 minutes.
            {"$or": [
                {"analysis.claimedAt": {"$exists": False}},
                {"analysis.claimedAt": {
                    "$lt": dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=30)}},
            ]},
        ]
    }
    return songs.find_one_and_update(
        query,
        {"$set": {"analysis.claimedAt": dt.datetime.now(dt.timezone.utc)},
         "$inc": {"analysis.attempts": 1}},
        return_document=ReturnDocument.AFTER,
    )


def process(songs, song):
    title = song.get("title", "?")
    audio = song.get("audioFile")
    if not audio:
        raise ValueError("song has no audioFile")

    path = os.path.join(SONGS_DIR, audio)
    if not os.path.exists(path):
        raise FileNotFoundError(path)

    started = time.monotonic()
    result = analyze(path, phrase_beats=PHRASE_BEATS)
    elapsed = time.monotonic() - started

    result["analyzedAt"] = dt.datetime.now(dt.timezone.utc)
    result["attempts"] = song.get("analysis", {}).get("attempts", 1)
    result["error"] = None

    songs.update_one({"_id": song["_id"]}, {"$set": {"analysis": result},
                                           "$unset": {"analysis.claimedAt": ""}})

    log(f"analysed '{title}' in {elapsed:.1f}s — "
        f"{result['bpm']:.2f} BPM, key {result['key']} ({result['camelot']}), "
        f"{len(result['downbeats'])} downbeats via {result['downbeatSource']}")


def main():
    log(f"analyzer starting (schema v{ANALYSIS_VERSION}, songs dir {SONGS_DIR})")
    client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=10000)
    songs = client.get_database().get_collection("songs")

    try:
        client.admin.command("ping")
        log("connected to MongoDB")
    except Exception as exc:
        log(f"cannot reach MongoDB: {exc}")
        sys.exit(1)

    idle_logged = False
    while _running:
        song = claim_next(songs)

        if song is None:
            if not idle_logged:
                log("nothing to analyse; waiting for new tracks")
                idle_logged = True
            time.sleep(POLL_SECONDS)
            continue

        idle_logged = False
        try:
            process(songs, song)
        except Exception as exc:
            # Record the failure on the track. attempts has already been
            # incremented, so a file that always fails stops after MAX_ATTEMPTS
            # instead of blocking the queue forever.
            log(f"FAILED '{song.get('title', '?')}': {exc}")
            traceback.print_exc()
            songs.update_one(
                {"_id": song["_id"]},
                {"$set": {"analysis.error": str(exc)},
                 "$unset": {"analysis.claimedAt": ""}},
            )

    log("stopped")


if __name__ == "__main__":
    main()
