import os
import json
import urllib.request
from dotenv import load_dotenv

# Load env variables from .env
load_dotenv()

gemini_key = os.getenv("GEMINI_API_KEY")
openai_key = os.getenv("OPENAI_API_KEY")

print("=== KIỂM TRA BIẾN MÔI TRƯỜNG PYTHON (ai-service/.env) ===")
print(f"GEMINI_API_KEY: {gemini_key[:8]}... (độ dài {len(gemini_key)})" if gemini_key else "GEMINI_API_KEY: Chưa cấu hình / Không tìm thấy")
print(f"OPENAI_API_KEY: {openai_key[:8]}... (độ dài {len(openai_key)})" if openai_key else "OPENAI_API_KEY: Chưa cấu hình / Không tìm thấy")
print("======================================================\n")

def test_gemini():
    if not gemini_key or "yourkeyhere" in gemini_key or gemini_key == "":
        print("⚠️ GEMINI: Chưa cấu hình khóa hợp lệ trong ai-service/.env")
        return
        
    print("🔄 Đang gửi request test tới Gemini API...")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={gemini_key}"
    
    payload = {
        "contents": [{
            "parts": [{
                "text": "Hãy trả lời duy nhất câu sau bằng tiếng Việt: 'Kết nối Python tới Gemini thành công!'"
            }]
        }]
    }
    
    try:
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST"
        )
        
        with urllib.request.urlopen(req) as res:
            response_data = json.loads(res.read().decode("utf-8"))
            
        reply = response_data["candidates"][0]["content"]["parts"][0]["text"].strip()
        print(f"✅ GEMINI: Kết nối thành công! AI phản hồi: '{reply}'")
    except Exception as e:
        print(f"❌ GEMINI: Kết nối thất bại. Lỗi: {e}")

if __name__ == "__main__":
    test_gemini()
