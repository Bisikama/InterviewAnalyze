class ConfidenceEngine:
    def calculate_score(self, metrics: dict) -> float:
        """
        Tính điểm tự tin (0-100) dựa trên các chỉ số âm thanh trích xuất được.
        """
        duration = metrics.get("duration", 0.0)
        if duration <= 0:
            return 0.0

        speech_rate = metrics.get("speech_rate", 0.0)
        filler_count = metrics.get("filler_word_count", 0)
        pause_count = metrics.get("pause_count", 0)
        pitch_std = metrics.get("pitch_std", 0.0)
        pauses = metrics.get("pauses", [])

        # 1. Điểm Tốc độ nói (Speech Rate Score)
        # Tốc độ tối ưu của tiếng Việt là khoảng 1.8 đến 2.8 từ/giây.
        # Lý tưởng nhất là 2.2 từ/giây.
        ideal_rate = 2.2
        if speech_rate <= 0:
            speech_rate_score = 0.0
        else:
            diff = abs(speech_rate - ideal_rate)
            # Phạt 30 điểm cho mỗi đơn vị lệch khỏi mức lý tưởng
            speech_rate_score = max(0.0, 100.0 - (diff * 35.0))

        # 2. Điểm Từ vô nghĩa (Filler Word Score)
        # Tính số từ vô nghĩa mỗi phút
        fillers_per_minute = (filler_count / duration) * 60.0
        # Mức chấp nhận được là < 3 từ/phút. Phạt 5 điểm cho mỗi từ vượt quá.
        filler_penalty = max(0.0, (fillers_per_minute - 3.0) * 5.0)
        filler_score = max(0.0, 100.0 - filler_penalty)

        # 3. Điểm Khoảng nghỉ (Pause Score)
        # Tính tổng thời gian nghỉ giữa các từ
        total_pause_duration = sum(p["duration"] for p in pauses)
        pause_ratio = total_pause_duration / duration if duration > 0 else 0.0
        # Tỷ lệ nghỉ lý tưởng là 10% - 20% tổng thời lượng phỏng vấn.
        # Nếu nghỉ quá nhiều (> 25%), phạt nặng vì ngập ngừng.
        if pause_ratio <= 0.20:
            pause_score = 100.0
        else:
            pause_score = max(0.0, 100.0 - ((pause_ratio - 0.20) * 200.0))

        # 4. Điểm Cao độ biến thiên (Pitch Expressiveness Score)
        # Giọng đều đều (monotone, pitch_std thấp) hoặc giọng quá run/lên xuống thất thường (pitch_std cực cao)
        # Khoảng lệch chuẩn lý tưởng là từ 15 Hz đến 45 Hz.
        if pitch_std == 0.0:
            # Không phát hiện cao độ (ví dụ file im lặng hoàn toàn)
            pitch_score = 0.0
        elif 15.0 <= pitch_std <= 45.0:
            pitch_score = 100.0
        elif pitch_std < 15.0:
            # Quá đều, monotone
            pitch_score = max(50.0, 100.0 - (15.0 - pitch_std) * 3.0)
        else:
            # Biến động quá lớn, có thể do run rẩy hoặc không ổn định
            pitch_score = max(50.0, 100.0 - (pitch_std - 45.0) * 1.5)

        # 5. Điểm số tổng hợp (Weighted Average)
        # Trọng số: Tốc độ nói (30%), Từ vô nghĩa (30%), Khoảng nghỉ (20%), Cao độ (20%)
        weighted_score = (
            (speech_rate_score * 0.3) +
            (filler_score * 0.3) +
            (pause_score * 0.2) +
            (pitch_score * 0.2)
        )

        return round(float(weighted_score), 2)
