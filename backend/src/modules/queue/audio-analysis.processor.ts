import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AnalysisService } from '../analysis/analysis.service';

@Processor('audio-analysis')
@Injectable()
export class AudioAnalysisProcessor extends WorkerHost {
  private readonly logger = new Logger(AudioAnalysisProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly analysisService: AnalysisService,
  ) {
    super();
  }

  async process(job: Job<any, any, string>): Promise<any> {
    const { questionId, audioPath } = job.data;
    this.logger.log(`Processing job ${job.id} for question ${questionId}`);

    // Cập nhật trạng thái câu hỏi thành PROCESSING
    await this.prisma.interviewQuestion.update({
      where: { id: questionId },
      data: { status: 'PROCESSING' },
    });

    try {
      // 1. Gọi FastAPI (Python) để phân tích giọng nói và text
      const aiResult = await this.analysisService.callAiService(audioPath);
      const { transcript, confidence_score, metrics } = aiResult;

      // 2. Lưu kết quả phân tích giọng nói vào DB
      await this.prisma.voiceAnalysis.upsert({
        where: { questionId },
        update: {
          confidenceScore: confidence_score,
          speechRate: metrics.speech_rate,
          pauseCount: metrics.pause_count,
          fillerWordCount: metrics.filler_word_count,
          pitchMean: metrics.pitch_mean,
          pitchStd: metrics.pitch_std,
        },
        create: {
          questionId,
          confidenceScore: confidence_score,
          speechRate: metrics.speech_rate,
          pauseCount: metrics.pause_count,
          fillerWordCount: metrics.filler_word_count,
          pitchMean: metrics.pitch_mean,
          pitchStd: metrics.pitch_std,
        },
      });

      // 3. Đọc lại câu hỏi từ DB để thực hiện RAG
      const question = await this.prisma.interviewQuestion.findUnique({
        where: { id: questionId },
      });

      if (!question) {
        throw new Error(`Interview question with ID ${questionId} not found`);
      }

      // Tạo embedding cho câu trả lời (transcript)
      const embedding = await this.analysisService.getEmbedding(transcript);

      // Tìm kiếm tài liệu mẫu tương đồng (RAG) qua pgvector
      const similarDocs = await this.analysisService.findSimilarDocuments(embedding);

      // 4. Gọi LLM so sánh câu trả lời với tài liệu tham khảo để chấm điểm
      const evaluation = await this.analysisService.evaluateAnswer(
        question.questionText,
        transcript,
        similarDocs,
      );

      // 5. Cập nhật kết quả cuối cùng
      await this.prisma.interviewQuestion.update({
        where: { id: questionId },
        data: {
          transcript,
          status: 'COMPLETED',
          accuracyScore: evaluation.accuracyScore,
          feedback: evaluation.feedback,
        },
      });

      this.logger.log(`Successfully completed job ${job.id} for question ${questionId}`);
      return { success: true };
    } catch (error) {
      this.logger.error(`Error processing job ${job.id}: ${error.message}`);
      
      // Đánh dấu lỗi nếu có sự cố xảy ra
      await this.prisma.interviewQuestion.update({
        where: { id: questionId },
        data: { 
          status: 'FAILED', 
          feedback: `Xử lý thất bại: ${error.message}` 
        },
      });
      
      throw error;
    }
  }
}
