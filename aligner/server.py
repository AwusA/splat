"""Stdin/stdout JSON-lines sidecar server keeping MMS_FA warm on CUDA.

Protocol matches SPEC.md §3.4:
  Ready event (stdout on startup):
    {"type": "ready", "device": "cuda", "sample_rate": 16000}

  Request (stdin):
    {
      "id": 42,
      "type": "align_window",
      "sample_rate": 16000,
      "window_start_ms": 14800,
      "pcm_f32_b64": "<base64 float32 mono PCM>",
      "line_text": "Fingers in the blackbird pie"
    }

  Response (stdout):
    {
      "id": 42,
      "status": "ok",
      "latency_ms": 28,
      "words": [
        {"word": "Fingers", "start_ms": 15120, "end_ms": 15580, "confidence": 0.94}
      ]
    }
"""

from __future__ import annotations

import base64
import json
import sys
import traceback
from pathlib import Path
from typing import Any, Dict

import numpy as np

# Ensure sibling align.py is importable regardless of cwd.
_THIS_DIR = str(Path(__file__).resolve().parent)
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from align import ForcedAligner  # noqa: E402


def _emit(payload: Dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(payload, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def _log(msg: str) -> None:
    sys.stderr.write(f"[aligner] {msg}\n")
    sys.stderr.flush()


def _handle_request(aligner: ForcedAligner, req: Dict[str, Any]) -> tuple[Dict[str, Any], bool]:
    req_id = req.get("id", 0)
    req_type = req.get("type", "")

    if req_type == "ping":
        return {"id": req_id, "status": "ok", "type": "pong"}, False

    if req_type == "shutdown":
        return {"id": req_id, "status": "ok"}, True

    if req_type != "align_window":
        return (
            {
                "id": req_id,
                "status": "error",
                "latency_ms": 0,
                "words": [],
                "message": f"unknown request type: {req_type}",
            },
            False,
        )

    b64 = req.get("pcm_f32_b64", "")
    sample_rate = int(req.get("sample_rate", aligner.sample_rate))
    window_start_ms = int(req.get("window_start_ms", 0))
    line_text = str(req.get("line_text", ""))

    if not b64:
        return (
            {
                "id": req_id,
                "status": "silent",
                "latency_ms": 0,
                "words": [],
                "message": "empty pcm_f32_b64",
            },
            False,
        )

    raw_bytes = base64.b64decode(b64)
    if len(raw_bytes) % 4 != 0:
        return (
            {
                "id": req_id,
                "status": "error",
                "latency_ms": 0,
                "words": [],
                "message": "pcm_f32_b64 byte length must be a multiple of 4",
            },
            False,
        )

    pcm = np.frombuffer(raw_bytes, dtype="<f4").copy()
    res = aligner.align_window(pcm, sample_rate, window_start_ms, line_text)
    payload: Dict[str, Any] = {
        "id": req_id,
        "status": res.status,
        "latency_ms": res.latency_ms,
        "words": [
            {
                "word": w.word,
                "start_ms": w.start_ms,
                "end_ms": w.end_ms,
                "confidence": w.confidence,
            }
            for w in res.words
        ],
    }
    if res.message:
        payload["message"] = res.message
    return payload, False


def main() -> int:
    _log("loading MMS_FA model...")
    try:
        aligner = ForcedAligner(warmup=True)
    except Exception as exc:
        _log(f"failed to initialize ForcedAligner: {exc}")
        traceback.print_exc(file=sys.stderr)
        _emit({"type": "error", "message": str(exc)})
        return 1

    _log(f"ready on device={aligner.device}, sample_rate={aligner.sample_rate}")
    _emit(
        {
            "type": "ready",
            "device": str(aligner.device),
            "sample_rate": int(aligner.sample_rate),
        }
    )

    for line in sys.stdin:
        line = line.lstrip("\ufeff").strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError as exc:
            _emit(
                {
                    "id": 0,
                    "status": "error",
                    "latency_ms": 0,
                    "words": [],
                    "message": f"invalid JSON: {exc}",
                }
            )
            continue

        try:
            resp, should_exit = _handle_request(aligner, req)
        except Exception as exc:
            _log(f"request error: {exc}")
            traceback.print_exc(file=sys.stderr)
            resp = {
                "id": req.get("id", 0),
                "status": "error",
                "latency_ms": 0,
                "words": [],
                "message": str(exc),
            }
            should_exit = False

        _emit(resp)
        if should_exit:
            break

    _log("shutting down cleanly")
    return 0


if __name__ == "__main__":
    sys.exit(main())
