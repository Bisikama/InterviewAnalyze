import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import * as path from 'path';
import { AnalysisService } from '../analysis/analysis.service';

@Injectable()
export class InterviewsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('audio-analysis') private readonly audioAnalysisQueue: Queue,
    private readonly analysisService: AnalysisService,
  ) {}

  /**
   * Tạo câu hỏi mới
   */
  async createQuestion(questionText: string) {
    return this.prisma.interviewQuestion.create({
      data: {
        questionText,
        status: 'PENDING',
      },
    });
  }

  /**
   * Nhận file audio đã tải lên và đẩy job phân tích vào BullMQ
   */
  async uploadAudioAndEnqueue(questionId: string, filePath: string) {
    const question = await this.prisma.interviewQuestion.findUnique({
      where: { id: questionId },
    });

    if (!question) {
      throw new NotFoundException(`Không tìm thấy câu hỏi với ID: ${questionId}`);
    }

    // Lấy đường dẫn tuyệt đối của file âm thanh để Python AI Service có thể đọc trực tiếp
    const absolutePath = path.resolve(filePath);

    // Cập nhật thông tin file âm thanh vào DB
    await this.prisma.interviewQuestion.update({
      where: { id: questionId },
      data: {
        audioPath: absolutePath,
        status: 'PENDING',
      },
    });

    // Thêm job vào queue BullMQ
    const job = await this.audioAnalysisQueue.add('analyze', {
      questionId,
      audioPath: absolutePath,
    });

    return {
      message: 'Tải lên âm thanh thành công. Tiến trình phân tích đã được đưa vào hàng đợi.',
      jobId: job.id,
      questionId,
      status: 'PENDING',
    };
  }

  /**
   * Lấy thông tin chi tiết và kết quả phân tích của câu hỏi
   */
  async getQuestionDetails(questionId: string) {
    const question = await this.prisma.interviewQuestion.findUnique({
      where: { id: questionId },
      include: {
        voiceAnalysis: true,
      },
    });

    if (!question) {
      throw new NotFoundException(`Không tìm thấy câu hỏi với ID: ${questionId}`);
    }

    return question;
  }

  /**
   * Thêm tài liệu tham khảo mới, tạo vector embedding và lưu vào pgvector
   */
  async createReferenceDocument(title: string, content: string) {
    // 1. Tạo embedding từ OpenAI (hoặc mock nếu không có key)
    const embedding = await this.analysisService.getEmbedding(content);
    const vectorString = `[${embedding.join(',')}]`;

    // 2. Chèn trực tiếp vào database sử dụng executeRawUnsafe để khớp với trường vector của pgvector
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO "ReferenceDocument" (id, title, content, embedding, "createdAt")
       VALUES (gen_random_uuid(), $1, $2, $3::vector, now())`,
      title,
      content,
      vectorString,
    );

    return {
      success: true,
      title,
      message: 'Đã thêm tài liệu tham khảo và sinh vector embedding thành công.',
    };
  }
}
