import { Injectable, Logger } from '@nestjs/common';
import { join } from 'path';
import { AppConfigService } from '../config/app-config.service';
import { getLocalTimeZone, toLocalDayId } from '../common/local-timezone';
import { PipelineRunResult, PublishResult, TtsResult } from '../common/types';
import { NewsService } from '../news/news.service';
import { StoreService } from '../store/store.service';
import { TtsService } from '../tts/tts.service';
import { VideoService } from '../video/video.service';
import { truncateScriptForShortForm } from '../video/caption-utils';
import { toSpeakableText } from '../tts/speakable-text';
import { TwitterPublisherService } from '../publishers/twitter.service';
import { TikTokPublisherService } from '../publishers/tiktok.service';
import { ResendEmailService } from '../publishers/resend-email.service';
import { ThreadsImageService } from '../publishers/threads-image.service';
import { YoutubeThumbnailService } from '../publishers/youtube-thumbnail.service';

@Injectable()
export class DailyPipelineService {
  private readonly logger = new Logger(DailyPipelineService.name);
  private running = false;

  constructor(
    private readonly appConfig: AppConfigService,
    private readonly newsService: NewsService,
    private readonly store: StoreService,
    private readonly tts: TtsService,
    private readonly video: VideoService,
    private readonly twitter: TwitterPublisherService,
    private readonly tiktok: TikTokPublisherService,
    private readonly resendEmail: ResendEmailService,
    private readonly threadsImage: ThreadsImageService,
    private readonly youtubeThumbnail: YoutubeThumbnailService,
  ) {}

