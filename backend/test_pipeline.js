/**
 * CHƯƠNG TRÌNH KIỂM THỬ PIPELINE AI INTERVIEW (E2E TEST)
 * 
 * Hướng dẫn chạy kiểm thử:
 * 1. Khởi động Docker (PostgreSQL pgvector & Redis):
 *    docker compose up -d
 * 
 * 2. Thiết lập Database & Seed:
 *    cd backend
 *    npx prisma migrate dev --name init
 *    npx prisma db seed
 * 
 * 3. Khởi động các Service:
 *    - Python AI: (trong thư mục ai-service) python app/main.py
 *    - NestJS Backend: (trong thư mục backend) npm run start:dev
 * 
 * 4. Chạy kiểm thử:
 *    (trong thư mục backend) node test_pipeline.js
 */

const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');

const BACKEND_URL = 'http://localhost:3000/interviews';

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createMockWav() {
  const sampleRate = 8000;
  const numChannels = 1;
  const bitsPerSample = 8;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const duration = 1.5; // 1.5 giây im lặng
  const dataSize = Math.floor(sampleRate * duration);
  const bufferSize = 44 + dataSize;
  const buffer = Buffer.alloc(bufferSize);

  // 1. RIFF Header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);

  // 2. fmt Subchunk
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);

  // 3. data Subchunk
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  // 4. Điền dữ liệu im lặng (128 là giá trị trung hòa cho 8-bit PCM)
  buffer.fill(128, 44);

  return buffer;
}

async function runTest() {
  console.log('=== BẮT ĐẦU KIỂM THỬ PIPELINE AI INTERVIEW ===\n');

  try {
    // 1. Tạo một câu hỏi phỏng vấn mới
    console.log('1. Đang tạo câu hỏi mới...');
    const questionText = 'Bạn hiểu lập trình hướng đối tượng (OOP) là gì và hãy nêu bốn tính chất cơ bản của nó.';
    const createRes = await axios.post(`${BACKEND_URL}/questions`, {
      questionText
    });
    const questionId = createRes.data.id;
    console.log(`=> Đã tạo câu hỏi thành công. ID: ${questionId}`);

    // 2. Chuẩn bị file âm thanh để upload
    // Luôn ghi đè file âm thanh giả lập chuẩn WAV để đảm bảo không bị lỗi định dạng từ lần chạy trước
    const audioPath = path.join(__dirname, 'mock_voice.wav');
    console.log('2. Tạo file âm thanh giả lập (mock_voice.wav) chuẩn WAV để test...');
    fs.writeFileSync(audioPath, createMockWav());

    // 3. Upload file âm thanh
    console.log('3. Đang tải lên file âm thanh lên Backend...');
    const form = new FormData();
    form.append('file', fs.createReadStream(audioPath));

    const uploadRes = await axios.post(`${BACKEND_URL}/questions/${questionId}/upload`, form, {
      headers: form.getHeaders()
    });
    console.log('=> Response upload:', uploadRes.data.message);

    // 4. Polling trạng thái cho đến khi hoàn thành phân tích
    console.log('4. Bắt đầu tracking tiến trình xử lý từ Queue...');
    let attempts = 0;
    const maxAttempts = 30; // 30 giây
    let completed = false;

    while (attempts < maxAttempts) {
      const statusRes = await axios.get(`${BACKEND_URL}/questions/${questionId}`);
      const data = statusRes.data;
      
      console.log(`[Giây thứ ${attempts}] Trạng thái hiện tại: ${data.status}`);
      
      if (data.status === 'COMPLETED') {
        console.log('\n=== KẾT QUẢ PHÂN TÍCH THÀNH CÔNG ===');
        console.log(`- Transcript: "${data.transcript}"`);
        console.log(`- Điểm chính xác nội dung (RAG + LLM): ${data.accuracyScore}/100`);
        console.log(`- Phản hồi/Feedback: ${data.feedback}`);
        if (data.voiceAnalysis) {
          console.log('\n- Phân tích giọng nói (AI Service):');
          console.log(`  + Điểm tự tin: ${data.voiceAnalysis.confidenceScore}/100`);
          console.log(`  + Tốc độ nói: ${data.voiceAnalysis.speechRate.toFixed(2)} từ/giây`);
          console.log(`  + Số lượng từ vô nghĩa (à, ừ, thì): ${data.voiceAnalysis.fillerWordCount}`);
          console.log(`  + Số khoảng nghỉ dài: ${data.voiceAnalysis.pauseCount}`);
          console.log(`  + Cao độ trung bình: ${data.voiceAnalysis.pitchMean.toFixed(1)} Hz`);
          console.log(`  + Độ biến thiên cao độ: ${data.voiceAnalysis.pitchStd.toFixed(1)} Hz`);
        }
        completed = true;
        break;
      } else if (data.status === 'FAILED') {
        console.error('=> Quy trình xử lý thất bại! Chi tiết lỗi:', data.feedback);
        break;
      }

      await sleep(1000);
      attempts++;
    }

    if (!completed && attempts >= maxAttempts) {
      console.log('=> Hết thời gian chờ (Timeout). Hãy kiểm tra lại Redis, BullMQ hoặc FastAPI log.');
    }

  } catch (error) {
    console.error('Đã xảy ra lỗi khi chạy test:', error.message);
    if (error.response) {
      console.error('Response error:', error.response.data);
    }
  }
}

runTest();
