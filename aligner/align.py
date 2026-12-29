"""CUDA CTC forced alignment using torchaudio MMS_FA (wav2vec2).

Offline CLI usage:
  Self-test:
    aligner\\.venv\\Scripts\\python.exe aligner\\align.py --self-test

  Align a clip + line-level LRC:
    aligner\\.venv\\Scripts\\python.exe aligner\\align.py align ^
      --audio clip1.wav --lrc clip1.lrc --out-lrc clip1.enhanced.lrc

  Evaluate against Audacity tab-separated word labels (start_sec<TAB>end_sec<TAB>word):
    aligner\\.venv\\Scripts\\python.exe aligner\\align.py eval ^
      --case clip1.wav:clip1.lrc:clip1_labels.txt ^
      --case clip2.wav:clip2.lrc:clip2_labels.txt ^
      --case clip3.wav:clip3.lrc:clip3_labels.txt
"""

from __future__ import annotations

import argparse
import dataclasses
import math
import re
import sys
import time
import unicodedata
from pathlib import Path
from typing import List, Optional, Sequence, Tuple

import num2words
import numpy as np
import soundfile as sf
import torch
import torchaudio

TARGET_SAMPLE_RATE = 16_000
SILENCE_RMS_THRESHOLD = 1e-4
DEFAULT_PAD_MS = 300
MAX_LINE_DURATION_MS = 6_000

_MMS_ALLOWED_CHARS = set("abcdefghijklmnopqrstuvwxyz'")
_ADLIB_PAREN_RE = re.compile(r"\([^)]*\)|\[[^\]]*\]")
_ORDINAL_RE = re.compile(r"^(\d+)(st|nd|rd|th)$", re.IGNORECASE)
_DECIMAL_RE = re.compile(r"^\d+\.\d+$")
_INT_RE = re.compile(r"^\d+$")
_TIMESTAMP_RE = re.compile(r"\[(\d+):(\d+)(?:\.(\d+))?\]")
_INLINE_TAG_RE = re.compile(r"<\d+:\d+(?:\.\d+)?>")
_DRIVE_PREFIX_RE = re.compile(r"^[A-Za-z]:[\\/]")


@dataclasses.dataclass
class AlignedWord:
    word: str
    start_ms: int
    end_ms: int
    confidence: float


@dataclasses.dataclass
class AlignResult:
    status: str  # "ok" | "skip_non_latin" | "skip_empty" | "silent" | "error"
    latency_ms: int
    words: List[AlignedWord]
    message: str = ""


@dataclasses.dataclass
class NormalizedLine:
    is_non_latin: bool
    display_words: List[str]
    word_tokens: List[List[str]]  # Parallel to display_words; each inner list has >= 1 MMS tokens
    flat_tokens: List[str]


def _is_non_latin_letter(ch: str) -> bool:
    if not ch.isalpha():
        return False
    # Allow Basic Latin, Latin-1 Supplement, Latin Extended-A/B/Additional.
    cp = ord(ch)
    if cp <= 0x024F or (0x1E00 <= cp <= 0x1EFF):
        return False
    name = unicodedata.name(ch, "")
    return "LATIN" not in name


def _has_non_latin_script(text: str) -> bool:
    return any(_is_non_latin_letter(ch) for ch in text)


def _fold_latin(text: str) -> str:
    # Normalize curly apostrophes to straight apostrophe, then strip diacritics.
    text = text.replace("\u2019", "'").replace("\u2018", "'").replace("`", "'")
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def _number_word_to_tokens(raw: str) -> List[str]:
    clean = raw.replace(",", "")
    if _ORDINAL_RE.match(clean):
        num = int(_ORDINAL_RE.match(clean).group(1))
        spoken = num2words.num2words(num, to="ordinal")
    elif _DECIMAL_RE.match(clean):
        spoken = num2words.num2words(float(clean))
    elif _INT_RE.match(clean):
        num = int(clean)
        spoken = num2words.num2words(num)
    else:
        return []
    parts = re.split(r"[\s\-]+", spoken.lower())
    return ["".join(ch for ch in p if ch in _MMS_ALLOWED_CHARS) for p in parts if p]


