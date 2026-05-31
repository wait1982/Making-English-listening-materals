import os
import sys
import subprocess
import tempfile
import asyncio
import struct
import math
from io import BytesIO

# Windows 下隐藏所有子进程的控制台窗口（避免 ffmpeg/edge-tts 黑框闪现）
if sys.platform == 'win32':
    _original_popen_init = subprocess.Popen.__init__
    def _popen_no_window(self, *args, **kwargs):
        kwargs.setdefault('creationflags', 0)
        kwargs['creationflags'] |= subprocess.CREATE_NO_WINDOW
        _original_popen_init(self, *args, **kwargs)
    subprocess.Popen.__init__ = _popen_no_window

from flask import Flask, request, send_file, send_from_directory, jsonify
from flask_cors import CORS
import edge_tts
from pydub import AudioSegment

app = Flask(__name__)
CORS(app, origins="*")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

VOICE_MAP = {
    ("zh", "female"): "zh-CN-XiaoxiaoNeural",
    ("zh", "male"):   "zh-CN-YunxiNeural",
    ("en", "female"): "en-US-JennyNeural",
    ("en", "male"):   "en-US-GuyNeural",
    ("en-gb", "female"): "en-GB-SoniaNeural",
    ("en-gb", "male"):   "en-GB-RyanNeural",
}

ALLOWED_VOICES = {
    "zh-CN-XiaoxiaoNeural", "zh-CN-XiaoyiNeural",
    "zh-CN-XiaoruiNeural", "zh-CN-XiaomoNeural",
    "zh-CN-YunxiNeural", "zh-CN-YunjianNeural",
    "zh-CN-XiaofengNeural", "zh-CN-XiaoyuNeural",
    "zh-CN-YunyangNeural",
    "en-US-JennyNeural", "en-US-AvaNeural",
    "en-US-GuyNeural", "en-US-BrianNeural",
    "en-US-AriaNeural", "en-US-AndrewNeural",
    "en-GB-SoniaNeural", "en-GB-RyanNeural",
}

DEFAULT_GENDER = "female"


def rate_to_edge_rate(rate: float) -> str:
    if rate == 1.0:
        return "+0%"
    percentage = round((rate - 1.0) * 100)
    return f"{percentage:+d}%"


def get_voice(lang: str, gender: str) -> str:
    gender = gender if gender in ("male", "female") else DEFAULT_GENDER
    voice = VOICE_MAP.get((lang, gender))
    if voice:
        return voice
    # fallback: try with default gender
    voice = VOICE_MAP.get((lang, DEFAULT_GENDER))
    if voice:
        return voice
    # fallback: map en-gb to en
    if lang.startswith("en"):
        return VOICE_MAP.get(("en", gender), "en-US-JennyNeural")
    return VOICE_MAP.get(("zh", gender), "zh-CN-XiaoxiaoNeural")


def resolve_voice(seg):
    voice = seg.get("voice")
    if voice and voice in ALLOWED_VOICES:
        return voice
    return get_voice(seg.get("lang", "zh"), seg.get("gender", "female"))


async def generate_segment_audio(text: str, voice: str, rate_str: str, output_path: str,
                                max_retries: int = 3):
    """生成单段音频，带重试逻辑"""
    for attempt in range(max_retries):
        try:
            communicate = edge_tts.Communicate(text, voice, rate=rate_str)
            await communicate.save(output_path)
            # 验证文件非空
            if os.path.getsize(output_path) > 0:
                return
            raise RuntimeError("Generated file is empty")
        except Exception as e:
            if attempt < max_retries - 1:
                wait = (attempt + 1) * 2  # 2s, 4s, 6s
                print(f"  Retry {attempt+1}/{max_retries} for voice={voice}, text={text[:30]}... ({e}), waiting {wait}s")
                await asyncio.sleep(wait)
                # 删除可能存在的空文件
                if os.path.exists(output_path):
                    os.remove(output_path)
            else:
                raise RuntimeError(
                    f"Failed after {max_retries} attempts: voice={voice}, rate={rate_str}, "
                    f"text='{text[:50]}...' - {e}"
                )


