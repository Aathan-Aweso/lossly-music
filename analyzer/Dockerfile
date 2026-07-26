# Python 3.9 is deliberate: madmom 0.16.1 (the latest release) imports
# collections.MutableSequence, which Python 3.10 removed. Newer Python here
# means madmom silently drops out and downbeat quality degrades.
FROM python:3.9-slim

# ffmpeg decodes whatever librosa/audioread is handed; libsndfile backs
# soundfile. build-essential is needed to compile madmom's Cython extensions.
RUN apt-get update && apt-get install -y --no-install-recommends \
        ffmpeg \
        libsndfile1 \
        build-essential \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./

# NumPy and Cython must exist before madmom's setup.py runs, and madmom needs
# --no-build-isolation so it builds against these pins rather than fetching a
# modern NumPy into an isolated build env.
RUN pip install --no-cache-dir numpy==1.23.5 Cython==0.29.36 \
    && pip install --no-cache-dir --no-build-isolation -r requirements.txt

COPY analyze.py worker.py selfcheck.py ./

# Surface the stack (and whether madmom made it) at build time.
RUN python selfcheck.py

CMD ["python", "worker.py"]
