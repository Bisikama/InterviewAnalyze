import { Controller, Post, Get, Body, Param, UseInterceptors, UploadedFile, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InterviewsService } from './interviews.service';
import { diskStorage } from 'multer';
import * as path from 'path';
import * as fs from 'fs';

// Đảm bảo thư mục uploads/ tồn tại ở backend/
const uploadDir = './uploads';
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

@Controller('interviews')
export class InterviewsController {
  constructor(private readonly interviewsService: InterviewsService) {}

  @Post('questions')
  async createQuestion(@Body('questionText') questionText: string) {
    if (!questionText) {
      throw new BadRequestException('questionText là bắt buộc');
    }
    return this.interviewsService.createQuestion(questionText);
  }

  @Post('questions/:id/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: './uploads',
        filename: (req, file, cb) => {
          const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
          const ext = path.extname(file.originalname);
          cb(null, `${req.params.id}-${uniqueSuffix}${ext}`);
        },
      }),
      fileFilter: (req, file, cb) => {
        const allowedExtensions = ['.wav', '.mp3', '.m4a', '.webm'];
        const ext = path.extname(file.originalname).toLowerCase();
        if (!allowedExtensions.includes(ext)) {
          return cb(new BadRequestException('Chỉ chấp nhận file âm thanh (.wav, .mp3, .m4a, .webm)'), false);
        }
        cb(null, true);
      },
    }),
  )
  async uploadAudio(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Vui lòng cung cấp file âm thanh qua trường "file"');
    }
    return this.interviewsService.uploadAudioAndEnqueue(id, file.path);
  }

  @Get('questions/:id')
  async getQuestionDetails(@Param('id') id: string) {
    return this.interviewsService.getQuestionDetails(id);
  }

  @Post('reference-documents')
  async createReferenceDocument(
    @Body('title') title: string,
    @Body('content') content: string,
  ) {
    if (!title || !content) {
      throw new BadRequestException('title và content là bắt buộc');
    }
    return this.interviewsService.createReferenceDocument(title, content);
  }
}
