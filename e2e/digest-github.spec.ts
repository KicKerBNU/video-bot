import { expect, test } from '@playwright/test';

const GITHUB_DIGEST_URL =
  'https://raw.githubusercontent.com/KicKerBNU/tech-news/master/digests/data.json';

type DigestBullet = {
  title?: string;
  summary?: string;
  source?: string;
};

type DigestEntry = {
  timestamp?: string;
  headline?: string;
  bullets?: DigestBullet[];
};

type DigestPreview = {
  sourceUrl: string;
  entryCount: number;
  digest: {
    id: string;
    timestamp?: string;
    headline: string;
    bullets: Array<{ title: string; summary: string; source?: string }>;
  };
};

test.describe('SIGNAL digest from GitHub JSON', () => {
  test('GitHub raw file is a newest-first digest array', async ({
    request,
  }) => {
    const response = await request.get(`${GITHUB_DIGEST_URL}?t=${Date.now()}`, {
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
    });
    expect(response.ok()).toBeTruthy();

    const payload = (await response.json()) as unknown;
    expect(Array.isArray(payload)).toBeTruthy();

    const entries = payload as DigestEntry[];
    expect(entries.length).toBeGreaterThan(0);

    const latest = entries[0];
    expect(latest.headline?.trim().length).toBeGreaterThan(0);
    expect(Array.isArray(latest.bullets)).toBeTruthy();
    expect((latest.bullets ?? []).length).toBeGreaterThanOrEqual(2);

    for (const bullet of latest.bullets ?? []) {
      expect(bullet.title?.trim().length).toBeGreaterThan(0);
      expect(bullet.summary?.trim().length).toBeGreaterThan(0);
    }
  });

  test('Nest digest-preview uses GitHub (not Railway) and matches entries[0]', async ({
    request,
  }) => {
    const githubResponse = await request.get(
      `${GITHUB_DIGEST_URL}?t=${Date.now()}`,
      {
        headers: {
          Accept: 'application/json',
          'Cache-Control': 'no-cache',
        },
      },
    );
    expect(githubResponse.ok()).toBeTruthy();
    const entries = (await githubResponse.json()) as DigestEntry[];
    const latest = entries[0];

    const previewResponse = await request.get('/pipeline/digest-preview');
    expect(previewResponse.ok()).toBeTruthy();

    const preview = (await previewResponse.json()) as DigestPreview;

    expect(preview.sourceUrl).toContain(
      'raw.githubusercontent.com/KicKerBNU/tech-news',
    );
    expect(preview.sourceUrl).toContain('digests/data.json');
    expect(preview.sourceUrl).not.toMatch(/railway\.app/i);
    expect(preview.sourceUrl).not.toMatch(/\/api\/digest/i);

    expect(preview.entryCount).toBeGreaterThan(0);
    expect(preview.digest.headline).toBe(latest.headline?.trim());
    expect(preview.digest.id).toMatch(/^digest-\d{4}-\d{2}-\d{2}$/);
    expect(preview.digest.bullets.length).toBeGreaterThanOrEqual(2);

    const githubTitles = (latest.bullets ?? [])
      .filter((b) => b.title?.trim() && b.summary?.trim())
      .map((b) => b.title!.trim());
    const previewTitles = preview.digest.bullets.map((b) => b.title);
    expect(previewTitles).toEqual(githubTitles);
  });

  test('browser can load headline + bullets from Nest (same-origin)', async ({
    page,
  }) => {
    await page.goto('/health');
    await expect(page.locator('body')).toContainText('ok');

    const preview = await page.evaluate(async () => {
      const response = await fetch('/pipeline/digest-preview');
      if (!response.ok) {
        throw new Error(`digest-preview ${response.status}`);
      }
      return (await response.json()) as DigestPreview;
    });

    expect(preview.sourceUrl).toContain('raw.githubusercontent.com');
    expect(preview.sourceUrl).not.toMatch(/railway\.app/i);
    expect(preview.digest.headline.length).toBeGreaterThan(0);
    expect(preview.digest.bullets.length).toBeGreaterThanOrEqual(2);

    // Render into the page so Playwright assertions mirror the suggested UX.
    await page.evaluate((data) => {
      document.body.innerHTML = `
        <main id="digest">
          <h1 id="headline"></h1>
          <ul id="bullets"></ul>
        </main>
      `;
      const headline = document.querySelector('#headline')!;
      headline.textContent = data.digest.headline;
      const list = document.querySelector('#bullets')!;
      for (const bullet of data.digest.bullets) {
        const li = document.createElement('li');
        li.innerHTML = `<strong class="title"></strong>
          <p class="summary"></p>
          <span class="source"></span>`;
        li.querySelector('.title')!.textContent = bullet.title;
        li.querySelector('.summary')!.textContent = bullet.summary;
        li.querySelector('.source')!.textContent = bullet.source ?? '';
        list.appendChild(li);
      }
    }, preview);

    await expect(page.locator('#headline')).toHaveText(preview.digest.headline);
    await expect(page.locator('#bullets li')).toHaveCount(
      preview.digest.bullets.length,
    );
    await expect(page.locator('#bullets li').first().locator('.title')).toHaveText(
      preview.digest.bullets[0].title,
    );
  });

  test('pipeline status exposes GitHub digest URL', async ({ request }) => {
    const response = await request.get('/pipeline/status');
    expect(response.ok()).toBeTruthy();
    const status = (await response.json()) as { newsDigestUrl?: string };
    expect(status.newsDigestUrl).toContain(
      'raw.githubusercontent.com/KicKerBNU/tech-news',
    );
    expect(status.newsDigestUrl).not.toMatch(/railway\.app/i);
  });
});