  async run(): Promise<PipelineRunResult> {
    if (this.running) {
      return {
        status: 'skipped',
        message: 'Pipeline already running',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      };
    }

    this.running = true;
    const startedAt = new Date().toISOString();

    try {
      const script = await this.newsService.fetchNextUnpublished((id) =>
        this.store.isPosted(id),
      );

      if (!script) {
        const result: PipelineRunResult = {
          status: 'skipped',
          message: 'No unpublished news scripts found',
          startedAt,
          finishedAt: new Date().toISOString(),
        };
        this.store.saveRun(result);
        return result;
      }

      this.logger.log(`Processing news ${script.id}: ${script.title}`);

      const bodyText = truncateScriptForShortForm(
        [script.hook, script.body].filter(Boolean).join('. '),
      );
      // Expand $100M / 5.5 / dates so XTTS (and Kokoro) don't garble them.
      const spokenText = toSpeakableText(
        `${bodyText} ${this.appConfig.closingLine}`.replace(/\s+/g, ' ').trim(),
      );

      // Track 1: default voice → video.mp4 (emailed as video-edge.mp4).
      // Edge first; if Microsoft blocks it, Kokoro-82M — never the clone.
      const edgeTts = await this.tts.synthesize(spokenText, script.id, {
        forceProvider: 'edge',
        audioFileName: 'narration.mp3',
      });
      if (edgeTts.provider !== 'edge') {
        this.logger.warn(
          `Default-voice track using ${edgeTts.provider} (${edgeTts.fallbackReason ?? 'Edge unavailable'})`,
        );
      }
      const videoPath = await this.video.render({
        script,
        audioPath: edgeTts.audioPath,
        durationMs: edgeTts.durationMs,
        words: edgeTts.words,
        fileName: 'video.mp4',
        forceReuseImages: true,
      });

      // Track 2: local clone → video-clone.mp4 (always separate).
      let cloneVideoPath: string | undefined;
      let cloneTts: TtsResult | undefined;
      let cloneError: string | undefined;
      const localHealth = await this.tts.getLocalHealth();
      if (localHealth?.reachable && localHealth.voiceReady) {
        try {
          cloneTts = await this.tts.synthesize(spokenText, script.id, {
            forceProvider: 'local',
            audioFileName: 'narration-clone.mp3',
          });
          cloneVideoPath = await this.video.render({
            script,
            audioPath: cloneTts.audioPath,
            durationMs: cloneTts.durationMs,
            words: cloneTts.words,
            fileName: 'video-clone.mp4',
            forceReuseImages: true,
          });
          this.logger.log(`Clone video ready: ${cloneVideoPath}`);
        } catch (error) {
          cloneError =
            error instanceof Error ? error.message : String(error);
          this.logger.warn(
            `Clone video skipped (${cloneError}); default-voice video still available`,
          );
        }
      } else {
        cloneError = localHealth?.reachable
          ? 'Local voice pack / sample not ready'
          : `Local TTS unreachable (${localHealth?.detail ?? 'down'})`;
        this.logger.warn(`Clone video skipped: ${cloneError}`);
      }

      const outputDir = join(
        process.cwd(),
        this.appConfig.outputDir,
        script.id,
      );

      let threadsImagePath: string | undefined;
      try {
        threadsImagePath = await this.threadsImage.render(script, outputDir);
      } catch (threadsError) {
        const message =
          threadsError instanceof Error
            ? threadsError.message
            : String(threadsError);
        this.logger.warn(
          `Threads image failed (${message}); continuing without it`,
        );
      }

      let youtubeThumbnailPath: string | undefined;
      try {
        youtubeThumbnailPath = await this.youtubeThumbnail.render(
          script,
          outputDir,
        );
      } catch (youtubeError) {
        const message =
          youtubeError instanceof Error
            ? youtubeError.message
            : String(youtubeError);
        this.logger.warn(
          `YouTube thumbnail failed (${message}); continuing without it`,
        );
      }

      const publishes: PublishResult[] = [];

      // Social posts use the default Edge video.
      if (this.appConfig.skipPublish) {
        this.logger.warn('SKIP_PUBLISH=true — social publish skipped');
      } else {
        const twitterResult = await this.twitter.publish(script, videoPath);
        publishes.push(twitterResult);

        const tiktokResult = await this.tiktok.publish(script, videoPath);
        publishes.push(tiktokResult);
      }

      if (this.appConfig.skipEmail) {
        this.logger.warn('SKIP_EMAIL=true — Resend delivery skipped');
      } else if (!this.resendEmail.isConfigured) {
        this.logger.warn(
          'Resend not configured (need RESEND_API_KEY + RESEND_TO_EMAIL) — email skipped',
        );
      } else {
        try {
          const emailResult = await this.resendEmail.sendDailyVideo(
            script,
            videoPath,
            threadsImagePath,
            youtubeThumbnailPath,
            {
              edgeVideoPath: videoPath,
              cloneVideoPath,
              cloneError,
            },
          );
          publishes.push(emailResult);
        } catch (emailError) {
          const message =
            emailError instanceof Error
              ? emailError.message
              : String(emailError);
          this.logger.error(`Resend email failed: ${message}`);
        }
      }

      this.store.savePosted({
        newsId: script.id,
        title: script.title,
        videoPath,
        twitterPostId: publishes.find((p) => p.platform === 'twitter')?.postId,
        tiktokPostId: publishes.find((p) => p.platform === 'tiktok')?.postId,
        postedAt: new Date().toISOString(),
      });

      const usedOnDay = toLocalDayId();
      const sceneUsages = (script.segments ?? [])
        .filter(
          (segment) =>
            Boolean(segment.visualSceneId) &&
            Boolean(segment.visualSceneCategory),
        )
        .map((segment) => ({
          category: segment.visualSceneCategory!,
          sceneId: segment.visualSceneId!,
          usedOnDay,
          newsId: script.id,
        }));
      this.store.recordSceneUsages(sceneUsages);

      const emailed = publishes.some((p) => p.platform === 'email');
      const defaultLabel =
        edgeTts.provider === 'edge'
          ? 'Edge'
          : edgeTts.provider === 'kokoro'
            ? 'Kokoro (Edge blocked)'
            : edgeTts.provider;
      const ttsNote = cloneVideoPath
        ? `TTS=${defaultLabel} + local clone (2 videos)`
        : `TTS=${defaultLabel} only (${cloneError ?? 'no clone'})`;
      const baseMessage = this.appConfig.skipPublish
        ? emailed
          ? 'Generated video; emailed via Resend; social publish skipped'
          : 'Generated video; publish skipped'
        : emailed
          ? 'Published to configured platforms + Resend email'
          : 'Published to configured platforms';
      const result: PipelineRunResult = {
        status: 'posted',
        newsId: script.id,
        videoPath,
        publishes,
        message: `${baseMessage}; ${ttsNote}`,
        startedAt,
        finishedAt: new Date().toISOString(),
      };
      this.store.saveRun(result);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Pipeline failed: ${message}`);
      const result: PipelineRunResult = {
        status: 'failed',
        message,
        startedAt,
        finishedAt: new Date().toISOString(),
      };
      this.store.saveRun(result);
      return result;
    } finally {
      this.running = false;
    }
  }

  async getStatus() {
    const localTts = await this.tts.getLocalHealth();
    return {
      running: this.running,
      lastRun: this.store.getLastRun(),
      lastPosted: this.store.getLastPosted(),
      cronSchedule: this.appConfig.cronSchedule,
      cronTimezone: this.appConfig.cronTimezone,
      localTimezone: getLocalTimeZone(),
      brandName: this.appConfig.brandName,
      skipPublish: this.appConfig.skipPublish,
      skipEmail: this.appConfig.skipEmail,
      resendConfigured: this.appConfig.isResendConfigured,
      newsDigestUrl: this.appConfig.newsApiUrl,
      tts: {
        configuredProvider: this.appConfig.ttsProvider,
        localVoice: this.appConfig.localTtsVoice,
        lastSynthesize: this.tts.getLastResultMeta(),
        local: localTts,
      },
    };
  }

  /** Read-only preview of the GitHub digest (no video render). */
  getDigestPreview() {
    return this.newsService.getLatestDigestPreview();
  }
}
