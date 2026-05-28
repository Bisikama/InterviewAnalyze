const axios = require('axios');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '.env') });
const geminiKey = process.env.GEMINI_API_KEY;

async function run() {
  console.log('Gemini API Key:', geminiKey ? geminiKey.substring(0, 8) + '...' : 'None');

  // Test embedding with gemini-embedding-2 (correct payload structure)
  try {
    console.log('\n=== TESTING gemini-embedding-2 ===');
    const res = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent?key=${geminiKey}`,
      {
        model: 'models/gemini-embedding-2',
        content: { parts: [{ text: 'hello' }] },
        outputDimensionality: 1536
      }
    );
    console.log('gemini-embedding-2 Success:', res.data.embedding.values.slice(0, 5), 'length:', res.data.embedding.values.length);
  } catch (error) {
    console.error('gemini-embedding-2 Failed:', error.response ? JSON.stringify(error.response.data) : error.message);
  }
}

run();