def _normalize_word_to_tokens(raw_word: str) -> List[str]:
    lowered = _fold_latin(raw_word).lower().strip()
    # Keep surrounding punctuation out while preserving internal apostrophes/hyphens/digits.
    trimmed = lowered.strip("\"'.,!?;:—–-()[]{}")
    if not trimmed:
        return []

    tokens: List[str] = []
    # Split on hyphens/slashes so e.g. "twenty-four" or "rock/roll" become separate tokens.
    for chunk in re.split(r"[-/]+", trimmed):
        if not chunk:
            continue
        if _ORDINAL_RE.match(chunk) or _DECIMAL_RE.match(chunk) or _INT_RE.match(chunk):
            tokens.extend(t for t in _number_word_to_tokens(chunk) if t)
            continue
        # Handle mixed alphanumeric segments like "mp3" or "2night".
        subparts = re.findall(r"\d+(?:st|nd|rd|th)?|[a-z']+", chunk)
        for sub in subparts:
            if _ORDINAL_RE.match(sub) or _INT_RE.match(sub):
                tokens.extend(t for t in _number_word_to_tokens(sub) if t)
            else:
                cleaned = "".join(ch for ch in sub if ch in _MMS_ALLOWED_CHARS).strip("'")
                if cleaned:
                    tokens.append(cleaned)
    return tokens


def normalize_line_for_alignment(line_text: str) -> NormalizedLine:
    """Normalize a lyric line for MMS_FA while preserving mapping back to display words."""
    without_adlibs = _ADLIB_PAREN_RE.sub(" ", line_text)
    if _has_non_latin_script(without_adlibs):
        return NormalizedLine(
            is_non_latin=True,
            display_words=[],
            word_tokens=[],
            flat_tokens=[],
        )

    display_words: List[str] = []
    word_tokens: List[List[str]] = []
    flat_tokens: List[str] = []

    for raw_word in without_adlibs.split():
        tokens = _normalize_word_to_tokens(raw_word)
        if not tokens:
            continue
        display_words.append(raw_word)
        word_tokens.append(tokens)
        flat_tokens.extend(tokens)

    return NormalizedLine(
        is_non_latin=False,
        display_words=display_words,
        word_tokens=word_tokens,
        flat_tokens=flat_tokens,
    )


def _sync_device(device: torch.device) -> None:
    if device.type == "cuda":
        torch.cuda.synchronize(device)