async def generate_all(segments, tmp_dir):
    """分批并发生成所有文本段的音频，避免并发过高触发限流"""
    task_info = []  # [(task_index, seg_index, text, voice)]

    for i, seg in enumerate(segments):
        if seg["type"] != "text":
            continue
        text = seg.get("text", "").strip()
        if not text:
            continue
        rate = float(seg.get("rate", 1.0))
        voice = resolve_voice(seg)
        rate_str = rate_to_edge_rate(rate)
        tmp_path = os.path.join(tmp_dir, f"seg_{len(task_info)}.mp3")
        task_info.append((i, voice, rate_str, text, tmp_path))

    # 分批处理，每批 3 个并发，批次间延迟 1 秒
    batch_size = 3
    for batch_start in range(0, len(task_info), batch_size):
        batch = task_info[batch_start:batch_start + batch_size]
        tasks = [
            generate_segment_audio(text, voice, rate_str, tmp_path)
            for _, voice, rate_str, text, tmp_path in batch
        ]
        await asyncio.gather(*tasks)
        # 批次间延迟，避免触发 Microsoft 限流
        if batch_start + batch_size < len(task_info):
            await asyncio.sleep(1)

    return task_info


def make_ding_sound():
    """用纯 Python 生成叮咚声（两段正弦波）：叮(880Hz) + 咚(660Hz)"""
    sample_rate = 44100

    def sine_wave(freq, duration, volume=0.5):
        samples = []
        n_samples = int(sample_rate * duration)
        for i in range(n_samples):
            t = i / sample_rate
            fade = max(0, 1 - t / duration)
            sample = volume * fade * math.sin(2 * math.pi * freq * t)
            samples.append(int(sample * 32767))
        return samples

    samples = sine_wave(880, 0.3) + sine_wave(660, 0.4)
    raw = b''.join(struct.pack('<h', s) for s in samples)
    return AudioSegment(raw, sample_width=2, frame_rate=sample_rate, channels=1)

# 懒加载叮咚声，避免模块导入时 FFmpeg 不可用（EXE 环境）
_DING_SOUND = None

def get_ding_sound():
    global _DING_SOUND
    if _DING_SOUND is None:
        _DING_SOUND = make_ding_sound()
    return _DING_SOUND


@app.route("/")
def index():
    response = send_from_directory(BASE_DIR, "index.html")
    response.headers["Content-Type"] = "text/html; charset=utf-8"
    return response


@app.route("/<path:path>")
def static_files(path):
    response = send_from_directory(BASE_DIR, path)
    if path.endswith(".html"):
        response.headers["Content-Type"] = "text/html; charset=utf-8"
    elif path.endswith(".css"):
        response.headers["Content-Type"] = "text/css; charset=utf-8"
    elif path.endswith(".js"):
        response.headers["Content-Type"] = "application/javascript; charset=utf-8"
    return response


@app.route("/api/health")
def health():
    return jsonify({"status": "ok"})


@app.route("/api/export", methods=["POST"])
def export_mp3():
    data = request.get_json()
    if not data or "segments" not in data:
        return jsonify({"error": "Missing segments data"}), 400

    segments = data["segments"]
    if not segments:
        return jsonify({"error": "segments is empty"}), 400

    try:
        with tempfile.TemporaryDirectory() as tmp_dir:
            # 1. 分批并发生成所有文本段音频
            task_info = asyncio.run(generate_all(segments, tmp_dir))

            # 构建索引 -> 临时文件路径的映射
            audio_files = {}
            for info in task_info:
                audio_files[info[0]] = info[4]

            # 2. 按原始顺序拼接音频
            audio_parts = []
            for i, seg in enumerate(segments):
                if seg["type"] == "pause":
                    duration_ms = int(seg.get("duration_ms", 3000))
                    audio_parts.append(AudioSegment.silent(duration=duration_ms))
                elif seg["type"] == "ding":
                    audio_parts.append(get_ding_sound())
                elif seg["type"] == "text" and i in audio_files:
                    audio_parts.append(AudioSegment.from_mp3(audio_files[i]))

            if not audio_parts:
                return jsonify({"error": "No audio content to export"}), 400

            combined = audio_parts[0]
            for part in audio_parts[1:]:
                combined += part

            buffer = BytesIO()
            combined.export(buffer, format="mp3")
            buffer.seek(0)

            return send_file(
                buffer,
                mimetype="audio/mpeg",
                as_attachment=True,
                download_name="listening_audio.mp3",
            )

    except Exception as e:
        return jsonify({"error": f"Audio generation failed: {str(e)}"}), 500


if __name__ == "__main__":
    import socket
    local_ip = socket.gethostbyname(socket.gethostname())
    print("=" * 50)
    print("Listening Audio Tool - MP3 Export Server")
    print(f"  Local:   http://localhost:5000")
    print(f"  Network: http://{local_ip}:5000")
    print("=" * 50)
    from waitress import serve
    serve(app, host="0.0.0.0", port=5000)
