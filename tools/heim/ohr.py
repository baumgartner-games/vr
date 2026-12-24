"""Whisper als Dauerläufer für server.mjs: je Zeile ein WAV-Pfad hinein, eine Zeile `TEXT "…"` heraus."""
import json, sys
import numpy as np
import mlx_whisper
MODELL = "mlx-community/whisper-large-v3-turbo"
mlx_whisper.transcribe(np.zeros(16000, np.float32), path_or_hf_repo=MODELL, language="de")
print("BEREIT", flush=True)
for z in sys.stdin:
    t = ""
    try:
        r = mlx_whisper.transcribe(z.strip(), path_or_hf_repo=MODELL, language="de", condition_on_previous_text=False)
        # Whisper erfindet in Stille gern Abspanntexte.
        t = " ".join(s["text"].strip() for s in r["segments"] if s["no_speech_prob"] < 0.6)
    except Exception as e:
        print("Ohr:", e, file=sys.stderr, flush=True)
    print("TEXT " + json.dumps(t), flush=True)