class ForcedAligner:
    """GPU-backed torchaudio MMS_FA CTC forced aligner."""

    def __init__(self, device: Optional[str] = None, warmup: bool = True) -> None:
        if device is None:
            device = "cuda" if torch.cuda.is_available() else "cpu"
        self.device = torch.device(device)
        self.bundle = torchaudio.pipelines.MMS_FA
        self.sample_rate = self.bundle.sample_rate
        self.model = self.bundle.get_model(with_star=False).to(self.device).eval()
        self.tokenizer = self.bundle.get_tokenizer()
        self.aligner = self.bundle.get_aligner()
        if warmup:
            self._warmup()

    def _warmup(self) -> None:
        dummy = torch.zeros(1, self.sample_rate, dtype=torch.float32, device=self.device)
        with torch.inference_mode():
            emission, _ = self.model(dummy)
            tokens = self.tokenizer(["a"])
            self.aligner(emission[0], tokens)
        _sync_device(self.device)

    def align_window(
        self,
        pcm_f32: np.ndarray,
        sample_rate: int,
        window_start_ms: int,
        line_text: str,
    ) -> AlignResult:
        if pcm_f32.ndim > 1:
            pcm_f32 = pcm_f32.mean(axis=1)
        pcm_f32 = np.asarray(pcm_f32, dtype=np.float32)

        if pcm_f32.size == 0:
            return AlignResult(status="silent", latency_ms=0, words=[], message="empty audio")

        norm = normalize_line_for_alignment(line_text)
        if norm.is_non_latin:
            return AlignResult(
                status="skip_non_latin",
                latency_ms=0,
                words=[],
                message="non-Latin script kept as estimated",
            )
        if not norm.flat_tokens:
            return AlignResult(
                status="skip_empty",
                latency_ms=0,
                words=[],
                message="no alignable tokens after normalization",
            )

        rms = float(np.sqrt(np.mean(np.square(pcm_f32))))
        if not math.isfinite(rms) or rms < SILENCE_RMS_THRESHOLD:
            return AlignResult(status="silent", latency_ms=0, words=[], message="silent window")

        _sync_device(self.device)
        t0 = time.perf_counter()

        try:
            waveform = torch.from_numpy(pcm_f32).unsqueeze(0).to(self.device)
            if sample_rate != self.sample_rate:
                waveform = torchaudio.functional.resample(
                    waveform, orig_freq=sample_rate, new_freq=self.sample_rate
                )

            with torch.inference_mode():
                emission, _ = self.model(waveform)
                # emission shape: (1, num_frames, num_labels)
                tokens = self.tokenizer(norm.flat_tokens)
                token_spans = self.aligner(emission[0], tokens)

            _sync_device(self.device)
            latency_ms = int(round((time.perf_counter() - t0) * 1000.0))

            num_frames = int(emission.size(1))
            audio_duration_ms = (float(waveform.size(1)) / float(self.sample_rate)) * 1000.0
            if num_frames <= 0 or len(token_spans) != len(norm.flat_tokens):
                return AlignResult(
                    status="error",
                    latency_ms=latency_ms,
                    words=[],
                    message="unexpected alignment span length",
                )

            ms_per_frame = audio_duration_ms / float(num_frames)
            aligned_words: List[AlignedWord] = []
            cursor = 0
            for display_word, sub_tokens in zip(norm.display_words, norm.word_tokens):
                n_sub = len(sub_tokens)
                word_spans = token_spans[cursor : cursor + n_sub]
                cursor += n_sub

                flat_spans = [sp for group in word_spans for sp in group]
                if not flat_spans:
                    continue

                start_frame = flat_spans[0].start
                end_frame = flat_spans[-1].end
                start_ms = int(round(window_start_ms + start_frame * ms_per_frame))
                end_ms = int(round(window_start_ms + max(end_frame, start_frame + 1) * ms_per_frame))

                # MMS_FA TokenSpan.score is the geometric mean / frame probability in [0, 1].
                scores = [float(sp.score) for sp in flat_spans]
                confidence = float(sum(scores) / len(scores))
                confidence = max(0.0, min(1.0, confidence))

                aligned_words.append(
                    AlignedWord(
                        word=display_word,
                        start_ms=start_ms,
                        end_ms=end_ms,
                        confidence=round(confidence, 4),
                    )
                )

            return AlignResult(status="ok", latency_ms=latency_ms, words=aligned_words)
        except Exception as exc:
            _sync_device(self.device)
            latency_ms = int(round((time.perf_counter() - t0) * 1000.0))
            return AlignResult(status="error", latency_ms=latency_ms, words=[], message=str(exc))


# ---------------------------------------------------------------------------
# Offline LRC / Audacity label helpers & accuracy gate evaluation
# ---------------------------------------------------------------------------


def _parse_ts_ms(mins: str, secs: str, frac: Optional[str]) -> int:
    m = int(mins)
    s = int(secs)
    if not frac:
        ms = 0
    elif len(frac) == 1:
        ms = int(frac) * 100
    elif len(frac) == 2:
        ms = int(frac) * 10
    else:
        ms = int(frac[:3])
    return m * 60_000 + s * 1_000 + ms


def format_lrc_ts(ms: int, angle: bool = False) -> str:
    ms = max(0, int(round(ms)))
    total_cs = ms // 10
    cs = total_cs % 100
    total_s = total_cs // 100
    s = total_s % 60
    m = total_s // 60
    inner = f"{m:02d}:{s:02d}.{cs:02d}"
    return f"<{inner}>" if angle else f"[{inner}]"


