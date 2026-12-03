"""Persistent local ASR worker using ShangHao's official-model adapters.

Electron supplies mono PCM16/16 kHz WAV chunks. Each adapter loads only local
weights and emits native timestamps when the official runtime provides them.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import traceback
import wave
from array import array
from pathlib import Path
from typing import Any

try:
    import numpy as np
except ModuleNotFoundError:
    np = None

try:
    import torch
except ModuleNotFoundError:
    torch = None


sys.stdout.reconfigure(encoding="utf-8", errors="strict", line_buffering=True)
sys.stderr.reconfigure(encoding="utf-8", errors="backslashreplace", line_buffering=True)


def emit(payload: dict[str, Any]) -> None:
    print(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), flush=True)


def worker_peak_ram_mb() -> float | None:
    """Windows process peak working set; excludes a provider's separate native subprocesses."""
    if sys.platform != "win32":
        return None
    import ctypes
    from ctypes import wintypes

    class Counters(ctypes.Structure):
        _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD)] + [
            (name, ctypes.c_size_t) for name in (
                "PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage",
                "QuotaPagedPoolUsage", "QuotaPeakNonPagedPoolUsage", "QuotaNonPagedPoolUsage",
                "PagefileUsage", "PeakPagefileUsage",
            )
        ]

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    psapi = ctypes.WinDLL("psapi", use_last_error=True)
    psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD]
    counters = Counters()
    counters.cb = ctypes.sizeof(counters)
    if not psapi.GetProcessMemoryInfo(kernel.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
        return None
    return counters.PeakWorkingSetSize / (1024 * 1024)


def read_pcm16_mono(path: str) -> tuple[np.ndarray, int]:
    if np is None:
        raise RuntimeError("numpy_runtime_missing")
    with wave.open(path, "rb") as source:
        channels = source.getnchannels()
        sample_width = source.getsampwidth()
        sample_rate = source.getframerate()
        frames = source.readframes(source.getnframes())
    if channels != 1 or sample_width != 2 or sample_rate != 16_000:
        raise RuntimeError(
            f"unsupported_asr_wav: channels={channels}, width={sample_width}, rate={sample_rate}"
        )
    audio = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    return audio, sample_rate


def configure_threads(resource_mode: str) -> None:
    if torch is not None:
        torch.set_num_threads(2 if resource_mode == "low" else 4)


def require_cuda(provider: str, *, bf16: bool = False) -> None:
    if torch is None or not torch.cuda.is_available():
        raise RuntimeError(f"{provider}_cuda_required")
    if bf16 and not torch.cuda.is_bf16_supported():
        raise RuntimeError(f"{provider}_cuda_bf16_required")


def enable_legacy_distutils() -> None:
    """Activate setuptools' distutils shim for FunASR on Python 3.12+."""
    try:
        import setuptools  # noqa: F401
    except ModuleNotFoundError:
        return


class QwenAsr:
    def __init__(self, model_path: str, aligner_model_path: str, staged_on_oom: bool) -> None:
        from qwen_asr import Qwen3ASRModel, Qwen3ForcedAligner

        if not aligner_model_path:
            raise RuntimeError("qwen_forced_aligner_missing")
        require_cuda("qwen3_asr", bf16=True)
        self.model_path = model_path
        self.aligner_model_path = aligner_model_path
        self.asr_class = Qwen3ASRModel
        self.aligner_class = Qwen3ForcedAligner
        self.staged = False
        try:
            self.model = self._load_combined()
        except (RuntimeError, torch.OutOfMemoryError) as exc:
            if not staged_on_oom or "out of memory" not in str(exc).lower():
                raise
            self._release_cuda()
            self.staged = True
            self.model = self._load_asr()

    @staticmethod
    def _release_cuda() -> None:
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

    def _load_asr(self) -> Any:
        return self.asr_class.from_pretrained(
            self.model_path,
            dtype=torch.bfloat16,
            device_map="cuda:0",
            max_inference_batch_size=1,
            max_new_tokens=512,
        )

    def _load_combined(self) -> Any:
        return self.asr_class.from_pretrained(
            self.model_path,
            dtype=torch.bfloat16,
            device_map="cuda:0",
            max_inference_batch_size=1,
            max_new_tokens=512,
            forced_aligner=self.aligner_model_path,
            forced_aligner_kwargs={"dtype": torch.bfloat16, "device_map": "cuda:0"},
        )

    def _align_staged(self, wav_path: str, text: str) -> list[Any]:
        del self.model
        self._release_cuda()
        aligner = None
        try:
            aligner = self.aligner_class.from_pretrained(
                self.aligner_model_path,
                dtype=torch.bfloat16,
                device_map="cuda:0",
            )
            aligned = aligner.align(audio=wav_path, text=text, language="Chinese")
            return aligned[0] if isinstance(aligned, list) and aligned else []
        finally:
            if aligner is not None:
                del aligner
            self._release_cuda()
            self.model = self._load_asr()

    @staticmethod
    def _segments(result: Any) -> list[dict[str, Any]]:
        output: list[dict[str, Any]] = []
        items = result if isinstance(result, list) else getattr(result, "time_stamps", None) or []
        for item in items:
            text = str(getattr(item, "text", "") or "").strip()
            start = getattr(item, "start_time", None)
            end = getattr(item, "end_time", None)
            if isinstance(item, dict):
                text = str(item.get("text", text)).strip()
                start = item.get("start_time", item.get("start", start))
                end = item.get("end_time", item.get("end", end))
            if not text:
                continue
            if start is None or end is None:
                return []
            try:
                start_ms = round(float(start) * 1000)
                end_ms = round(float(end) * 1000)
            except (TypeError, ValueError, OverflowError):
                return []
            # Do not invent a minimum duration. Invalid alignment falls back to the
            # complete ASR text and its real processing window in the caller.
            if start_ms < 0 or end_ms <= start_ms:
                return []
            output.append(
                {
                    "startMs": start_ms,
                    "endMs": end_ms,
                    "text": text,
                }
            )
        return output

    def transcribe(
        self, wav_path: str, resource_mode: str, context: str = "", text_only: bool = False
    ) -> dict[str, Any]:
        configure_threads(resource_mode)
        alignment_ms = 0.0
        aligner = getattr(self.model, "forced_aligner", None)
        original_align = getattr(aligner, "align", None)

        def timed_align(*args: Any, **kwargs: Any) -> Any:
            nonlocal alignment_ms
            started = time.perf_counter()
            try:
                return original_align(*args, **kwargs)
            finally:
                alignment_ms += (time.perf_counter() - started) * 1000

        started = time.perf_counter()
        align_inline = not text_only and not self.staged
        if align_inline and callable(original_align):
            aligner.align = timed_align
        try:
            results = self.model.transcribe(
                audio=wav_path,
                context=context,
                language="Chinese",
                return_time_stamps=align_inline,
            )
        finally:
            if align_inline and callable(original_align):
                aligner.align = original_align
        inference_ms = max(0.0, (time.perf_counter() - started) * 1000 - alignment_ms)
        result = results[0] if isinstance(results, list) and results else results
        text = str(getattr(result, "text", "") or "").strip()
        if self.staged and not text_only:
            alignment_started = time.perf_counter()
            aligned_items = self._align_staged(wav_path, text) if text else []
            alignment_ms = (time.perf_counter() - alignment_started) * 1000
            result = aligned_items
        postprocess_started = time.perf_counter()
        segments = [] if text_only else self._segments(result)
        return {
            "text": text,
            "segments": segments,
            "contextApplied": bool(context),
            "metrics": {
                "inferenceTimeMs": inference_ms,
                "alignmentTimeMs": alignment_ms,
                "postprocessTimeMs": (time.perf_counter() - postprocess_started) * 1000,
                "alignmentIncludesModelSwap": self.staged and not text_only,
            },
        }


class FunAsrNano:
    def __init__(self, model_path: str) -> None:
        import_started = time.perf_counter()
        enable_legacy_distutils()
        from funasr import AutoModel

        import_ms = (time.perf_counter() - import_started) * 1000
        initialization_started = time.perf_counter()
        require_cuda("fun_asr_nano_2512", bf16=True)
        self.model = AutoModel(
            model=str(Path(model_path)),
            trust_remote_code=True,
            device="cuda:0",
            ncpu=2,
            disable_update=True,
            disable_pbar=True,
        )
        self.load_metrics = {
            "providerImportTimeMs": import_ms,
            "modelInitializationTimeMs": (time.perf_counter() - initialization_started) * 1000,
        }

    def transcribe(self, wav_path: str, resource_mode: str) -> dict[str, Any]:
        configure_threads(resource_mode)
        generated = self.model.generate(
            input=wav_path,
            batch_size=1,
            language="中文",
            use_itn=True,
            bf16=True,
            disable_pbar=True,
        )
        result = generated[0] if isinstance(generated, list) and generated else generated
        if isinstance(result, dict):
            return {"text": str(result.get("text", result.get("raw_text", ""))).strip()}
        return {"text": str(result or "").strip()}


class GlmAsr:
    def __init__(self, model_path: str) -> None:
        from transformers import AutoModel, AutoProcessor

        require_cuda("glm_asr_nano_2512", bf16=True)
        self.device = torch.device("cuda:0")
        self.dtype = torch.bfloat16
        self.processor = AutoProcessor.from_pretrained(model_path, local_files_only=True)
        self.model = AutoModel.from_pretrained(
            model_path,
            local_files_only=True,
            dtype=self.dtype,
            device_map=str(self.device),
        )
        self.model.eval()

    def transcribe(self, wav_path: str, resource_mode: str) -> dict[str, Any]:
        configure_threads(resource_mode)
        messages = [
            {
                "role": "user",
                "content": [
                    {"type": "audio", "url": wav_path},
                    {"type": "text", "text": "请将这段音频准确转写为简体中文。"},
                ],
            }
        ]
        inputs = self.processor.apply_chat_template(
            messages,
            tokenize=True,
            add_generation_prompt=True,
            return_dict=True,
            return_tensors="pt",
        )
        inputs = inputs.to(self.device, dtype=self.dtype)
        with torch.inference_mode():
            outputs = self.model.generate(
                **inputs,
                max_new_tokens=512,
                do_sample=False,
                num_beams=1,
            )
        generated = outputs[:, inputs.input_ids.shape[1] :]
        text = self.processor.batch_decode(generated, skip_special_tokens=True)[0].strip()
        return {"text": text}


class FireRedAsr:
    def __init__(self, model_path: str) -> None:
        from fireredasr2s.fireredasr2 import FireRedAsr2, FireRedAsr2Config

        require_cuda("fireredasr2_aed")
        config = FireRedAsr2Config(
            use_gpu=True,
            use_half=True,
            beam_size=3,
            nbest=1,
            decode_max_len=0,
            softmax_smoothing=1.25,
            aed_length_penalty=0.6,
            eos_penalty=1.0,
            return_timestamp=True,
        )
        self.model = FireRedAsr2.from_pretrained("aed", model_path, config)

    @staticmethod
    def _segments(result: dict[str, Any]) -> list[dict[str, Any]]:
        output: list[dict[str, Any]] = []
        for item in result.get("timestamp", []) or []:
            if not isinstance(item, (list, tuple)) or len(item) < 3:
                continue
            text = str(item[0]).strip()
            if not text:
                continue
            output.append(
                {
                    "startMs": max(0, round(float(item[1]) * 1000)),
                    "endMs": max(round(float(item[1]) * 1000) + 100, round(float(item[2]) * 1000)),
                    "text": text,
                }
            )
        return output

    def transcribe(self, wav_path: str, resource_mode: str) -> dict[str, Any]:
        configure_threads(resource_mode)
        results = self.model.transcribe(["shanghao"], [wav_path])
        result = results[0] if isinstance(results, list) and results else {}
        if not isinstance(result, dict):
            return {"text": str(result or "").strip()}
        return {
            "text": str(result.get("text", "")).strip(),
            "segments": self._segments(result),
        }


class ParaformerAsr:
    def __init__(self, model_path: str, vad_model_path: str, punc_model_path: str) -> None:
        enable_legacy_distutils()
        from funasr import AutoModel

        if not vad_model_path or not punc_model_path:
            raise RuntimeError("paraformer_bundle_incomplete")
        self.model = AutoModel(
            model=str(Path(model_path)),
            vad_model=str(Path(vad_model_path)),
            vad_kwargs={"max_single_segment_time": 30_000},
            punc_model=str(Path(punc_model_path)),
            device="cuda:0" if torch.cuda.is_available() else "cpu",
            ncpu=2,
            disable_update=True,
            disable_pbar=True,
        )

    @staticmethod
    def _segments(result: dict[str, Any]) -> list[dict[str, Any]]:
        output: list[dict[str, Any]] = []
        sentence_info = result.get("sentence_info")
        if not isinstance(sentence_info, list):
            return output
        for sentence in sentence_info:
            if not isinstance(sentence, dict):
                continue
            text = str(sentence.get("text", "")).strip()
            if not text:
                continue
            start = sentence.get("start", sentence.get("start_ms", 0))
            end = sentence.get("end", sentence.get("end_ms", start))
            try:
                start_ms = max(0, int(float(start)))
                end_ms = max(start_ms + 100, int(float(end)))
            except (TypeError, ValueError):
                continue
            output.append({"startMs": start_ms, "endMs": end_ms, "text": text})
        return output

    def transcribe(self, wav_path: str, resource_mode: str) -> dict[str, Any]:
        configure_threads(resource_mode)
        generated = self.model.generate(
            input=wav_path,
            batch_size_s=30,
            sentence_timestamp=True,
            return_raw_text=True,
            disable_pbar=True,
        )
        result = generated[0] if isinstance(generated, list) and generated else {}
        if not isinstance(result, dict):
            return {"text": str(result).strip()}
        return {
            "text": str(result.get("text", "")).strip(),
            "segments": self._segments(result),
        }


class MossTranscribeDiarizeQ8:
    """Pinned transcribe.cpp Q8 runtime with native timestamps and diarization."""

    def __init__(self, model_path: str) -> None:
        resolved = Path(model_path)
        if not resolved.is_file() or resolved.suffix.lower() != ".gguf":
            raise RuntimeError("moss_transcribe_diarize_q8_model_missing")
        if "q8_0" not in resolved.name.lower():
            raise RuntimeError("moss_transcribe_diarize_q8_quantization_required")
        os.environ.setdefault("TRANSCRIBE_NATIVE_PROVIDER", "cu12")
        import transcribe_cpp

        self.transcribe_cpp = transcribe_cpp
        self.model = None
        self.session = None
        self.backend_fallback = False
        try:
            self.model = transcribe_cpp.Model(str(resolved), backend="auto")
        except Exception:
            # The official CUDA provider also ships a CPU backend. A broken GPU
            # backend must not make a 0.9B model unusable, and the selected backend
            # is returned to the benchmark instead of being guessed from settings.
            self.backend_fallback = True
            self.model = transcribe_cpp.Model(str(resolved), backend="cpu")
        self.session = self.model.session(n_threads=4)

    def close(self) -> None:
        session = getattr(self, "session", None)
        if session is not None:
            session.close()
            self.session = None
        model = getattr(self, "model", None)
        if model is not None:
            model.close()
            self.model = None

    def __del__(self) -> None:
        self.close()

    @staticmethod
    def _speaker_label(value: Any) -> str | None:
        try:
            speaker_id = int(value)
        except (TypeError, ValueError):
            return None
        return f"S{speaker_id:02d}" if speaker_id >= 0 else None

    @staticmethod
    def _pcm(path: str) -> array:
        with wave.open(path, "rb") as source:
            channels = source.getnchannels()
            sample_width = source.getsampwidth()
            sample_rate = source.getframerate()
            frames = source.readframes(source.getnframes())
        if channels != 1 or sample_width != 2 or sample_rate != 16_000:
            raise RuntimeError(
                f"unsupported_asr_wav: channels={channels}, width={sample_width}, rate={sample_rate}"
            )
        pcm16 = array("h")
        pcm16.frombytes(frames)
        if sys.byteorder != "little":
            pcm16.byteswap()
        return array("f", (sample / 32768.0 for sample in pcm16))

    def transcribe(self, wav_path: str, resource_mode: str) -> dict[str, Any]:
        configure_threads(resource_mode)
        if self.session is None or self.model is None:
            raise RuntimeError("moss_transcribe_diarize_q8_session_closed")
        pcm = self._pcm(wav_path)
        truncation_count = 0

        def run_chunk(samples: array, offset: int) -> list[tuple[int, Any]]:
            nonlocal truncation_count
            try:
                return [(offset, self.session.run(
                    samples, language="zh", timestamps="segment", diarize="on",
                ))]
            except self.transcribe_cpp.OutputTruncated:
                truncation_count += 1
                # The native decoder has a bounded output token budget. Split only
                # the offending chunk; a normal 30-second result stays untouched.
                if len(samples) <= 40_000:  # 2.5 seconds at 16 kHz
                    raise
                part_size = 160_000 if len(samples) > 160_000 else max(40_000, len(samples) // 2)
                parts: list[tuple[int, Any]] = []
                for start in range(0, len(samples), part_size):
                    parts.extend(run_chunk(samples[start:start + part_size], offset + start))
                return parts

        results = run_chunk(pcm, 0)
        segments = []
        native_speaker_segments = []
        text_parts = []
        raw_text_parts = []
        load_ms = encode_ms = decode_ms = 0.0
        for offset, result in results:
            offset_ms = offset // 16
            if result.text:
                text_parts.append(str(result.text).strip())
            if result.raw_text:
                raw_text_parts.append(str(result.raw_text))
            load_ms += float(result.timings.load_ms)
            encode_ms += float(result.timings.encode_ms)
            decode_ms += float(result.timings.decode_ms)
            words_by_segment: dict[int, list[dict[str, Any]]] = {}
            for word in result.words:
                text = str(word.text or "").strip()
                if not text:
                    continue
                start_ms = offset_ms + max(0, int(word.t0_ms))
                words_by_segment.setdefault(int(word.seg_index), []).append(
                    {
                        "startMs": start_ms,
                        "endMs": max(start_ms + 20, offset_ms + int(word.t1_ms)),
                        "text": text,
                    }
                )
            for index, item in enumerate(result.segments):
                text = str(item.text or "").strip()
                if not text:
                    continue
                start_ms = offset_ms + max(0, int(item.t0_ms))
                segment = {
                    "startMs": start_ms,
                    "endMs": max(start_ms + 100, offset_ms + int(item.t1_ms)),
                    "speakerId": self._speaker_label(item.speaker_id),
                    "text": text,
                }
                words = words_by_segment.get(index)
                if words:
                    segment["words"] = words
                segments.append(segment)
            native_speaker_segments.extend(
                {
                    "startMs": offset_ms + max(0, int(item.t0_ms)),
                    "endMs": offset_ms + max(int(item.t0_ms), int(item.t1_ms)),
                    "speakerId": self._speaker_label(item.speaker_id),
                    "confidence": None if item.p != item.p else float(item.p),
                }
                for item in result.speaker_segments
            )
        device = self.model.device
        return {
            "text": " ".join(text_parts),
            "rawText": " ".join(raw_text_parts),
            "segments": segments,
            "nativeSpeakerSegments": native_speaker_segments,
            "metrics": {
                "backend": str(self.model.backend),
                "device": f"{device.device_type}:{device.name}",
                "quantization": "Q8_0",
                "dtype": "int8",
                "backendFallback": self.backend_fallback,
                "nativeLoadTimeMs": load_ms,
                "nativeEncodeTimeMs": encode_ms,
                "nativeDecodeTimeMs": decode_ms,
                "truncationFallbackParts": len(results) if truncation_count else 0,
            },
        }


class ArkAsr3BQ8:
    """Pinned CrispASR CUDA runtime for the requested ARK-ASR-3B Q8_0 GGUF."""

    def __init__(self, model_path: str) -> None:
        from crispasr import Session

        resolved = Path(model_path)
        if not resolved.is_file() or resolved.suffix.lower() != ".gguf":
            raise RuntimeError("ark_asr_q8_model_missing")
        if "q8_0" not in resolved.name.lower():
            # Never substitute Q6/Q4/CPU behind the user's back. A future Q6 A/B
            # pass can select its own pinned artifact through the shared variant config.
            raise RuntimeError("ark_asr_q8_quantization_required")
        os.environ.pop("CRISPASR_ARKASR_CPU", None)
        available = Session.available_backends()
        if "ark-asr" not in available:
            raise RuntimeError("ark_asr_backend_missing")
        self.session = Session(str(resolved), n_threads=4, backend="ark-asr")

    def close(self) -> None:
        session = getattr(self, "session", None)
        if session is not None:
            session.close()
            self.session = None

    def __del__(self) -> None:
        self.close()

    def transcribe(self, wav_path: str, resource_mode: str) -> dict[str, Any]:
        configure_threads(resource_mode)
        audio, sample_rate = read_pcm16_mono(wav_path)
        duration_ms = max(100, round(len(audio) * 1000 / sample_rate))
        native_segments = self.session.transcribe(audio, sample_rate, language="zh")
        segments: list[dict[str, Any]] = []
        for item in native_segments:
            text = str(getattr(item, "text", "") or "").strip()
            if not text:
                continue
            start_ms = max(0, round(float(getattr(item, "start", 0.0) or 0.0) * 1000))
            raw_end_ms = round(float(getattr(item, "end", 0.0) or 0.0) * 1000)
            end_ms = min(duration_ms, max(start_ms + 100, raw_end_ms or duration_ms))
            words = []
            for word in getattr(item, "words", []) or []:
                word_text = str(getattr(word, "text", "") or "").strip()
                if not word_text:
                    continue
                word_start_ms = max(
                    start_ms,
                    round(float(getattr(word, "start", 0.0) or 0.0) * 1000),
                )
                word_end_ms = min(
                    duration_ms,
                    max(
                        word_start_ms + 20,
                        round(float(getattr(word, "end", 0.0) or 0.0) * 1000),
                    ),
                )
                words.append(
                    {"startMs": word_start_ms, "endMs": word_end_ms, "text": word_text}
                )
            segment: dict[str, Any] = {
                "startMs": start_ms,
                "endMs": end_ms,
                "text": text,
            }
            if words:
                segment["words"] = words
            segments.append(segment)
        text = "".join(segment["text"] for segment in segments).strip()
        return {"text": text, "segments": segments}


def load_runtime(args: argparse.Namespace) -> Any:
    if args.provider == "qwen3-asr-1.7b-force":
        return QwenAsr(args.model, args.aligner_model, staged_on_oom=True)
    if args.provider == "qwen3-asr-0.6b-force":
        return QwenAsr(args.model, args.aligner_model, staged_on_oom=False)
    if args.provider == "fun-asr-nano-2512":
        return FunAsrNano(args.model)
    if args.provider == "glm-asr-nano-2512":
        return GlmAsr(args.model)
    if args.provider == "fireredasr2-aed":
        return FireRedAsr(args.model)
    if args.provider == "paraformer-zh":
        return ParaformerAsr(args.model, args.vad_model, args.punc_model)
    if args.provider == "moss-transcribe-diarize-0.9b-q8_0":
        return MossTranscribeDiarizeQ8(args.model)
    if args.provider == "ark-asr-3b-q8_0":
        return ArkAsr3BQ8(args.model)
    raise RuntimeError(f"unsupported_asr_provider: {args.provider}")


def run_worker(args: argparse.Namespace) -> int:
    emit({"type": "loading"})
    load_started = time.perf_counter()
    runtime = load_runtime(args)
    emit({"type": "ready", "metrics": {
        "runtimeLoadTimeMs": (time.perf_counter() - load_started) * 1000,
        **getattr(runtime, "load_metrics", {}),
    }})
    for raw_line in sys.stdin.buffer:
        request_id = ""
        context = ""
        try:
            request = json.loads(raw_line.decode("utf-8", errors="strict"))
            request_id = str(request.get("id", ""))
            if not request_id:
                raise RuntimeError("missing_request_id")
            request_started = time.perf_counter()
            cpu_started = time.process_time()
            context = request.get("context", "")
            if not isinstance(context, str) or len(context) > 512:
                raise RuntimeError("invalid_asr_context")
            if isinstance(runtime, QwenAsr):
                output = runtime.transcribe(str(request.get("wavPath", "")),
                    str(request.get("resourceMode", "normal")), context,
                    text_only=request.get("textOnly") is True)
            else:
                output = runtime.transcribe(str(request.get("wavPath", "")),
                    str(request.get("resourceMode", "normal")))
            output.setdefault("metrics", {}).update({
                "ramPeakMb": worker_peak_ram_mb(),
                "ramMeasurementScope": "python_worker_peak_working_set",
                "cpuPercent": 100 * (time.process_time() - cpu_started) /
                    max(0.001, time.perf_counter() - request_started) / max(1, os.cpu_count() or 1),
            })
            emit({"type": "result", "id": request_id, "output": output})
        except Exception as exc:
            # Provider exceptions may echo prompt text; never put private context in logs.
            if context:
                emit({"type": "error", "id": request_id, "error": "asr_context_inference_failed"})
            else:
                traceback.print_exc(file=sys.stderr)
                emit({"type": "error", "id": request_id, "error": str(exc)})
    close = getattr(runtime, "close", None)
    if callable(close):
        close()
    del runtime
    if torch is not None and torch.cuda.is_available():
        torch.cuda.empty_cache()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--provider",
        required=True,
        choices=(
            "qwen3-asr-1.7b-force",
            "qwen3-asr-0.6b-force",
            "fun-asr-nano-2512",
            "glm-asr-nano-2512",
            "fireredasr2-aed",
            "paraformer-zh",
            "moss-transcribe-diarize-0.9b-q8_0",
            "ark-asr-3b-q8_0",
        ),
    )
    parser.add_argument("--model", required=True)
    parser.add_argument("--aligner-model", default="")
    parser.add_argument("--vad-model", default="")
    parser.add_argument("--punc-model", default="")
    parser.add_argument("--worker", action="store_true")
    args = parser.parse_args()
    if not args.worker:
        raise RuntimeError("asr_runner_requires_worker_mode")
    return run_worker(args)


if __name__ == "__main__":
    raise SystemExit(main())
