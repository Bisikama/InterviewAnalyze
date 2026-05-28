import os
import re
import numpy as np
import librosa
import parselmouth

class FeatureExtractor:
    def __init__(self):
        # Danh sách từ vô nghĩa phổ biến trong tiếng Việt (filler words)
        self.filler_words = {"à", "ừ", "thì", "dạ", "ừm", "ờ", "nhỉ", "đấy", "kiểu", "như"}

    def clean_word(self, word: str) -> str:
        """
        Loại bỏ dấu câu và chuyển thành chữ thường để đối chiếu.
        """
        word = word.strip().lower()
        # Loại bỏ các ký tự dấu câu thông thường
        word = re.sub(r'[^\w\s]', '', word)
        return word

    def analyze_audio(self, audio_path: str, whisper_result: dict) -> dict:
        """
        Phân tích tệp âm thanh kết hợp kết quả Whisper để trích xuất các thuộc tính giọng nói.
        """
        if not os.path.exists(audio_path):
            raise FileNotFoundError(f"Audio file not found: {audio_path}")

        # 1. Đo độ dài bằng librosa (bọc try-except để không crash nếu file audio không đúng định dạng khi test)
        words = whisper_result.get("words", [])
        try:
            y, sr = librosa.load(audio_path, sr=None)
            duration = librosa.get_duration(y=y, sr=sr)
        except Exception as e:
            print(f"Error loading audio with librosa: {e}")
            # Giả định độ dài dựa trên số lượng từ nếu load lỗi (tránh chia cho 0)
            duration = max(1.0, len(words) * 0.5)
        
        # 2. Phân tích cao độ (Pitch) bằng Parselmouth (chạy CPU)
        try:
            snd = parselmouth.Sound(audio_path)
            pitch = snd.to_pitch()
            pitch_values = pitch.selected_array['frequency']
            # Chỉ lấy các điểm có cao độ thực tế (vocalized frequency > 0)
            voiced_pitches = pitch_values[pitch_values > 0]
            
            pitch_mean = float(np.mean(voiced_pitches)) if len(voiced_pitches) > 0 else 0.0
            pitch_std = float(np.std(voiced_pitches)) if len(voiced_pitches) > 0 else 0.0
        except Exception as e:
            print(f"Error calculating pitch with Parselmouth: {e}")
            pitch_mean = 0.0
            pitch_std = 0.0

        # 3. Phân tích transcript từ Whisper để tìm từ vô nghĩa và khoảng nghỉ
        words = whisper_result.get("words", [])
        
        filler_count = 0
        pauses = []
        
        for i, w in enumerate(words):
            cleaned = self.clean_word(w["word"])
            if cleaned in self.filler_words:
                filler_count += 1
            
            # Tính khoảng nghỉ (pause) giữa từ hiện tại và từ tiếp theo
            if i < len(words) - 1:
                current_end = w["end"]
                next_start = words[i+1]["start"]
                pause_duration = next_start - current_end
                
                # Khoảng nghỉ dài hơn 0.5 giây được coi là 1 pause
                if pause_duration >= 0.5:
                    pauses.append({
                        "after_word": w["word"],
                        "start": current_end,
                        "end": next_start,
                        "duration": pause_duration
                    })

        pause_count = len(pauses)
        
        # Tốc độ nói: trong tiếng Việt, mỗi từ là một âm tiết (syllable).
        # Speech Rate = số từ thực tế (trừ từ vô nghĩa) / tổng thời gian nói (hoặc tổng thời lượng)
        meaningful_word_count = len(words) - filler_count
        speech_rate = (meaningful_word_count / duration) if duration > 0 else 0.0

        # Trả về kết quả phân tích
        return {
            "duration": float(duration),
            "pitch_mean": pitch_mean,
            "pitch_std": pitch_std,
            "speech_rate": float(speech_rate),
            "pause_count": pause_count,
            "filler_word_count": filler_count,
            "pauses": pauses
        }