def parse_lrc_lines(lrc_path: Path) -> List[Tuple[int, int, str]]:
    """Return list of (start_ms, end_ms, plain_text) for non-empty lyric lines."""
    raw_entries: List[Tuple[int, str]] = []
    for raw_line in lrc_path.read_text(encoding="utf-8-sig").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        matches = list(_TIMESTAMP_RE.finditer(line))
        if not matches:
            continue
        # Only take leading timestamps.
        if matches[0].start() != 0:
            continue
        lead_end = 0
        timestamps: List[int] = []
        for match in matches:
            if match.start() != lead_end:
                break
            timestamps.append(_parse_ts_ms(match.group(1), match.group(2), match.group(3)))
            lead_end = match.end()
        body = _INLINE_TAG_RE.sub("", line[lead_end:]).strip()
        for ts in timestamps:
            raw_entries.append((ts, body))

    raw_entries.sort(key=lambda e: e[0])
    result: List[Tuple[int, int, str]] = []
    for i, (start_ms, body) in enumerate(raw_entries):
        if not body:
            continue
        next_start = raw_entries[i + 1][0] if i + 1 < len(raw_entries) else start_ms + MAX_LINE_DURATION_MS
        end_ms = max(start_ms + 200, min(next_start, start_ms + MAX_LINE_DURATION_MS))
        result.append((start_ms, end_ms, body))
    return result


def parse_audacity_labels(label_path: Path) -> List[Tuple[int, int, str]]:
    """Parse Audacity tab-separated label file: start_sec<TAB>end_sec<TAB>text."""
    labels: List[Tuple[int, int, str]] = []
    for raw in label_path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        try:
            start_ms = int(round(float(parts[0]) * 1000.0))
            end_ms = int(round(float(parts[1]) * 1000.0))
        except ValueError:
            continue
        text = parts[2].strip()
        if text:
            labels.append((start_ms, end_ms, text))
    return labels


def _canon_match_word(word: str) -> str:
    tokens = _normalize_word_to_tokens(word)
    return "".join(tokens)


def _split_case_spec(spec: str) -> Tuple[Path, Path, Path]:
    """Split '<audio>:<lrc>:<labels>' safely even with Windows drive letters."""
    if "|" in spec:
        parts = spec.split("|")
    else:
        parts = []
        cur = []
        i = 0
        while i < len(spec):
            ch = spec[i]
            if ch == ":":
                # Keep Windows drive letter colon (e.g., E:\path)
                if len(cur) == 1 and cur[0].isalpha() and i + 1 < len(spec) and spec[i + 1] in ("\\", "/"):
                    cur.append(ch)
                elif i >= 1 and spec[i - 1 : i + 2] and _DRIVE_PREFIX_RE.match("".join(cur) + spec[i : i + 2]):
                    cur.append(ch)
                else:
                    parts.append("".join(cur))
                    cur = []
            else:
                cur.append(ch)
            i += 1
        parts.append("".join(cur))
    if len(parts) != 3:
        raise ValueError(
            f"Invalid --case '{spec}'. Expected <audio>:<lrc>:<labels.txt> (or use '|' as separator)."
        )
    return Path(parts[0].strip()), Path(parts[1].strip()), Path(parts[2].strip())


def _load_audio_mono(audio_path: Path) -> Tuple[np.ndarray, int]:
    data, sr = sf.read(str(audio_path), dtype="float32", always_2d=True)
    mono = data.mean(axis=1)
    return mono, int(sr)


def _slice_audio_window(
    audio: np.ndarray,
    sr: int,
    start_ms: int,
    end_ms: int,
    pad_ms: int,
) -> Tuple[np.ndarray, int]:
    win_start_ms = max(0, start_ms - pad_ms)
    total_ms = int(round((audio.shape[0] / float(sr)) * 1000.0))
    win_end_ms = min(total_ms, end_ms + pad_ms)
    s_idx = int(round((win_start_ms / 1000.0) * sr))
    e_idx = int(round((win_end_ms / 1000.0) * sr))
    return audio[s_idx:e_idx], win_start_ms


