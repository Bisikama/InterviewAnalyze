import { Module } from '@nestjs/common';
import { InterviewsController } from './interviews.controller';
import { InterviewsService } from './interviews.service';
import { QueueModule } from '../queue/queue.module';
import { AnalysisModule } from '../analysis/analysis.module';

@Module({
  imports: [QueueModule, AnalysisModule],
  controllers: [InterviewsController],
  providers: [InterviewsService],
})
export class InterviewsModule {}
