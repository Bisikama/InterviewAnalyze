import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import axios from 'axios';
import * as dotenv from 'dotenv';

dotenv.config();
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function getEmbedding(text: string): Promise<number[]> {
  const openAiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  // 1. Thử sử dụng OpenAI nếu có key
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
      console.warn(`OpenAI Embedding failed in seed: ${error.message}. Fallback to Gemini...`);
    }
  }

  // 2. Thử sử dụng Gemini nếu có key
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
      console.error(`Gemini Embedding failed in seed: ${error.message}`);
    }
  }

  console.log(`No valid API Keys. Seeding mock vector for text: "${text.substring(0, 30)}..."`);
  return Array(1536).fill(0).map(() => Math.random() - 0.5);
}

async function main() {
  console.log('Seeding reference documents...');

  // Xóa dữ liệu cũ
  try {
    await prisma.referenceDocument.deleteMany({});
  } catch (e) {
    // Có thể bảng chưa được tạo, bỏ qua
  }

  const sampleDocs = [
    {
      title: 'Giới thiệu bản thân ấn tượng',
      content: 'Một câu trả lời giới thiệu bản thân tốt cần có 3 phần chính: 1. Quá khứ: Tóm tắt kinh nghiệm làm việc và học vấn nổi bật. 2. Hiện tại: Nêu rõ vai trò hiện tại và những thế mạnh chuyên môn cốt lõi. 3. Tương lai: Lý do tại sao ứng tuyển vào vị trí này và mục tiêu nghề nghiệp ngắn hạn. Tránh nói lan man về thông tin cá nhân không liên quan đến công việc.',
    },
    {
      title: 'Xử lý mâu thuẫn trong nhóm (Phương pháp STAR)',
      content: 'Để trả lời câu hỏi về mâu thuẫn nhóm, cần sử dụng cấu trúc STAR: 1. Situation (Tình huống): Mô tả mâu thuẫn phát sinh một cách khách quan. 2. Task (Nhiệm vụ): Vai trò của bạn trong việc giải quyết. 3. Action (Hành động): Bạn đã lắng nghe, thảo luận riêng hay đề xuất giải pháp trung lập ra sao. 4. Result (Kết quả): Bài học rút ra và mối quan hệ nhóm được cải thiện như thế nào.',
    },
    {
      title: 'Định nghĩa Lập trình hướng đối tượng (OOP)',
      content: 'Lập trình hướng đối tượng (OOP) là một phương pháp luận lập trình dựa trên khái niệm về "đối tượng", chứa dữ liệu dưới dạng các trường (attributes) và mã nguồn dưới dạng các phương thức (methods). Bốn tính chất cơ bản của OOP gồm: 1. Tính đóng gói (Encapsulation): Che giấu thông tin chi tiết. 2. Tính kế thừa (Inheritance): Tái sử dụng mã nguồn. 3. Tính đa hình (Polymorphism): Một hành động có thể được thực hiện theo nhiều cách. 4. Tính trừu tượng (Abstraction): Tập trung vào tính năng cốt lõi, ẩn đi phần xử lý phức tạp.',
    },
  ];

  for (const doc of sampleDocs) {
    const embedding = await getEmbedding(doc.content);
    const vectorString = `[${embedding.join(',')}]`;

    // Sử dụng raw query để chèn vector vào trường Unsupported("vector(1536)")
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ReferenceDocument" (id, title, content, embedding, "createdAt")
       VALUES (gen_random_uuid(), $1, $2, $3::vector, now())`,
      doc.title,
      doc.content,
      vectorString,
    );
    console.log(`Inserted document: "${doc.title}"`);
  }

  console.log('Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