def _run_align_cli(audio_path: Path, lrc_path: Path, pad_ms: int, out_lrc: Optional[Path]) -> int:
    audio, sr = _load_audio_mono(audio_path)
    lines = parse_lrc_lines(lrc_path)
    print(f"Loaded {audio_path} ({sr} Hz, {len(audio)/sr:.2f}s), {len(lines)} lyric lines")

    aligner = ForcedAligner()
    print(f"Aligner ready on device={aligner.device}")

    enhanced_lines: List[str] = []
    latencies: List[int] = []

    for idx, (start_ms, end_ms, text) in enumerate(lines, start=1):
        window, win_start_ms = _slice_audio_window(audio, sr, start_ms, end_ms, pad_ms)
        res = aligner.align_window(window, sr, win_start_ms, text)
        latencies.append(res.latency_ms)
        print(f"\n[{idx:02d}] {format_lrc_ts(start_ms)} {text}")
        print(f"     status={res.status} latency_ms={res.latency_ms} {res.message}")
        if res.status == "ok" and res.words:
            for w in res.words:
                print(
                    f"     {format_lrc_ts(w.start_ms, angle=True)} {w.word:<16} "
                    f"end={w.end_ms}ms conf={w.confidence:.3f}"
                )
            parts = [f"{format_lrc_ts(w.start_ms, angle=True)} {w.word}" for w in res.words]
            last_end = res.words[-1].end_ms
            enhanced_lines.append(
                f"{format_lrc_ts(res.words[0].start_ms)} {' '.join(parts)} {format_lrc_ts(last_end, angle=True)}"
            )
        else:
            enhanced_lines.append(f"{format_lrc_ts(start_ms)} {text}")

    if latencies:
        avg_lat = sum(latencies) / len(latencies)
        print(f"\nMean latency per line: {avg_lat:.1f} ms | Max: {max(latencies)} ms")

    if out_lrc is not None:
        out_lrc.write_text("\n".join(enhanced_lines) + "\n", encoding="utf-8")
        print(f"Wrote enhanced LRC to {out_lrc}")

    return 0


def _match_line_words_to_labels(
    predicted: Sequence[AlignedWord],
    labels: Sequence[Tuple[int, int, str]],
    line_start_ms: int,
    line_end_ms: int,
    tolerance_ms: int = 500,
) -> List[Tuple[AlignedWord, int, int]]:
    """Match predicted words in a line to Audacity ground-truth labels in chronological order.

    Returns list of (predicted_word, gt_start_ms, abs_onset_error_ms).
    """
    line_labels = [
        lbl for lbl in labels if (lbl[0] >= line_start_ms - tolerance_ms and lbl[0] <= line_end_ms + tolerance_ms)
    ]
    matched: List[Tuple[AlignedWord, int, int]] = []
    label_cursor = 0

    for pw in predicted:
        p_key = _canon_match_word(pw.word)
        if not p_key:
            continue
        found_idx: Optional[int] = None
        for j in range(label_cursor, min(len(line_labels), label_cursor + 5)):
            l_key = _canon_match_word(line_labels[j][2])
            if l_key == p_key:
                found_idx = j
                break
        if found_idx is not None:
            gt_start = line_labels[found_idx][0]
            err = abs(pw.start_ms - gt_start)
            matched.append((pw, gt_start, err))
            label_cursor = found_idx + 1

    return matched


