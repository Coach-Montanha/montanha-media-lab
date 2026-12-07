"""
OpenCut Unified Video Processing Engine
Provides silence/breath removal, word-level subtitles, HEVC web transcoding, beat detection, and audio extraction.
"""

import os
import re
import subprocess
import json
from pathlib import Path
from typing import List, Tuple, Dict, Any

FFMPEG_BIN = "ffmpeg"
FFPROBE_BIN = "ffprobe"


def fmt_time_srt(secs: float) -> str:
    """SRT timestamp with carry-over: 5.9996s -> 00:00:06,000 (never ,1000)."""
    total_ms = int(round(float(secs) * 1000))
    h, rem = divmod(total_ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def fmt_time_ass(secs: float) -> str:
    """ASS timestamp with carry-over (centiseconds)."""
    total_cs = int(round(float(secs) * 100))
    h, rem = divmod(total_cs, 360_000)
    m, rem = divmod(rem, 6_000)
    s, cs = divmod(rem, 100)
    return f"{h:d}:{m:02d}:{s:02d}.{cs:02d}"

def get_video_info(video_path: str) -> Dict[str, Any]:
    cmd = [
        FFPROBE_BIN, "-v", "quiet", "-print_format", "json",
        "-show_format", "-show_streams", video_path
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=15)
        data = json.loads(res.stdout)
        
        v_stream = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), {})
        a_stream = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), {})
        
        width = int(v_stream.get("width", 1080))
        height = int(v_stream.get("height", 1920))
        codec = v_stream.get("codec_name") or a_stream.get("codec_name", "unknown")
        
        dur_val = data.get("format", {}).get("duration") or v_stream.get("duration") or a_stream.get("duration") or 0.0
        duration = float(dur_val)
        fps_eval = v_stream.get("r_frame_rate", "30/1")
        if "/" in fps_eval:
            num, den = fps_eval.split("/")
            fps = round(float(num) / float(den), 2) if float(den) > 0 else 30.0
        else:
            fps = float(fps_eval) if fps_eval else 30.0

        return {
            "status": "success",
            "width": width,
            "height": height,
            "codec": codec,
            "duration": round(duration, 2),
            "fps": fps,
            "is_hevc": (codec == "hevc"),
            "has_video": bool(v_stream),
            "has_audio": bool(a_stream)
        }
    except Exception as e:
        return {"status": "error", "message": str(e), "codec": "unknown", "duration": 0.0, "is_hevc": False, "has_video": False, "has_audio": False}

def ensure_web_compatible(video_path: str, output_dir: str) -> Dict[str, Any]:
    """
    If video is HEVC (H.265), transcodes it to H.264 AVC faststart for flawless web browser playback.
    """
    info = get_video_info(video_path)
    filename = Path(video_path).name
    stem = Path(video_path).stem
    
    if info.get("is_hevc"):
        web_name = f"web_{stem}.mp4"
        web_path = os.path.join(output_dir, web_name)
        
        if not os.path.exists(web_path):
            cmd = [
                FFMPEG_BIN, "-y", "-i", video_path,
                "-c:v", "libx264", "-preset", "ultrafast", "-crf", "22",
                "-c:a", "aac", "-b:a", "192k",
                "-movflags", "+faststart",
                web_path
            ]
            subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=300)

        return {
            "path": web_path,
            "url_filename": web_name,
            "was_transcoded": True,
            "info": info
        }
    else:
        return {
            "path": video_path,
            "url_filename": filename,
            "was_transcoded": False,
            "info": info
        }

def extract_audio(video_path: str, output_mp3: str) -> Dict[str, Any]:
    """
    Extracts high quality MP3 track from video.
    """
    cmd = [
        FFMPEG_BIN, "-y", "-i", video_path,
        "-vn", "-acodec", "libmp3lame", "-q:a", "2",
        output_mp3
    ]
    subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=180)
    return {"status": "success", "audio_path": output_mp3}

def capture_frame(video_path: str, timestamp: float, output_png: str) -> Dict[str, Any]:
    """
    Captures exact frame at timestamp as PNG.
    """
    cmd = [
        FFMPEG_BIN, "-y", "-ss", f"{timestamp:.3f}",
        "-i", video_path,
        "-vframes", "1", "-q:v", "2",
        output_png
    ]
    subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=120)
    return {"status": "success", "image_path": output_png}

