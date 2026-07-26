"""Import check run at image build time, so a broken stack fails the build
rather than surfacing on the first track analysed."""

import sys

import librosa
import numpy
import pymongo

print(f"librosa {librosa.__version__}, numpy {numpy.__version__}, "
      f"pymongo {pymongo.version}")

try:
    import madmom

    print(f"madmom {madmom.__version__} OK — downbeats will be model-tracked")
except Exception as exc:  # noqa: BLE001 - any failure means the fallback path
    print(f"madmom UNAVAILABLE ({exc.__class__.__name__}: {exc})")
    print("Analyzer will still run, inferring downbeats from onset strength.")
    print("Tracks will record downbeatSource='inferred'.")

# The fallback is viable, so a missing madmom is not a build failure.
sys.exit(0)