def _run_eval_cli(case_specs: Sequence[str], pad_ms: int) -> int:
    aligner = ForcedAligner()
    print(f"Aligner ready on device={aligner.device}")

    all_matches: List[Tuple[AlignedWord, int, int]] = []
    all_latencies: List[int] = []
    total_lines = 0

    for spec in case_specs:
        audio_path, lrc_path, label_path = _split_case_spec(spec)
        audio, sr = _load_audio_mono(audio_path)
        lines = parse_lrc_lines(lrc_path)
        labels = parse_audacity_labels(label_path)
        print(f"\nCase: {audio_path.name} ({len(lines)} lines, {len(labels)} labels)")

        case_matches = 0
        for start_ms, end_ms, text in lines:
            window, win_start_ms = _slice_audio_window(audio, sr, start_ms, end_ms, pad_ms)
            res = aligner.align_window(window, sr, win_start_ms, text)
            if res.status == "ok":
                total_lines += 1
                all_latencies.append(res.latency_ms)
                m = _match_line_words_to_labels(res.words, labels, start_ms, end_ms)
                all_matches.extend(m)
                case_matches += len(m)
            else:
                print(f"  [skip] {format_lrc_ts(start_ms)} {text} ({res.status}: {res.message})")
        print(f"  matched {case_matches} words")

    if not all_matches:
        print("\nERROR: No predicted words matched ground-truth labels.")
        return 1

    errors = sorted(err for _, _, err in all_matches)
    n_words = len(errors)
    median_err = float(np.median(errors))
    within_250 = 100.0 * sum(1 for e in errors if e <= 250) / n_words
    mean_lat = float(np.mean(all_latencies)) if all_latencies else 0.0
    p95_lat = float(np.percentile(all_latencies, 95)) if all_latencies else 0.0

    print("\n================ Phase 1 Accuracy Gate Summary ================")
    print(f"Lines aligned:         {total_lines}")
    print(f"Words evaluated:       {n_words}")
    print(f"Median onset error:    {median_err:.1f} ms  (gate: <= 100 ms)")
    print(f"Words within 250 ms:   {within_250:.1f}%    (gate: >= 90.0%)")
    print(f"Mean latency / line:   {mean_lat:.1f} ms   (gate: < 100 ms)")
    print(f"p95 latency / line:    {p95_lat:.1f} ms")

    print("\nConfidence threshold sweep (for choosing rejection threshold):")
    print(f"{'Thresh':>7} | {'Kept':>7} | {'MedianErr':>10} | {'<=250ms':>8}")
    print("-" * 42)
    for thresh in (0.0, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7):
        subset = [err for pw, _, err in all_matches if pw.confidence >= thresh]
        if not subset:
            print(f"{thresh:7.2f} | {'0.0%':>7} | {'n/a':>10} | {'n/a':>8}")
            continue
        kept_pct = 100.0 * len(subset) / n_words
        med = float(np.median(subset))
        w250 = 100.0 * sum(1 for e in subset if e <= 250) / len(subset)
        print(f"{thresh:7.2f} | {kept_pct:6.1f}% | {med:7.1f} ms | {w250:7.1f}%")

    passed = median_err <= 100.0 and within_250 >= 90.0 and mean_lat < 100.0
    verdict = "PASS" if passed else "FAIL"
    print(f"\nSPEC §6 Phase 1 Gate Verdict: {verdict}")
    if not passed:
        print("Note: If accuracy fails on full mix, test vocal separation (e.g. Demucs) before Step 2.")
    return 0 if passed else 2


