"""Make the recorded voice clips for guided boxing.

The phone's speaking voice doesn't reach Bluetooth headphones on some phones,
so callouts are recorded clips played like the beeps. Uses the free Kokoro
voice model (github.com/thewh1teagle/kokoro-onnx).

  pip install kokoro-onnx soundfile
  python scripts/make-voice.py <kokoro.onnx> <voices.bin> [--all]
"""
import json, subprocess, sys, tempfile, os
import soundfile as sf
from kokoro_onnx import Kokoro

model, voices = sys.argv[1], sys.argv[2]
k = Kokoro(model, voices)
clips = json.load(open('src/lib/voice-clips.json'))
os.makedirs('public/voice', exist_ok=True)
for key, text in clips.items():
    if os.path.exists(f'public/voice/{key}.mp3') and '--all' not in sys.argv:
        continue  # keep existing clips; pass --all to remake every clip
    s, sr = k.create(text, voice='af_heart', speed=1.15, lang='en-us')
    with tempfile.NamedTemporaryFile(suffix='.wav') as w:
        sf.write(w.name, s, sr)
        # Trim silence at both ends so combos sound snappy, then make a small mp3.
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', w.name, '-af',
            'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-14:TP=-1',
            '-ac', '1', '-ar', '24000', '-b:a', '48k', f'public/voice/{key}.mp3'], check=True)
    print(key)
