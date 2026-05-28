import os
import base64
import json
import urllib.request
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()

class WhisperService:
    def __init__(self, api_key: str = None):
        self.api_key = api_key or os.getenv("OPENAI_API_KEY")
        self.gemini_key = os.getenv("GEMINI_API_KEY")

        if self.api_key and "yourkeyhere" not in self.api_key and self.api_key != "":
            self.client = OpenAI(api_key=self.api_key)
        else:
            self.client = None

    def transcribe(self, audio_path: str) -> dict:
        """
        Transcribes audio using OpenAI Whisper API or Gemini API, and returns verbose JSON containing word-level timestamps.
        Throws an exception if configuration is missing or API call fails.
        """
        if not os.path.exists(audio_path):
            raise FileNotFoundError(f"Audio file not found at {audio_path}")

        # 1. Sử dụng OpenAI Whisper nếu có key
        if self.client:
            try:
                with open(audio_path, "rb") as audio_file:
                    response = self.client.audio.transcriptions.create(
                        model="whisper-1",
                        file=audio_file,
                        response_format="verbose_json",
                        timestamp_granularities=["word"]
                    )
                    
                    result = {
                        "text": response.text,
                        "words": []
                    }
                    
                    if hasattr(response, "words") and response.words:
                        for w in response.words:
                            result["words"].append({
                                "word": w.get("word") if isinstance(w, dict) else getattr(w, "word"),
                                "start": w.get("start") if isinstance(w, dict) else getattr(w, "start"),
                                "end": w.get("end") if isinstance(w, dict) else getattr(w, "end")
                            })
                    return result
            except Exception as e:
                print(f"OpenAI Whisper failed: {e}. Trying Gemini if configured.")
                if not self.gemini_key or "yourkeyhere" in self.gemini_key or self.gemini_key == "":
                    raise RuntimeError(f"OpenAI Whisper transcription failed: {str(e)}")

        # 2. Sử dụng Gemini 2.5 Flash nếu có key và không dùng OpenAI
        if self.gemini_key and "yourkeyhere" not in self.gemini_key and self.gemini_key != "":
            print("Using Gemini API for Speech-to-Text...")
            return self._transcribe_with_gemini(audio_path)

        # 3. Không có key nào cấu hình
        raise ValueError("Chưa cấu hình API Key hợp lệ cho cả OpenAI và Gemini trong ai-service/.env!")

    def _transcribe_with_gemini(self, audio_path: str) -> dict:
        # Đọc file và chuyển sang base64
        with open(audio_path, "rb") as f:
            audio_data = base64.b64encode(f.read()).decode("utf-8")
        
        # Xác định mime type
        ext = os.path.splitext(audio_path)[1].lower()
        mime_type = "audio/wav"
        if ext == ".mp3":
            mime_type = "audio/mp3"
        elif ext == ".m4a":
            mime_type = "audio/m4a"
        elif ext == ".webm":
            mime_type = "audio/webm"

        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key={self.gemini_key}"
        
        prompt = (
            "Transcribe this audio file into text accurately in Vietnamese. "
            "Output the transcript text and also list all words with their estimated start and end timestamps in seconds. "
            "Output ONLY a valid JSON object matching this schema:\n"
            "{\n"
            "  \"text\": \"transcript text here\",\n"
            "  \"words\": [\n"
            "    { \"word\": \"từ\", \"start\": 0.0, \"end\": 0.5 }\n"
            "  ]\n"
            "}"
        )

        payload = {
            "contents": [{
                "parts": [
                    {
                        "inlineData": {
                            "mimeType": mime_type,
                            "data": audio_data
                        }
                    },
                    {
                        "text": prompt
                    }
                ]
            }],
            "generationConfig": {
                "responseMimeType": "application/json"
            }
        }

        import time
        max_retries = 3
        backoff = 1.0
        response_data = None

        for attempt in range(max_retries):
            try:
                req = urllib.request.Request(
                    url,
                    data=json.dumps(payload).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST"
                )
                with urllib.request.urlopen(req) as res:
                    response_data = json.loads(res.read().decode("utf-8"))
                break  # Thành công, thoát khỏi vòng lặp
            except urllib.error.HTTPError as e:
                # Nếu là lỗi tạm thời (503, 500, 429) và chưa hết lượt thử lại
                if e.code in [500, 503, 429] and attempt < max_retries - 1:
                    print(f"Gemini API returned error {e.code}. Retrying in {backoff}s (Attempt {attempt + 1}/{max_retries})...")
                    time.sleep(backoff)
                    backoff *= 2
                else:
                    raise e

        if not response_data:
            raise RuntimeError("Không nhận được phản hồi từ Gemini API sau các lượt thử lại.")
            
        content_text = response_data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(content_text)
        
        return {
            "text": parsed.get("text", ""),
            "words": parsed.get("words", [])
        }

    def _get_mock_transcript(self) -> dict:
        return {
            "text": "Tôi... à... nghĩ là dự án này... ừm... rất là khả thi và tôi thì tự tin thực hiện nó.",
            "words": [
                {"word": "Tôi", "start": 0.0, "end": 0.5},
                {"word": "à", "start": 0.6, "end": 1.2},
                {"word": "nghĩ", "start": 1.5, "end": 2.0},
                {"word": "là", "start": 2.1, "end": 2.3},
                {"word": "dự", "start": 2.4, "end": 2.6},
                {"word": "án", "start": 2.7, "end": 3.0},
                {"word": "này", "start": 3.1, "end": 3.4},
                {"word": "ừm", "start": 3.5, "end": 4.5},
                {"word": "rất", "start": 4.8, "end": 5.2},
                {"word": "là", "start": 5.3, "end": 5.5},
                {"word": "khả", "start": 5.6, "end": 5.9},
                {"word": "thi", "start": 6.0, "end": 6.4},
                {"word": "và", "start": 6.5, "end": 6.8},
                {"word": "tôi", "start": 6.9, "end": 7.2},
                {"word": "thì", "start": 7.3, "end": 7.8},
                {"word": "tự", "start": 8.0, "end": 8.3},
                {"word": "tin", "start": 8.4, "end": 8.8},
                {"word": "thực", "start": 8.9, "end": 9.2},
                {"word": "hiện", "start": 9.3, "end": 9.6},
                {"word": "nó", "start": 9.7, "end": 10.0}
            ]
        }
