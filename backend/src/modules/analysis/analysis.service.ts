import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

@Injectable()
export class AnalysisService {
  private readonly logger = new Logger(AnalysisService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Gọi Python AI Service để phân tích file âm thanh
   */
  async callAiService(audioPath: string): Promise<any> {
    const aiServiceUrl = this.configService.get<string>('AI_SERVICE_URL', 'http://localhost:8000');
    this.logger.log(`Calling Python AI service at ${aiServiceUrl}/analyze for ${audioPath}`);
    
    try {
      const response = await axios.post(`${aiServiceUrl}/analyze`, {
        audio_path: audioPath,
      });
      return response.data;
    } catch (error) {
      this.logger.error(`Error calling AI service: ${error.message}`);
      let detailMsg = error.message;
      if (error.response) {
        this.logger.error(`AI service details: ${JSON.stringify(error.response.data)}`);
        if (error.response.data && error.response.data.detail) {
          detailMsg = error.response.data.detail;
        }
      }
      throw new Error(`AI processing failed: ${detailMsg}`);
    }
  }

  /**
   * Lấy Embedding từ OpenAI API
   */
  async getEmbedding(text: string): Promise<number[]> {
    const openAiKey = this.configService.get<string>('OPENAI_API_KEY');
    const geminiKey = this.configService.get<string>('GEMINI_API_KEY');

    // 1. Thử sử dụng OpenAI nếu có cấu hình
    if (openAiKey && !openAiKey.includes('yourkeyhere') && openAiKey !== '') {
      try {
        const response = await axios.post(
          'https://api.openai.com/v1/embeddings',
          {
            input: text,
            model: 'text-embedding-3-small',
          },
          {
            headers: {
              Authorization: `Bearer ${openAiKey}`,
              'Content-Type': 'application/json',
            },
          },
        );
        return response.data.data[0].embedding;
      } catch (error) {
        this.logger.warn(`OpenAI Embedding failed: ${error.message}. Tự động chuyển hướng (fallback) sang Gemini...`);
        // Nếu không cấu hình Gemini Key thì mới ném lỗi ngay
        if (!geminiKey || geminiKey.includes('yourkeyhere') || geminiKey === '') {
          throw new Error(`OpenAI Embedding failed: ${error.response ? JSON.stringify(error.response.data) : error.message}`);
        }
      }
    }

    // 2. Sử dụng Gemini nếu có key hợp lệ (hoặc làm fallback từ OpenAI)
    if (geminiKey && !geminiKey.includes('yourkeyhere') && geminiKey !== '') {
      try {
        const response = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent?key=${geminiKey}`,
          {
            model: 'models/gemini-embedding-2',
            content: {
              parts: [{ text }],
            },
            outputDimensionality: 1536
          },
        );
        return response.data.embedding.values;
      } catch (error) {
        this.logger.error(`Gemini Embedding failed: ${error.message}`);
        throw new Error(`Gemini Embedding failed: ${error.response ? JSON.stringify(error.response.data) : error.message}`);
      }
    }

    throw new Error('Chưa cấu hình API Key hợp lệ cho cả OpenAI và Gemini để sinh RAG embeddings trong backend/.env!');
  }

  /**
   * Tìm kiếm các tài liệu tham khảo tương đồng sử dụng pgvector
   */
  async findSimilarDocuments(embedding: number[], limit = 3): Promise<any[]> {
    try {
      // Chuyển mảng vector thành chuỗi định dạng "[v1, v2, ...]" cho pgvector
      const vectorString = `[${embedding.join(',')}]`;
      
      // Thực hiện truy vấn raw SQL tính Cosine Distance (<=>)
      const results = await this.prisma.$queryRawUnsafe<any[]>(
        `SELECT id, title, content, (embedding <=> $1::vector) as distance 
         FROM "ReferenceDocument" 
         ORDER BY distance ASC 
         LIMIT $2`,
        vectorString,
        limit,
      );
      
      return results;
    } catch (error) {
      this.logger.error(`pgvector similarity search failed: ${error.message}`);
      // Fallback: Nếu pgvector lỗi (chưa kích hoạt extension hoặc db trống), tìm kiếm text cơ bản
      this.logger.warn('Falling back to basic document retrieval.');
      return this.prisma.referenceDocument.findMany({
        take: limit,
      });
    }
  }

  /**
   * Đánh giá câu trả lời sử dụng RAG + LLM (chọn OpenAI hoặc Gemini)
   */
  async evaluateAnswer(
    questionText: string,
    transcript: string,
    similarDocs: any[],
  ): Promise<{ accuracyScore: number; feedback: string }> {
    const context = similarDocs.map(doc => `[Tài liệu: ${doc.title}]\n${doc.content}`).join('\n\n');
    
    const prompt = `
Bạn là một chuyên gia phỏng vấn tuyển dụng AI. Nhiệm vụ của bạn là đánh giá tính chính xác của câu trả lời của ứng viên đối với câu hỏi phỏng vấn dựa trên tài liệu tham khảo cung cấp.

[CÂU HỎI PHỎNG VẤN]
${questionText}

[CÂU TRẢ LỜI CỦA ỨNG VIÊN]
${transcript}

[TÀI LIỆU THAM KHẢO (KNOWLEDGE BASE)]
${context || "Không có tài liệu tham khảo nào được cung cấp."}

Hãy phân tích và chấm điểm:
1. Đánh giá xem câu trả lời của ứng viên có đúng trọng tâm, chính xác về mặt kiến thức so với tài liệu tham khảo hay không.
2. Cho điểm độ chính xác (accuracyScore) từ 0 đến 100.
3. Cung cấp phản hồi (feedback) chi tiết, mang tính xây dựng bằng tiếng Việt (nêu rõ điểm mạnh, điểm yếu và gợi ý cải thiện).

ĐỊNH DẠNG KẾT QUẢ TRẢ VỀ:
Hãy trả về DUY NHẤT một chuỗi JSON hợp lệ theo cấu trúc sau, không thêm bớt bất cứ chữ nào ngoài JSON:
{
  "accuracyScore": 85,
  "feedback": "Phản hồi chi tiết của bạn ở đây..."
}
`;

    const openAiKey = this.configService.get<string>('OPENAI_API_KEY');
    const geminiKey = this.configService.get<string>('GEMINI_API_KEY');

    if (openAiKey && !openAiKey.includes('yourkeyhere') && openAiKey !== '') {
      try {
        return await this.callOpenAiLlm(prompt);
      } catch (error) {
        this.logger.warn(`OpenAI LLM failed: ${error.message}. Tự động chuyển hướng (fallback) sang Gemini...`);
        if (!geminiKey || geminiKey.includes('yourkeyhere') || geminiKey === '') {
          throw error;
        }
      }
    }

    if (geminiKey && !geminiKey.includes('yourkeyhere') && geminiKey !== '') {
      return await this.callGeminiLlm(prompt);
    }

    throw new Error('Chưa cấu hình API Key hợp lệ cho cả OpenAI và Gemini để chấm điểm LLM!');
  }

  private async callOpenAiLlm(prompt: string): Promise<{ accuracyScore: number; feedback: string }> {
    try {
      const response = await axios.post(
        'https://api.openai.com/v1/chat/completions',
        {
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          response_format: { type: 'json_object' },
        },
        {
          headers: {
            Authorization: `Bearer ${this.configService.get('OPENAI_API_KEY')}`,
            'Content-Type': 'application/json',
          },
        },
      );

      const resultText = response.data.choices[0].message.content;
      const parsed = JSON.parse(resultText);
      return {
        accuracyScore: Number(parsed.accuracyScore || 0),
        feedback: parsed.feedback || '',
      };
    } catch (error) {
      this.logger.error(`OpenAI LLM call failed: ${error.message}`);
      throw new Error(`LLM evaluation failed: ${error.message}`);
    }
  }

  private async callGeminiLlm(prompt: string): Promise<{ accuracyScore: number; feedback: string }> {
    try {
      const apiKey = this.configService.get('GEMINI_API_KEY');
      const response = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${apiKey}`,
        {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
          },
        },
      );

      const resultText = response.data.candidates[0].content.parts[0].text;
      const parsed = JSON.parse(resultText);
      return {
        accuracyScore: Number(parsed.accuracyScore || 0),
        feedback: parsed.feedback || '',
      };
    } catch (error) {
      this.logger.error(`Gemini LLM call failed: ${error.message}`);
      throw new Error(`LLM evaluation failed: ${error.message}`);
    }
  }
}
