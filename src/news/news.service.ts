import { createHash } from 'crypto';
import { mkdir, readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { localDayOffset, toLocalDayId } from '../common/local-timezone';
import { VideoScript } from '../common/types';
import { StoreService } from '../store/store.service';
import {
  VISUAL_ROTATION_DAYS,
  VisualSceneDef,
  findThemeRule,
  getThemeScenes,
} from './visual-scenes';

interface DigestBullet {
  title?: string;
  summary?: string;
  source?: string;
}

/** One day from digests/data.json (newest-first array). */
interface DigestEntry {
  timestamp?: string;
  headline?: string;
  bullets?: DigestBullet[];
}

const DIGEST_ID = /^digest-\d{4}-\d{2}-\d{2}$/;

@Injectable()
export class NewsService {
  private readonly logger = new Logger(NewsService.name);
  /** `${category}:${sceneId}` already chosen while building the current digest. */
  private sessionSceneKeys = new Set<string>();

  constructor(
    private readonly appConfig: AppConfigService,
    private readonly store: StoreService,
  ) {}

  async fetchLatestScripts(): Promise<VideoScript[]> {
    const entries = await this.fetchDigestEntries();
    const history = Math.min(
      this.appConfig.newsDigestHistory,
      entries.length,
    );
    const selected = entries.slice(0, history);

    this.sessionSceneKeys = new Set();
    const scripts = selected.flatMap((entry, index) =>
      this.normalizeDigestEntry(entry, index === 0),
    );

    this.logger.log(
      `Normalized ${scripts.length} script(s) from ${selected.length} digest entr(y/ies)`,
    );
    return scripts;
  }

  /**
   * Latest digest from GitHub JSON (ops / e2e). Does not invent content.
   */
  async getLatestDigestPreview(): Promise<{
    sourceUrl: string;
    entryCount: number;
    digest: {
      id: string;
      timestamp?: string;
      headline: string;
      bullets: Array<{ title: string; summary: string; source?: string }>;
    };
  }> {
    const sourceUrl = this.appConfig.newsApiUrl;
    const entries = await this.fetchDigestEntries();
    const latest = entries[0];
    if (!latest) {
      throw new Error('Digest JSON has no entries');
    }

    const bullets = (latest.bullets ?? [])
      .filter((bullet) => bullet.title?.trim() && bullet.summary?.trim())
      .map((bullet) => ({
        title: bullet.title!.trim(),
        summary: bullet.summary!.trim(),
        source: bullet.source?.trim() || undefined,
      }));

    if (bullets.length === 0) {
      throw new Error('Latest digest has no usable bullets');
    }

    const headline =
      latest.headline?.trim() || bullets[0].title;
    const dayId = toLocalDayId(latest.timestamp ?? new Date().toISOString());

    return {
      sourceUrl,
      entryCount: entries.length,
      digest: {
        id: `digest-${dayId}`,
        timestamp: latest.timestamp,
        headline,
        bullets,
      },
    };
  }

  async fetchNextUnpublished(
    isPosted: (id: string) => boolean,
  ): Promise<VideoScript | null> {
    const scripts = await this.fetchLatestScripts();
    const dailies = scripts.filter((script) => DIGEST_ID.test(script.id));

    // Prefer today's local digest if unpublished.
    const todayId = `digest-${toLocalDayId()}`;
    const today = dailies.find(
      (script) => script.id === todayId && !isPosted(script.id),
    );
    if (today) {
      return today;
    }

    // Else oldest unpublished in history (catch-up after offline days).
    const unpublished = dailies
      .filter((script) => !isPosted(script.id))
      .sort((a, b) => a.id.localeCompare(b.id));
    return unpublished[0] ?? null;
  }

  async fetchNextUnpublishedBullet(
    isPosted: (id: string) => boolean,
  ): Promise<VideoScript | null> {
    const scripts = await this.fetchLatestScripts();
    return (
      scripts.find(
        (script) => script.id.startsWith('bullet-') && !isPosted(script.id),
      ) ?? null
    );
  }

  private async fetchDigestEntries(): Promise<DigestEntry[]> {
    const baseUrl = this.appConfig.newsApiUrl;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
    };

    if (this.appConfig.newsApiKey) {
      headers.Authorization = `Bearer ${this.appConfig.newsApiKey}`;
    }

    const maxAttempts = 4;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      // Cache-bust: raw.githubusercontent.com can lag a few minutes.
      const url = withCacheBust(baseUrl);
      this.logger.log(`Fetching digest JSON from ${url}`);

      try {
        const response = await fetch(url, {
          headers,
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) {
          const body = await response.text();
          throw new Error(
            `Digest fetch failed (${response.status}): ${body.slice(0, 500)}`,
          );
        }

        const payload = (await response.json()) as unknown;
        const entries = parseDigestEntries(payload);
        await this.writeDigestCache(entries);
        return entries;
      } catch (error) {
        lastError = error;
        const message = formatFetchError(error);
        if (attempt === maxAttempts) {
          break;
        }
        const delayMs = attempt * 5_000;
        this.logger.warn(
          `Digest fetch attempt ${attempt}/${maxAttempts} failed (${message}); retrying in ${delayMs}ms`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    const cached = await this.readDigestCache();
    if (cached && cached.length > 0) {
      this.logger.warn(
        `Using cached digest JSON (${cached.length} entries) after network failure: ${formatFetchError(lastError)}`,
      );
      return cached;
    }

    throw new Error(
      `Digest fetch failed after ${maxAttempts} attempts: ${formatFetchError(lastError)}`,
    );
  }

  private normalizeDigestEntry(
    digest: DigestEntry,
    resetSession: boolean,
  ): VideoScript[] {
    const bullets = (digest.bullets ?? []).filter(
      (bullet) => bullet.title?.trim() && bullet.summary?.trim(),
    );

    if (bullets.length === 0) {
      this.logger.warn('Digest has no usable bullets — skipping entry');
      return [];
    }

    if (!digest.headline?.trim() && !bullets[0]?.title?.trim()) {
      this.logger.warn('Digest missing headline and titles — skipping entry');
      return [];
    }

    const publishedAt = digest.timestamp ?? new Date().toISOString();
    const dayId = toLocalDayId(publishedAt);
    const headline =
      digest.headline?.trim() || bullets[0].title!.trim();

    if (resetSession) {
      this.sessionSceneKeys = new Set();
    }

    const dailyScript = this.buildDailyDigestScript({
      dayId,
      headline,
      bullets,
      publishedAt,
    });

    const bulletScripts = bullets.map((bullet, index) =>
      this.buildBulletScript({
        dayId,
        index,
        bullet,
        publishedAt,
      }),
    );

    return [dailyScript, ...bulletScripts];
  }

  private cachePath(): string {
    return join(process.cwd(), this.appConfig.dataDir, 'digest-cache.json');
  }

  private async writeDigestCache(entries: DigestEntry[]): Promise<void> {
    try {
      const dir = join(process.cwd(), this.appConfig.dataDir);
      await mkdir(dir, { recursive: true });
      await writeFile(
        this.cachePath(),
        JSON.stringify(
          { cachedAt: new Date().toISOString(), entries },
          null,
          2,
        ),
        'utf8',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Could not write digest cache (${message})`);
    }
  }

  private async readDigestCache(): Promise<DigestEntry[] | null> {
    try {
      const raw = await readFile(this.cachePath(), 'utf8');
      const parsed = JSON.parse(raw) as { entries?: unknown };
      return parseDigestEntries(parsed.entries ?? parsed);
    } catch {
      return null;
    }
  }

  private buildDailyDigestScript(params: {
    dayId: string;
    headline: string;
    bullets: DigestBullet[];
    publishedAt: string;
  }): VideoScript {
    const { dayId, headline, bullets, publishedAt } = params;
    const bodyParts = bullets.map((bullet, index) => {
      const prefix =
        index === 0 ? 'First' : index === bullets.length - 1 ? 'Finally' : 'Next';
      return `${prefix}: ${bullet.title!.trim()}. ${bullet.summary!.trim()}`;
    });

    const body = [
      `Here is today's AI news digest.`,
      `Top story: ${headline}.`,
      ...bodyParts,
    ].join(' ');

    const segments = [
      {
        id: 'intro',
        title: headline,
        summary: bullets[0]?.summary?.trim(),
        spokenHint: 'Here is today',
        ...this.toVisualAssets(headline, bullets[0]?.summary?.trim()),
      },
      ...bullets.map((bullet, index) => ({
        id: `bullet-${index + 1}`,
        title: bullet.title!.trim(),
        summary: bullet.summary!.trim(),
        spokenHint: bullet.title!.trim().split(/\s+/).slice(0, 4).join(' '),
        ...this.toVisualAssets(bullet.title!.trim(), bullet.summary!.trim()),
      })),
      {
        id: 'closing',
        title: 'AI news studio',
        summary: headline,
        spokenHint: "That's all for today",
        ...this.studioVisualAssets(),
      },
    ];

    return {
      id: `digest-${dayId}`,
      title: headline,
      body,
      hook: `AI news for ${dayId}`,
      hashtags: ['#AI', '#TechNews', '#AINews'],
      publishedAt,
      segments,
    };
  }

  private buildBulletScript(params: {
    dayId: string;
    index: number;
    bullet: DigestBullet;
    publishedAt: string;
  }): VideoScript {
    const { dayId, index, bullet, publishedAt } = params;
    const title = bullet.title!.trim();
    const summary = bullet.summary!.trim();
    const source = bullet.source?.trim();
    const slug = this.slugify(title);
    const hash = createHash('sha1')
      .update(`${dayId}:${index}:${title}`)
      .digest('hex')
      .slice(0, 8);

    return {
      id: `bullet-${dayId}-${index + 1}-${slug || hash}`,
      title,
      body: `${title}. ${summary}`,
      hook: source ? `From ${source}` : undefined,
      hashtags: ['#AI', '#TechNews'],
      publishedAt,
      segments: [
        {
          id: 'main',
          title,
          summary,
          spokenHint: title.split(/\s+/).slice(0, 4).join(' '),
          ...this.toVisualAssets(title, summary),
        },
      ],
    };
  }

  private toVisualAssets(
    title: string,
    summary?: string,
  ): {
    searchQuery: string;
    imagePrompt: string;
    visualSceneId?: string;
    visualSceneCategory?: string;
  } {
    const scene = this.resolveVisualScene(title, summary);
    return {
      searchQuery: scene.searchQuery,
      imagePrompt: this.toImagePrompt(scene.scene, scene.searchQuery),
      visualSceneId: scene.visualSceneId,
      visualSceneCategory: scene.visualSceneCategory,
    };
  }

  private studioVisualAssets(): {
    searchQuery: string;
    imagePrompt: string;
    visualSceneId: string;
    visualSceneCategory: string;
  } {
    const scenes = getThemeScenes('studio');
    const chosen = this.pickPooledScene('studio', scenes);
    return {
      searchQuery: chosen.searchQuery,
      imagePrompt: this.toImagePrompt(chosen.scene, chosen.searchQuery),
      visualSceneId: chosen.id,
      visualSceneCategory: 'studio',
    };
  }

  /**
   * Map story meaning → concrete B-roll (IPO → Wall Street, chips → fabs, etc.).
   * Avoid feeding raw headlines into the image model (causes gibberish text).
   */
  private resolveVisualScene(
    title: string,
    summary?: string,
  ): {
    searchQuery: string;
    scene: string;
    visualSceneId?: string;
    visualSceneCategory?: string;
  } {
    const text = `${title} ${summary ?? ''}`.toLowerCase();
    const rule = findThemeRule(text);
    if (rule) {
      const chosen = this.pickPooledScene(rule.category, rule.scenes);
      return {
        searchQuery: chosen.searchQuery,
        scene: chosen.scene,
        visualSceneId: chosen.id,
        visualSceneCategory: rule.category,
      };
    }

    return {
      searchQuery: this.toSearchQuery(title),
      scene: `${this.toSearchQuery(title)}, real-world technology scene, editorial news B-roll`,
    };
  }

  private pickPooledScene(
    category: string,
    pool: VisualSceneDef[],
  ): VisualSceneDef {
    const sinceDayId = localDayOffset(-(VISUAL_ROTATION_DAYS - 1));
    const recent = new Set(
      this.store.getRecentSceneIds(category, sinceDayId),
    );
    const lastUsed = this.store.getSceneLastUsedDays(category);

    const unusedInSession = pool.filter(
      (scene) => !this.sessionSceneKeys.has(`${category}:${scene.id}`),
    );
    const candidates = unusedInSession.length > 0 ? unusedInSession : pool;

    const fresh = candidates.filter((scene) => !recent.has(scene.id));
    const chosenPool = fresh.length > 0 ? fresh : candidates;
    const chosen = [...chosenPool].sort((a, b) => {
      const aDay = lastUsed.get(a.id) ?? '';
      const bDay = lastUsed.get(b.id) ?? '';
      if (aDay !== bDay) {
        return aDay.localeCompare(bDay);
      }
      return a.id.localeCompare(b.id);
    })[0];

    this.sessionSceneKeys.add(`${category}:${chosen.id}`);
    this.logger.log(
      `Visual scene picked: ${category}/${chosen.id} (fresh=${fresh.length}, avoidedLast${VISUAL_ROTATION_DAYS}d=${recent.size})`,
    );
    return chosen;
  }

  private toImagePrompt(scene: string, searchQuery: string): string {
    return [
      'Photorealistic cinematic news B-roll still photograph only,',
      'vertical 9:16 framing, editorial photography, dramatic lighting,',
      `scene: ${scene}.`,
      `visual keywords: ${searchQuery}.`,
      'Real physical world only, empty of readable graphics.',
      'Absolutely no text anywhere, no letters, no words, no numbers,',
      'no captions, no subtitles, no logos, no watermarks, no signage,',
      'no posters, no billboards, no tickers, no stock charts,',
      'no computer monitors showing UI, no phone screens with apps,',
      'no HUD, no green bars, no overlays of any kind.',
    ].join(' ');
  }

  private toSearchQuery(value: string): string {
    const stop = new Set([
      'a',
      'an',
      'the',
      'and',
      'or',
      'for',
      'to',
      'of',
      'in',
      'on',
      'with',
      'from',
      'as',
      'by',
      'at',
      'is',
      'are',
      'its',
      'into',
      'over',
      'after',
      'before',
      'about',
      'seeks',
      'secures',
      'deploys',
      'breach',
      'billion',
      'million',
      'public',
      'capital',
      'competition',
      'focused',
      'alliance',
    ]);

    const known = [
      'nvidia',
      'openai',
      'intel',
      'google',
      'microsoft',
      'meta',
      'amazon',
      'apple',
      'tesla',
      'anthropic',
      'deepmind',
    ];

    const lower = value.toLowerCase();
    const brand = known.find((name) => lower.includes(name));

    const tokens = value
      .replace(/[$€£0-9]/g, ' ')
      .replace(/[^a-zA-Z\s]/g, ' ')
      .split(/\s+/)
      .map((token) => token.trim())
      .filter((token) => token.length > 2 && !stop.has(token.toLowerCase()));

    const visualHints = tokens
      .filter((token) =>
        /ai|model|security|cyber|chip|gpu|data|cloud|robot|server|lab|tech|ipo|stock|finance/i.test(
          token,
        ),
      )
      .slice(0, 2);

    const parts = [brand, ...visualHints, tokens[0]].filter(Boolean) as string[];
    const unique = [...new Set(parts.map((part) => part.toLowerCase()))];

    if (unique.length === 0) {
      return 'artificial intelligence technology';
    }

    return unique.slice(0, 3).join(' ').trim();
  }

  private slugify(value: string): string {
    return value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
  }
}

function withCacheBust(url: string): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}t=${Date.now()}`;
}

/** Accept GitHub array (preferred) or legacy `{ digest: {...} }` / single object. */
function parseDigestEntries(payload: unknown): DigestEntry[] {
  if (Array.isArray(payload)) {
    const entries = payload.filter(isDigestEntry);
    if (entries.length === 0) {
      throw new Error('Digest JSON array is empty or has no valid entries');
    }
    return entries;
  }

  if (payload && typeof payload === 'object') {
    const obj = payload as { digest?: unknown; entries?: unknown };
    if (Array.isArray(obj.entries)) {
      return parseDigestEntries(obj.entries);
    }
    if (obj.digest && typeof obj.digest === 'object') {
      if (!isDigestEntry(obj.digest)) {
        throw new Error('Legacy digest object missing usable fields');
      }
      return [obj.digest];
    }
    if (isDigestEntry(payload)) {
      return [payload];
    }
  }

  throw new Error('Digest JSON must be a non-empty array of digest entries');
}

function isDigestEntry(value: unknown): value is DigestEntry {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const entry = value as DigestEntry;
  const hasHeadline = Boolean(entry.headline?.trim());
  const bullets = Array.isArray(entry.bullets) ? entry.bullets : [];
  const usableBullets = bullets.some(
    (bullet) => bullet?.title?.trim() && bullet?.summary?.trim(),
  );
  return hasHeadline || usableBullets;
}

/** Include undici/Node cause (ENOTFOUND, ECONNRESET, etc.) — plain "fetch failed" hides it. */
function formatFetchError(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  const parts = [error.message];
  const cause = (error as Error & { cause?: unknown }).cause;
  if (cause instanceof Error) {
    const code =
      'code' in cause && typeof (cause as { code?: unknown }).code === 'string'
        ? (cause as { code: string }).code
        : undefined;
    parts.push(code ? `${cause.message} [${code}]` : cause.message);
  } else if (cause != null) {
    parts.push(String(cause));
  }
  return parts.filter(Boolean).join(' — ');
}