def detect_beats(video_path: str) -> Dict[str, Any]:
    """Detecção REAL de batidas por picos de energia do áudio.

    Mede o nível RMS por quadro (~64 ms) com o filtro `astats` do FFmpeg
    e marca como batida cada máximo local acima de um limiar adaptativo
    (mediana + 10 dB). Nada aqui é grade fixa: silêncio não gera batida e
    os timestamps vêm do áudio real do arquivo.

    Retorna {"status", "beats", "bpm", "count", "duration"}.
    Levanta ValueError quando o arquivo não tem faixa de áudio.
    """
    info = get_video_info(video_path)
    if not info.get("has_audio"):
        raise ValueError("Arquivo sem faixa de áudio — não há batidas a detectar")
    total_dur = float(info.get("duration", 0.0))
    if total_dur <= 0:
        raise ValueError("Não foi possível determinar a duração do áudio")

    cmd = [
        FFMPEG_BIN, "-v", "info", "-i", video_path, "-vn",
        "-af", "aresample=16000,astats=metadata=1:reset=1,"
               "ametadata=print:key=lavfi.astats.Overall.RMS_level",
        "-f", "null", "-",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if res.returncode != 0:
        raise RuntimeError(f"FFmpeg falhou na análise de áudio: {(res.stderr or '')[-300:]}")

    # Parse: "frame:N pts:M pts_time:T" seguido de "lavfi.astats.Overall.RMS_level=X"
    frames: List[Tuple[float, float]] = []
    cur_time: float = None
    for line in (res.stderr or "").splitlines():
        m_time = re.search(r"pts_time:([0-9.]+)", line)
        if m_time:
            cur_time = float(m_time.group(1))
        m_lvl = re.search(r"lavfi\.astats\.Overall\.RMS_level=(-?[0-9.]+|-inf)", line)
        if m_lvl and cur_time is not None:
            try:
                level = float(m_lvl.group(1))
            except ValueError:
                level = float("-inf")
            frames.append((cur_time, level))
            cur_time = None
    if not frames:
        raise RuntimeError("Não foi possível extrair o nível de áudio (astats sem saída)")

    levels = sorted(lvl for _, lvl in frames if lvl != float("-inf"))
    if not levels:
        return {"status": "success", "beats": [], "bpm": 0.0,
                "count": 0, "duration": round(total_dur, 2)}
    median = levels[len(levels) // 2]
    threshold = median + 10.0

    beats: List[float] = []
    last_peak_level = float("-inf")
    min_gap = 0.25
    for i, (t, lvl) in enumerate(frames):
        if lvl == float("-inf") or lvl < threshold:
            continue
        prev_lvl = frames[i - 1][1] if i > 0 else float("-inf")
        next_lvl = frames[i + 1][1] if i + 1 < len(frames) else float("-inf")
        if lvl < prev_lvl or lvl < next_lvl:
            continue
        if beats and t - beats[-1] < min_gap:
            # Mantém o pico mais forte dentro da janela mínima.
            if lvl > last_peak_level:
                beats[-1] = round(t, 2)
                last_peak_level = lvl
            continue
        beats.append(round(t, 2))
        last_peak_level = lvl

    bpm = 0.0
    if len(beats) >= 2:
        gaps = sorted(beats[i + 1] - beats[i] for i in range(len(beats) - 1))
        med_gap = gaps[len(gaps) // 2]
        if med_gap > 0:
            bpm = round(60.0 / med_gap, 1)
    beats = beats[:240]
    return {
        "status": "success",
        "beats": beats,
        "bpm": bpm,
        "count": len(beats),
        "duration": round(total_dur, 2),
    }

def detect_silence(video_path: str, noise_db: float = -30.0, min_duration: float = 0.25) -> List[Tuple[float, float]]:
    cmd = [
        FFMPEG_BIN, "-y", "-i", video_path,
        "-af", f"silencedetect=noise={noise_db}dB:d={min_duration}",
        "-f", "null", "-"
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    stderr = res.stderr

    silence_starts = []
    silence_ends = []
    
    for line in stderr.splitlines():
        if "silence_start:" in line:
            match = re.search(r"silence_start:\s*([0-9\.]+)", line)
            if match:
                silence_starts.append(float(match.group(1)))
        elif "silence_end:" in line:
            match = re.search(r"silence_end:\s*([0-9\.]+)", line)
            if match:
                silence_ends.append(float(match.group(1)))

    intervals = []
    for s, e in zip(silence_starts, silence_ends):
        if e > s:
            intervals.append((s, e))
    return intervals

def compute_speech_segments(total_duration: float, silence_intervals: List[Tuple[float, float]], margin: float = 0.08) -> List[Tuple[float, float]]:
    if not silence_intervals:
        return [(0.0, total_duration)]

    speech_segments = []
    current_time = 0.0

    for s_start, s_end in silence_intervals:
        speech_end = min(total_duration, s_start + margin)
        speech_start = max(0.0, current_time)

        if speech_end > speech_start and (speech_end - speech_start) > 0.05:
            speech_segments.append((speech_start, speech_end))

        current_time = max(0.0, s_end - margin)

    if current_time < total_duration:
        speech_segments.append((current_time, total_duration))

    return speech_segments

def detect_silence_points(media_path: str, noise_db: float = -30.0, min_duration: float = 0.25) -> Dict[str, Any]:
    """
    Detecta intervalos de silêncio e calcula os segmentos úteis de fala/áudio ativo.
    Compatível com arquivos de vídeo (.mp4, .mov, .mkv) e de áudio (.mp3, .wav, .aac).
    """
    if not os.path.exists(media_path) or os.path.getsize(media_path) == 0:
        return {
            "status": "error",
            "message": "Arquivo de mídia inválido, vazio ou sem faixa de áudio"
        }

    info = get_video_info(media_path)
    total_dur = float(info.get("duration", 0.0))
    
    silence_intervals = detect_silence(media_path, noise_db=noise_db, min_duration=min_duration)
    
    if total_dur <= 0.0 and silence_intervals:
        total_dur = max(e for _, e in silence_intervals)

    if total_dur <= 0.0:
        return {
            "status": "error",
            "message": "Arquivo de mídia inválido, vazio ou sem faixa de áudio"
        }

    speech_segments = compute_speech_segments(total_dur, silence_intervals)
    
    silences_data = [
        {"start": round(s, 2), "end": round(e, 2), "duration": round(e - s, 2)}
        for s, e in silence_intervals
    ]
    speech_data = [
        {"start": round(s, 2), "end": round(e, 2), "duration": round(e - s, 2)}
        for s, e in speech_segments
    ]
    saved = sum(item["duration"] for item in silences_data)
    
    return {
        "status": "success",
        "duration": round(total_dur, 2),
        "silences": silences_data,
        "speech_segments": speech_data,
        "silence_count": len(silences_data),
        "speech_count": len(speech_data),
        "saved_seconds": round(saved, 2)
    }

def cut_silence(input_path: str, output_path: str, noise_db: float = -30.0, min_duration: float = 0.25, margin: float = 0.08) -> Dict[str, Any]:
    cmd_dur = [FFMPEG_BIN, "-i", input_path, "-hide_banner"]
    p = subprocess.run(cmd_dur, capture_output=True, text=True, timeout=15)
    info = get_video_info(input_path)
    has_video = bool(info.get("has_video"))
    has_audio = bool(info.get("has_audio"))
    if not has_video and not has_audio:
        return {"status": "error", "message": "Arquivo sem faixa de vídeo nem de áudio", "output": None}
    dur_match = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", p.stderr)
    total_duration = 0.0
    if dur_match:
        hours, mins, secs = dur_match.groups()
        total_duration = int(hours) * 3600 + int(mins) * 60 + float(secs)

    silences = detect_silence(input_path, noise_db=noise_db, min_duration=min_duration)
    if not silences:
        return {"status": "no_silence_found", "saved_seconds": 0.0, "output": input_path}

    speech_segs = compute_speech_segments(total_duration, silences, margin=margin)
    if not speech_segs:
        return {"status": "error_no_segments", "output": None,
                "message": "Nenhum segmento de fala encontrado após o corte"}
    # Áudio essencialmente silencioso: só restam as margens de 0,08s nas
    # bordas — devolver o original em vez de um clipe quase vazio.
    if sum(end - start for start, end in speech_segs) < 0.2:
        return {"status": "no_silence_found", "saved_seconds": 0.0,
                "output": input_path,
                "message": "Áudio essencialmente silencioso — nada útil para manter"}

    # O filtro antigo assumia [0:a] sempre: vídeo sem áudio quebrava o
    # FFmpeg. Monta o filter_complex conforme as faixas que existem.
    filter_parts = []
    concat_inputs = []
    for i, (start, end) in enumerate(speech_segs):
        if has_video:
            filter_parts.append(f"[0:v]trim=start={start:.3f}:end={end:.3f},setpts=PTS-STARTPTS[v{i}];")
        if has_audio:
            filter_parts.append(f"[0:a]atrim=start={start:.3f}:end={end:.3f},asetpts=PTS-STARTPTS[a{i}];")
        if has_video and has_audio:
            concat_inputs.append(f"[v{i}][a{i}]")
        elif has_video:
            concat_inputs.append(f"[v{i}]")
        else:
            concat_inputs.append(f"[a{i}]")

    if has_video and has_audio:
        filter_complex = "".join(filter_parts) + "".join(concat_inputs) + f"concat=n={len(speech_segs)}:v=1:a=1[outv][outa]"
        maps = ["-map", "[outv]", "-map", "[outa]"]
        audio_args = ["-c:a", "aac", "-b:a", "192k"]
    elif has_video:
        filter_complex = "".join(filter_parts) + "".join(concat_inputs) + f"concat=n={len(speech_segs)}:v=1:a=0[outv]"
        maps = ["-map", "[outv]"]
        audio_args = ["-an"]
    else:
        filter_complex = "".join(filter_parts) + "".join(concat_inputs) + f"concat=n={len(speech_segs)}:v=0:a=1[outa]"
        maps = ["-map", "[outa]"]
        audio_args = ["-c:a", "aac", "-b:a", "192k"]

    # -c:v só existe quando há vídeo: no ramo só-áudio era flag morta
    # (e quebrava se a saída não fosse .mp4).
    cmd_export = [
        FFMPEG_BIN, "-y", "-i", input_path,
        "-filter_complex", filter_complex,
    ] + maps
    if has_video:
        cmd_export += ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "22"]
    cmd_export += audio_args + [
        "-movflags", "+faststart",
        output_path
    ]

    subprocess.run(cmd_export, capture_output=True, text=True, check=True, timeout=180)

    new_duration = sum(end - start for start, end in speech_segs)
    saved = max(0.0, total_duration - new_duration)

    return {
        "status": "success",
        "original_duration": round(total_duration, 2),
        "new_duration": round(new_duration, 2),
        "saved_seconds": round(saved, 2),
        "segments_kept": len(speech_segs),
        "silences_removed": len(silences),
        "cuts_applied": len(silences),
        "speech_segments": speech_segs,
        "output_path": output_path
    }

def generate_subtitles(video_path: str, output_srt: str, output_ass: str = None, model_size: str = "tiny", language: str = "pt") -> Dict[str, Any]:
    from faster_whisper import WhisperModel

    model = WhisperModel(model_size, device="cpu", compute_type="int8")
    segments, info = model.transcribe(video_path, language=language, word_timestamps=True)

    srt_entries = []
    event_lines = []
    all_words = []
    index = 1

    # fmt_time_srt / fmt_time_ass: helpers de módulo (com carry-over,
    # nunca geram ",1000" nem ".100") — ver topo do arquivo.

    for seg in segments:
        text = seg.text.strip()
        srt_entries.append(f"{index}\n{fmt_time_srt(seg.start)} --> {fmt_time_srt(seg.end)}\n{text}\n")
        index += 1

        if seg.words:
            for w in seg.words:
                all_words.append({
                    "word": w.word.strip(),
                    "start": round(w.start, 2),
                    "end": round(w.end, 2)
                })

    with open(output_srt, "w", encoding="utf-8") as f:
        f.write("\n".join(srt_entries))

    if output_ass:
        ass_header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: CapCutStyle,Impact,80,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,6,3,2,40,40,280,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
        chunk_size = 3
        for i in range(0, len(all_words), chunk_size):
            chunk = all_words[i:i+chunk_size]
            c_start = chunk[0]["start"]
            c_end = chunk[-1]["end"]
            words_text = " ".join([w["word"] for w in chunk])
            event_lines.append(f"Dialogue: 0,{fmt_time_ass(c_start)},{fmt_time_ass(c_end)},CapCutStyle,,0,0,0,,{{\\c&H00FFFF&}}{words_text.upper()}")

        with open(output_ass, "w", encoding="utf-8") as f:
            f.write(ass_header + "\n".join(event_lines))

    return {
        "status": "success",
        "language": info.language,
        "language_probability": round(info.language_probability, 2),
        "total_words": len(all_words),
        "srt_path": output_srt,
        "ass_path": output_ass,
        "words": all_words
    }

def get_filter_complex_chain(filter_name: str) -> str:
    filters = {
        "clarendon": "eq=contrast=1.2:brightness=0.05:saturation=1.25",
        "gingham": "eq=contrast=0.95:brightness=0.08:saturation=0.85",
        "juno": "eq=contrast=1.15:brightness=0.02:saturation=1.3,colorbalance=rs=0.05:bs=-0.05",
        "lark": "eq=contrast=1.1:brightness=0.08:saturation=1.1,colorbalance=bs=0.05",
        "valencia": "eq=contrast=1.05:brightness=0.04:saturation=1.05,colorbalance=rs=0.1:gs=0.03:bs=-0.08",
        "noir": "hue=s=0,eq=contrast=1.35:brightness=-0.03",
        "vintage": "eq=contrast=1.1:brightness=0.03:saturation=0.9,colorbalance=rs=0.1:bs=-0.1",
        "teal_orange": "colorbalance=rs=0.15:gs=-0.03:bs=-0.15:rh=-0.15:gh=0.02:bh=0.15",
        "hdr": "eq=contrast=1.25:brightness=0.02:saturation=1.35"
    }
    return filters.get(filter_name.lower(), "")

def burn_subtitles(video_path: str, ass_path: str, output_path: str, filter_name: str = "", aspect_ratio: str = "", mute_video_audio: bool = False, extra_audio_path: str = "") -> str:
    clean_ass = ass_path.replace("\\", "/").replace(":", "\\:") if ass_path else ""
    vf_chain = []
    
    # 1. Proporção e Enquadramento (Aspect Ratio / Crop / Pad)
    ratio_clean = aspect_ratio.replace("/", ":").strip()
    if ratio_clean == "9:16":
        vf_chain.append("scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black")
    elif ratio_clean == "16:9":
        vf_chain.append("scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black")
    elif ratio_clean == "1:1":
        vf_chain.append("scale=1080:1080:force_original_aspect_ratio=decrease,pad=1080:1080:(ow-iw)/2:(oh-ih)/2:black")
    elif ratio_clean == "4:5":
        vf_chain.append("scale=1080:1350:force_original_aspect_ratio=decrease,pad=1080:1350:(ow-iw)/2:(oh-ih)/2:black")
    elif ratio_clean == "3:4":
        vf_chain.append("scale=1080:1440:force_original_aspect_ratio=decrease,pad=1080:1440:(ow-iw)/2:(oh-ih)/2:black")
    elif ratio_clean == "2.35:1":
        vf_chain.append("scale=1920:817:force_original_aspect_ratio=decrease,pad=1920:817:(ow-iw)/2:(oh-ih)/2:black")

    # 2. Instagram Color Grade Filter
    color_filt = get_filter_complex_chain(filter_name)
    if color_filt:
        vf_chain.append(color_filt)
        
    # 3. Subtitles burn-in
    if clean_ass:
        vf_chain.append(f"ass='{clean_ass}'")
        
    cmd = [FFMPEG_BIN, "-y"]
    cmd.extend(["-i", video_path])

    if extra_audio_path and os.path.exists(extra_audio_path):
        cmd.extend(["-i", extra_audio_path])
    
    if vf_chain:
        cmd.extend(["-vf", ",".join(vf_chain), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "20"])
    else:
        cmd.extend(["-c:v", "copy"])

    if mute_video_audio and not (extra_audio_path and os.path.exists(extra_audio_path)):
        cmd.append("-an")
    elif extra_audio_path and os.path.exists(extra_audio_path):
        cmd.extend(["-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac", "-b:a", "192k"])
    else:
        cmd.extend(["-c:a", "copy"])
        
    cmd.extend(["-movflags", "+faststart", output_path])
    subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=300)
    return output_path
