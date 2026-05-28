/**
 * SCRIPT KIỂM THỬ HỆ THỐNG VỚI FILE GHI ÂM THỰC TẾ
 * 
 * Hướng dẫn sử dụng:
 * 1. Chuẩn bị 1 file âm thanh thực tế (ví dụ: ghingam.wav hoặc voice.mp3) có tiếng nói rõ ràng.
 * 2. Chạy lệnh:
 *    node test_real_audio.js "<ĐƯỜNG_DẪN_FILE_CỦA_BẠN>"
 * 
 * Ví dụ:
 *    node test_real_audio.js "D:/Downloads/test_interview.wav"
 */

const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');

const BACKEND_URL = 'http://localhost:3000/interviews';

// Lấy đường dẫn file âm thanh truyền vào từ dòng lệnh
const audioFilePathInput = process.argv[2];

if (!audioFilePathInput) {
  console.error('\n❌ LỖI: Vui lòng truyền đường dẫn file âm thanh thực tế vào câu lệnh.');
  console.error('Ví dụ: node test_real_audio.js "D:/Downloads/ghingam.wav"\n');
  process.exit(1);
}

const absoluteAudioPath = path.resolve(audioFilePathInput);

if (!fs.existsSync(absoluteAudioPath)) {
  console.error(`\n❌ LỖI: Không tìm thấy file âm thanh tại đường dẫn: ${absoluteAudioPath}`);
  console.error('Vui lòng kiểm tra lại đường dẫn.\n');
  process.exit(1);
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTest() {
  console.log('=== BẮT ĐẦU KIỂM THỬ HỆ THỐNG VỚI GIỌNG NÓI THỰC TẾ ===');
  console.log(`- File âm thanh sử dụng: ${absoluteAudioPath}\n`);

  try {
    // 1. Tạo câu hỏi mới
    console.log('1. Đang tạo câu hỏi phỏng vấn...');
    const questionText = 'Bạn hiểu lập trình hướng đối tượng (OOP) là gì và hãy nêu bốn tính chất cơ bản của nó.';
    const createRes = await axios.post(`${BACKEND_URL}/questions`, {
      questionText
    });
    const questionId = createRes.data.id;
    console.log(`=> Đã tạo câu hỏi thành công. ID: ${questionId}`);

    // 2. Tải lên file âm thanh thực tế
    console.log('2. Đang tải lên file âm thanh thực tế...');
    const form = new FormData();
    form.append('file', fs.createReadStream(absoluteAudioPath));

    const uploadRes = await axios.post(`${BACKEND_URL}/questions/${questionId}/upload`, form, {
      headers: form.getHeaders()
    });
    console.log('=> Response upload:', uploadRes.data.message);

    // 3. Polling trạng thái xử lý từ Queue
    console.log('3. Đang chờ hàng đợi phân tích (có thể mất vài giây tùy độ dài file)...');
    let attempts = 0;
    const maxAttempts = 60; // Tối đa 60 giây cho file thực tế
    let completed = false;

    while (attempts < maxAttempts) {
      const statusRes = await axios.get(`${BACKEND_URL}/questions/${questionId}`);
      const data = statusRes.data;
      
      console.log(`[Giây thứ ${attempts}] Trạng thái: ${data.status}`);
      
      if (data.status === 'COMPLETED') {
        console.log('\n==================================================');
        console.log('🎉 PHÂN TÍCH THÀNH CÔNG!');
        console.log('==================================================');
        console.log(`- Transcript nhận dạng được: \n  "${data.transcript}"\n`);
        console.log(`- Điểm chính xác nội dung (RAG + LLM): ${data.accuracyScore}/100`);
        console.log(`- Nhận xét chi tiết từ AI: \n  ${data.feedback}\n`);
        
        if (data.voiceAnalysis) {
          console.log('📊 Kết quả phân tích giọng nói (AI Service):');
          console.log(`  + Điểm tự tin: ${data.voiceAnalysis.confidenceScore}/100`);
          console.log(`  + Tốc độ nói: ${data.voiceAnalysis.speechRate.toFixed(2)} từ/giây`);
          console.log(`  + Số từ vô nghĩa ("à", "ừ", "thì",...): ${data.voiceAnalysis.fillerWordCount}`);
          console.log(`  + Số khoảng nghỉ dài (>= 0.5s): ${data.voiceAnalysis.pauseCount}`);
          console.log(`  + Cao độ trung bình: ${data.voiceAnalysis.pitchMean.toFixed(1)} Hz`);
          console.log(`  + Độ biến thiên cao độ (Pitch Std): ${data.voiceAnalysis.pitchStd.toFixed(1)} Hz`);
        }
        completed = true;
        break;
      } else if (data.status === 'FAILED') {
        console.error('=> Xử lý thất bại! Chi tiết lỗi:', data.feedback);
        break;
      }

      await sleep(1000);
      attempts++;
    }

    if (!completed && attempts >= maxAttempts) {
      console.log('=> Hết thời gian chờ (Timeout).');
    }

  } catch (error) {
    console.error('Đã xảy ra lỗi:', error.message);
    if (error.response) {
      console.error('Chi tiết:', error.response.data);
    }
  }
}

runTest();