def _run_self_test() -> int:
    print("=== Text Normalization Self-Test ===")
    n1 = normalize_line_for_alignment("I got 24 hours, don't wait! (yeah, yeah) [echo]")
    assert not n1.is_non_latin
    assert n1.display_words == ["I", "got", "24", "hours,", "don't", "wait!"], n1.display_words
    assert n1.word_tokens[2] == ["twenty", "four"], n1.word_tokens[2]
    assert n1.word_tokens[4] == ["don't"], n1.word_tokens[4]
    print("  PASS: English + numbers + punctuation + ad-lib stripping:", n1.flat_tokens)

    n2 = normalize_line_for_alignment("3rd time at 100")
    assert n2.word_tokens[0] == ["third"], n2.word_tokens[0]
    assert "hundred" in n2.flat_tokens, n2.flat_tokens
    print("  PASS: Ordinals and integers:", n2.flat_tokens)

    n3 = normalize_line_for_alignment("東京の夜が明ける")
    assert n3.is_non_latin
    print("  PASS: Non-Latin script detected -> skipped (kept as estimated)")

    n4 = normalize_line_for_alignment("Café déjà vu")
    assert not n4.is_non_latin and n4.flat_tokens == ["cafe", "deja", "vu"], n4.flat_tokens
    print("  PASS: Latin diacritics folded:", n4.flat_tokens)

    n5 = normalize_line_for_alignment("Check-in 2night (woo)")
    assert n5.flat_tokens == ["check", "in", "two", "night"], n5.flat_tokens
    print("  PASS: Hyphen & mixed alphanumeric:", n5.flat_tokens)

    print("\n=== CUDA MMS_FA Forced-Alignment Smoke Test ===")
    print(f"  torch={torch.__version__} torchaudio={torchaudio.__version__} cuda={torch.cuda.is_available()}")
    if torch.cuda.is_available():
        print(f"  device={torch.cuda.get_device_name(0)}")

    t_load = time.perf_counter()
    aligner = ForcedAligner()
    load_s = time.perf_counter() - t_load
    print(f"  Model loaded & warmed up on {aligner.device} in {load_s:.2f}s")

    # 2 seconds of low-amplitude synthetic harmonic signal (enough to exercise full CTC path).
    t = np.linspace(0.0, 2.0, TARGET_SAMPLE_RATE * 2, endpoint=False, dtype=np.float32)
    synth = 0.1 * np.sin(2.0 * math.pi * 220.0 * t) + 0.05 * np.sin(2.0 * math.pi * 440.0 * t)
    res = aligner.align_window(synth.astype(np.float32), TARGET_SAMPLE_RATE, 1000, "Lanterns hum along 2nite")
    print(f"  status={res.status} latency_ms={res.latency_ms} words={len(res.words)}")
    for w in res.words:
        print(f"    {w.word:<10} start={w.start_ms}ms end={w.end_ms}ms conf={w.confidence:.3f}")
    assert res.status == "ok" and len(res.words) == 4, res

    silent_res = aligner.align_window(np.zeros(1600, dtype=np.float32), TARGET_SAMPLE_RATE, 0, "hello")
    assert silent_res.status == "silent"
    print("  PASS: Silent window handled cleanly")

    nl_res = aligner.align_window(synth.astype(np.float32), TARGET_SAMPLE_RATE, 0, "東京の夜")
    assert nl_res.status == "skip_non_latin"
    print("  PASS: Non-Latin window skipped cleanly")

    print("\nALL SELF-TESTS PASSED.")
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="CUDA MMS_FA forced alignment & offline evaluator")
    parser.add_argument("--self-test", action="store_true", help="Run normalization & CUDA smoke test")

    subparsers = parser.add_subparsers(dest="command")

    p_align = subparsers.add_parser("align", help="Align a single audio clip with an .lrc file")
    p_align.add_argument("--audio", required=True, type=Path, help="Input audio file (wav/flac/ogg)")
    p_align.add_argument("--lrc", required=True, type=Path, help="Input line-level .lrc file")
    p_align.add_argument("--pad-ms", type=int, default=DEFAULT_PAD_MS, help="Window padding in ms")
    p_align.add_argument("--out-lrc", type=Path, default=None, help="Optional output enhanced .lrc path")

    p_eval = subparsers.add_parser("eval", help="Evaluate against Audacity word-onset label files")
    p_eval.add_argument(
        "--case",
        action="append",
        required=True,
        help="Clip triple: <audio>:<lrc>:<labels.txt> (or use '|' separator)",
    )
    p_eval.add_argument("--pad-ms", type=int, default=DEFAULT_PAD_MS, help="Window padding in ms")

    args = parser.parse_args(argv)
    if args.self_test:
        return _run_self_test()
    if args.command == "align":
        return _run_align_cli(args.audio, args.lrc, args.pad_ms, args.out_lrc)
    if args.command == "eval":
        return _run_eval_cli(args.case, args.pad_ms)

    parser.print_help()
    return 1


if __name__ == "__main__":
    sys.exit(main())
