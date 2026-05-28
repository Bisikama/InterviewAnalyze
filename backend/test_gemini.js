/**
 * SCRIPT KIỂM TRA PHẢN HỒI TRỰC TIẾP CỦA GEMINI VÀ OPENAI API (NODE.JS)
 * 
 * Hướng dẫn chạy:
 *   cd backend
 *   node test_gemini.js
 */

const axios = require('axios');
const dotenv = require('dotenv');
const path = require('path');

// Tải cấu hình từ file .env
dotenv.config({ path: path.join(__dirname, '.env') });

const geminiKey = process.env.GEMINI_API_KEY;
const openAiKey = process.env.OPENAI_API_KEY;

console.log('=== KIỂM TRA CẤU HÌNH API KEYS ===');
console.log(`- GEMINI_API_KEY: ${geminiKey ? `Đã cấu hình (${geminiKey.substring(0, 8)}...)` : 'Chưa cấu hình'}`);
console.log(`- OPENAI_API_KEY: ${openAiKey ? `Đã cấu hình (${openAiKey.substring(0, 8)}...)` : 'Chưa cấu hình'}\n`);

async function testGemini() {
  if (!geminiKey || geminiKey === '' || geminiKey.includes('yourkeyhere')) {
    console.log('⚠️ GEMINI: Chưa cấu hình khóa hợp lệ trong backend/.env');
    return;
  }

  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  
  for (const model of models) {
    console.log(`🔄 Đang kiểm thử kết nối tới Gemini API với model: ${model}...`);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
    
    try {
      const response = await axios.post(url, {
        contents: [{ parts: [{ text: 'Hãy trả lời: "Kết nối thành công!"' }] }]
      });
      
      const reply = response.data.candidates[0].content.parts[0].text.trim();
      console.log(`✅ GEMINI (${model}): Kết nối thành công! AI trả lời: "${reply}"`);
      return; // Dừng lại sau khi tìm thấy model chạy được
    } catch (error) {
      console.error(`❌ GEMINI (${model}): Thất bại.`);
      if (error.response) {
        console.error(`   Status: ${error.response.status} - ${error.response.data.error?.message}`);
      } else {
        console.error('   Lỗi:', error.message);
      }
    }
  }
}

async function testOpenAi() {
  if (!openAiKey || openAiKey === '' || openAiKey.includes('yourkeyhere')) {
    console.log('⚠️ OPENAI: Chưa cấu hình khóa hợp lệ (đang sử dụng giá trị mặc định)');
    return;
  }

  console.log('🔄 Đang kiểm thử kết nối tới OpenAI API...');
  
  try {
    const response = await axios.post(
      'https://api.openai.com/v1/chat/completions',
      {
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'Hãy trả lời: "Kết nối thành công tới OpenAI!"' }],
        temperature: 0.3
      },
      {
        headers: {
          Authorization: `Bearer ${openAiKey}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    const reply = response.data.choices[0].message.content.trim();
    console.log(`✅ OPENAI: Kết nối thành công! AI trả lời: "${reply}"`);
  } catch (error) {
    console.error('❌ OPENAI: Lỗi kết nối API!');
    if (error.response) {
      console.error('Chi tiết lỗi:', JSON.stringify(error.response.data));
    } else {
      console.error('Chi tiết lỗi:', error.message);
    }
  }
}

async function run() {
  await testGemini();
  console.log('--------------------------------------------------');
  await testOpenAi();
}

run();
