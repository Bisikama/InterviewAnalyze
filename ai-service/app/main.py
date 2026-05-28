import os
import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from dotenv import load_dotenv

# Import services
from app.services.whisper_service import WhisperService
from app.services.feature_extractor import FeatureExtractor
from app.services.confidence_engine import ConfidenceEngine

load_dotenv()

app = FastAPI(
    title="AI Interview Audio Analytics Service",
    description="Python service to extract speech features, detect filler words/pauses, and compute confidence score.",
    version="1.0.0"
)

# Initialize service instances
whisper_service = WhisperService()
feature_extractor = FeatureExtractor()
confidence_engine = ConfidenceEngine()

class AnalyzeRequest(BaseModel):
    audio_path: str

@app.post("/analyze")
async def analyze_audio(payload: AnalyzeRequest):
    """
    Endpoint nhận file path âm thanh, thực hiện transcription và phân tích độ tự tin.
    """
    audio_path = payload.audio_path
    
    # Kiểm tra sự tồn tại của file âm thanh
    if not os.path.exists(audio_path):
        raise HTTPException(
            status_code=404, 
            detail=f"Audio file not found at: {audio_path}. Vui lòng kiểm tra đường dẫn chính xác."
        )

    try:
        # Bước 1: Speech to Text với Whisper
        print(f"Starting Whisper transcription for: {audio_path}")
        whisper_result = whisper_service.transcribe(audio_path)
        transcript = whisper_result.get("text", "")
        
        # Bước 2: Trích xuất các đặc trưng âm thanh bằng Parselmouth + Librosa
        print(f"Starting audio feature extraction...")
        features = feature_extractor.analyze_audio(audio_path, whisper_result)
        
        # Bước 3: Tính toán điểm tự tin
        print(f"Calculating confidence score...")
        confidence_score = confidence_engine.calculate_score(features)
        
        # Trả về kết quả tổng hợp
        return {
            "success": True,
            "transcript": transcript,
            "confidence_score": confidence_score,
            "metrics": {
                "duration": features["duration"],
                "speech_rate": features["speech_rate"],
                "pause_count": features["pause_count"],
                "filler_word_count": features["filler_word_count"],
                "pitch_mean": features["pitch_mean"],
                "pitch_std": features["pitch_std"]
            },
            "pauses": features["pauses"]
        }
        
    except Exception as e:
        import traceback
        tb = traceback.format_exc()
        print(f"Error during audio analysis:\n{tb}")
        raise HTTPException(
            status_code=500,
            detail=f"Internal Server Error: {str(e)}\nTraceback:\n{tb}"
        )

@app.get("/health")
async def health_check():
    return {
        "status": "healthy", 
        "openai_key_configured": whisper_service.client is not None,
        "gemini_key_configured": whisper_service.gemini_key is not None and whisper_service.gemini_key != "" and "yourkeyhere" not in whisper_service.gemini_key
    }

if __name__ == "__main__":
    port = int(os.getenv("PORT", 8000))
    host = os.getenv("HOST", "0.0.0.0")
    uvicorn.run(app, host=host, port=port)
