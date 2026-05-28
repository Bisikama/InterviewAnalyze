import { Module } from '@nestjs/common';
import { AnalysisService } from './analysis.service';
import { AudioAnalysisProcessor } from '../queue/audio-analysis.processor';

@Module({
  providers: [AnalysisService, AudioAnalysisProcessor],
  exports: [AnalysisService],
})
export class AnalysisModule {}
