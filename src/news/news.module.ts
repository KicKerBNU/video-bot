import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/app-config.module';
import { StoreModule } from '../store/store.module';
import { NewsService } from './news.service';

@Module({
  imports: [AppConfigModule, StoreModule],
  providers: [NewsService],
  exports: [NewsService],
})
export class NewsModule {}
