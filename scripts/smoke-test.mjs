import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function decodePngMetaAndAlphaWidth(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(buf.subarray(0, 8).equals(sig), `${filePath} must have a valid PNG signature`);

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  let alphaFillRatioW = null;
  if (bitDepth === 8 && colorType === 6 && idatChunks.length > 0) {
    const raw = zlib.inflateSync(Buffer.concat(idatChunks));
    const bpp = 4;
    const stride = width * bpp;
    const prev = Buffer.alloc(stride);
    const cur = Buffer.alloc(stride);

    let minX = width;
    let maxX = -1;
    let p = 0;

    for (let y = 0; y < height; y++) {
      const filter = raw[p++];
      for (let x = 0; x < stride; x++) {
        const val = raw[p++];
        const left = x >= bpp ? cur[x - bpp] : 0;
        const up = prev[x];
        const upLeft = x >= bpp ? prev[x - bpp] : 0;
        let recon = val;
        if (filter === 1) recon = (val + left) & 0xff;
        else if (filter === 2) recon = (val + up) & 0xff;
        else if (filter === 3) recon = (val + ((left + up) >> 1)) & 0xff;
        else if (filter === 4) {
          const pa = Math.abs(up - upLeft);
          const pb = Math.abs(left - upLeft);
          const pc = Math.abs(left + up - 2 * upLeft);
          const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
          recon = (val + pr) & 0xff;
        }
        cur[x] = recon;
      }

      for (let x = 0; x < width; x++) {
        const alpha = cur[x * 4 + 3];
        if (alpha > 16) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
      cur.copy(prev);
    }

    alphaFillRatioW = maxX >= minX ? (maxX - minX + 1) / width : 0;
  }

  return { width, height, bitDepth, colorType, alphaFillRatioW };
}

function listFilesRecursive(dir, exts) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

test('app icon and notification badge PNG assets are valid and properly filled', () => {
  const appIconPath = path.join(ROOT, 'public/app_icon.png');
  const badgePath = path.join(ROOT, 'public/notif_badge.png');
  assert.ok(fs.existsSync(appIconPath), 'public/app_icon.png must exist');
  assert.ok(fs.existsSync(badgePath), 'public/notif_badge.png must exist');

  const appIcon = decodePngMetaAndAlphaWidth(appIconPath);
  assert.ok(appIcon.width >= 192 && appIcon.height >= 192, 'app_icon.png must be at least 192x192');

  const badge = decodePngMetaAndAlphaWidth(badgePath);
  assert.equal(badge.colorType, 6, 'notif_badge.png must be RGBA for Android monochrome badge');
  assert.ok(badge.width >= 96 && badge.height >= 96, 'notif_badge.png must be at least 96x96');
  assert.ok(
    badge.alphaFillRatioW !== null && badge.alphaFillRatioW >= 0.85,
    `notif_badge.png glyph should fill >=85% width (got ${(badge.alphaFillRatioW * 100).toFixed(1)}%)`
  );
});

test('no external unsplash.com fallback URLs remain in src/', () => {
  const files = listFilesRecursive(path.join(ROOT, 'src'), ['.ts', '.tsx', '.js', '.jsx', '.css']);
  const hits = [];
  for (const f of files) {
    const content = fs.readFileSync(f, 'utf8');
    if (content.includes('unsplash.com')) {
      hits.push(path.relative(ROOT, f));
    }
  }
  assert.deepEqual(hits, [], `Unexpected unsplash.com references found in: ${hits.join(', ')}`);
});

test('no obsolete .jpg imports remain for WebP-converted assets', () => {
  const files = listFilesRecursive(path.join(ROOT, 'src'), ['.ts', '.tsx', '.js', '.jsx']);
  const legacyJpgs = [
    'anime_arena_colosseum_world_1791458713003.jpg',
    'anime_cosmic_beam_clash_1791458749014.jpg',
    'anime_shadow_dungeon_boss_1791458737559.jpg',
    'anime_shinobi_dojo_world_1791458726380.jpg',
    'anime_tournament_throne_hall_1791458763249.jpg',
    'choice_anime_card_1795341976426.jpg',
    'choice_manga_card_1795341976327.jpg',
    'onboarding_hero_artwork_1795341975256.jpg',
  ];
  const hits = [];
  for (const f of files) {
    const content = fs.readFileSync(f, 'utf8');
    for (const name of legacyJpgs) {
      if (content.includes(name)) hits.push(`${path.relative(ROOT, f)} -> ${name}`);
    }
  }
  assert.deepEqual(hits, [], `Found stale .jpg references: ${hits.join(', ')}`);
});

test('tracked media topic normalization stays aligned between client and Worker', () => {
  const client = readText('src/services/fcmPushService.ts');
  const worker = readText('src/utils/edgeFcmEngine.ts');

  const epRegex = String.raw`.replace(/\s*\(?\s*الحلقة\s*\d+[\d.]*\s*\)?\s*/g, ' ')`;
  const stripRegex = String.raw`.replace(/[^\p{L}\p{N}]+/gu, '')`;

  assert.ok(client.includes('function computeLocalTrackedMediaTopic'), 'client must define computeLocalTrackedMediaTopic');
  assert.ok(worker.includes('export function computeTrackedMediaTopic'), 'worker must export computeTrackedMediaTopic');
  assert.ok(client.includes(epRegex), 'client topic normalization must strip episode numbers');
  assert.ok(worker.includes(epRegex), 'worker topic normalization must strip episode numbers');
  assert.ok(client.includes(stripRegex), 'client topic normalization must strip punctuation identically');
  assert.ok(worker.includes(stripRegex), 'worker topic normalization must strip punctuation identically');
});

test('index.html guards CacheStorage purge with a one-time flag', () => {
  const html = readText('index.html');
  assert.ok(
    html.includes('otaku_cache_purged_v2'),
    'index.html must guard CacheStorage purge with a one-time localStorage flag'
  );
  assert.ok(
    html.includes('sw-notifications.js'),
    'index.html must keep sw-notifications.js registered'
  );
});

test('Android script imports Bitmap and BitmapFactory wherever setLargeIcon is used', () => {
  const nativeDir = path.join(ROOT, 'scripts/android-native');
  const nativeFiles = fs.existsSync(nativeDir)
    ? fs.readdirSync(nativeDir).filter((f) => f.endsWith('.java')).map((f) => readText(path.join('scripts/android-native', f)))
    : [];
  const combined = [readText('scripts/configure-android-permissions.mjs'), ...nativeFiles].join('\n');
  const largeIconCount = (combined.match(/\.setLargeIcon\(/g) || []).length;
  const bitmapImportCount = (combined.match(/import android\.graphics\.Bitmap;/g) || []).length;
  const factoryImportCount = (combined.match(/import android\.graphics\.BitmapFactory;/g) || []).length;

  assert.ok(largeIconCount >= 4, `Expected >=4 setLargeIcon calls, found ${largeIconCount}`);
  assert.ok(bitmapImportCount >= 4, `Expected >=4 Bitmap imports, found ${bitmapImportCount}`);
  assert.ok(factoryImportCount >= 4, `Expected >=4 BitmapFactory imports, found ${factoryImportCount}`);
});

test('bundle hygiene avoids duplicate app_icon and excludes temp aistudio screenshots', () => {
  const mascot = readText('src/components/MascotScreens.tsx');
  assert.ok(
    !mascot.includes("assets/images/app_icon.png"),
    'MascotScreens.tsx must not statically import src/assets/images/app_icon.png'
  );
  assert.ok(
    mascot.includes('./app_icon.png'),
    'MascotScreens.tsx should reference ./app_icon.png from public/'
  );
  const viteCfg = readText('vite.config.ts');
  assert.ok(
    viteCfg.includes('excludeTempAistudioAssets'),
    'vite.config.ts must strip temporary assets/aistudio screenshots from dist/'
  );
});

test('FCM push service persists dedup IDs and retries unverified topic subscriptions', () => {
  const fcm = readText('src/services/fcmPushService.ts');
  assert.ok(fcm.includes('otaku_recent_push_ids_v1'), 'fcmPushService must persist dedup IDs');
  assert.ok(fcm.includes('retryUnverifiedTopics'), 'fcmPushService must retry unverified topics');
  assert.ok(fcm.includes("addEventListener('online'"), 'fcmPushService must retry on reconnect');
});

test('manga chapter fetching is strictly Arabic-only with English fallbacks disabled', () => {
  const edge = readText('src/utils/edgeAnimeEngine.ts');
  const service = readText('src/services/mangaService.ts');
  const fallback = readText('src/utils/frontendFallback.ts');
  const registry = readText('src/sources/registry.ts');

  const forbidden = [
    ["edgeAnimeEngine.ts", edge, "fetchMdRecent('en')"],
    ["edgeAnimeEngine.ts", edge, "fetchMdFeed('en')"],
    ["edgeAnimeEngine.ts", edge, "fetchEdgeWeebCentralChapters"],
    ["edgeAnimeEngine.ts", edge, "fetchEdgeMangaPillChapters"],
    ["edgeAnimeEngine.ts", edge, "includeEnglishGlobal: true"],
    ["mangaService.ts", service, 'fetchMangaDexRecent("en")'],
    ["mangaService.ts", service, 'fetchLangFeed("en"'],
    ["mangaService.ts", service, "tryWeebCentral"],
    ["mangaService.ts", service, "tryMangaPill"],
    ["mangaService.ts", service, "includeEnglishGlobal: true"],
    ["frontendFallback.ts", fallback, "tryMdRecentClient('en')"],
    ["frontendFallback.ts", fallback, "ingestMdFb('en'"],
    ["frontendFallback.ts", fallback, "includeEnglishGlobal: true"],
  ];

  for (const [file, content, token] of forbidden) {
    assert.ok(!content.includes(token), `${file} must not contain English chapter fallback: ${token}`);
  }

  for (const id of ['weebcentral', 'mangapill', 'mangafire', 'myseed', 'hianime', 'allanime']) {
    assert.ok(
      !new RegExp(`id:\\s*'${id}'`).test(registry),
      `registry.ts must not contain removed source ${id}`
    );
  }

  for (const id of ['dilar']) {
    const m = registry.match(new RegExp(`id:\\s*'${id}'[\\s\\S]{0,220}?enabled:\\s*(true|false)`));
    assert.ok(m, `registry.ts must declare source ${id}`);
    assert.equal(m[1], 'false', `registry.ts source ${id} must be disabled`);
  }

  const lavaMatch = registry.match(/id:\s*'lavascans'[\s\S]{0,220}?enabled:\s*(true|false)/);
  assert.ok(lavaMatch, 'registry.ts must declare source lavascans');
  assert.equal(lavaMatch[1], 'true', 'registry.ts source lavascans must be enabled');

  assert.ok(edge.includes('edge_mch_v6:'), 'edgeAnimeEngine.ts must use bumped edge_mch_v6 cache key');
  assert.ok(service.includes('manga_chapters_v18_'), 'mangaService.ts must use bumped manga_chapters_v18 cache key');
});

test('anti-tampering guards remain wired across Android, CI, Vite, and app entry', () => {
  const androidCfg = readText('scripts/configure-android-permissions.mjs');
  const workflow = readText('.github/workflows/build-apk.yml');
  const viteCfg = readText('vite.config.ts');
  const mainTsx = readText('src/main.tsx');
  const guardTs = readText('src/utils/appIntegrityGuard.ts');

  assert.ok(androidCfg.includes('MOD_NATIVE_BRIDGE_V18'), 'MainActivity template must be at MOD_NATIVE_BRIDGE_V18');
  assert.ok(androidCfg.includes('EXPECTED_CERT_SHA256'), 'build.gradle patch must inject EXPECTED_CERT_SHA256');
  assert.ok(androidCfg.includes('verifyApkIntegrityOrBlock'), 'MainActivity must invoke verifyApkIntegrityOrBlock');
  assert.ok(androidCfg.includes('getIntegritySnapshot'), 'AndroidNativeBridge must expose getIntegritySnapshot');
  assert.ok(androidCfg.includes('ZORYX_PROGUARD_RULES_V6'), 'ProGuard rules must be bumped to V6');
  assert.ok(
    !androidCfg.includes('-keep class com.otakuhub.app.** { *; }'),
    'ProGuard must not keep all internal com.otakuhub.app classes unobfuscated'
  );
  assert.ok(workflow.includes('expectedCertSha256'), 'build-apk.yml must pass expectedCertSha256 to Gradle');
  assert.ok(workflow.includes('EXPECTED_CERT_SHA256'), 'build-apk.yml must extract and verify EXPECTED_CERT_SHA256');
  assert.ok(viteCfg.includes('sourcemap: false'), 'vite.config.ts must disable production source maps');
  assert.ok(mainTsx.includes('initAppIntegrityGuard'), 'src/main.tsx must run initAppIntegrityGuard');
  assert.ok(guardTs.includes('getIntegritySnapshot'), 'appIntegrityGuard.ts must check getIntegritySnapshot');
});

test('rankings and seasonal queries stay accurate and titles use unified Romaji-first standard', () => {
  const home = readText('src/views/HomeView.tsx');
  const fallback = readText('src/utils/frontendFallback.ts');
  const edge = readText('src/utils/edgeAnimeEngine.ts');
  const anilist = readText('src/services/anilistService.ts');
  const cleaner = readText('src/utils/animeTitleCleaner.ts');
  const details = readText('src/views/AnimeDetailsView.tsx');

  assert.ok(
    !home.includes("onNavigateToExploreSort?.('popularity', 'asc')"),
    'HomeView Most Popular button must not sort ascending (least popular)'
  );
  assert.ok(
    home.includes("onNavigateToExploreSort?.('popularity', 'desc')"),
    'HomeView Most Popular button must sort descending'
  );
  const seasonFnMatch = anilist.match(/async getSeasonAnime[\s\S]*?\n  \},/);
  assert.ok(seasonFnMatch, 'anilistService.ts must define getSeasonAnime');
  assert.ok(
    seasonFnMatch[0].includes('season: $season, seasonYear: $year') &&
      !seasonFnMatch[0].includes('status: RELEASING'),
    'anilistService.getSeasonAnime must filter strictly by season + seasonYear, not unfiltered RELEASING'
  );
  const fbSeasonMatch = fallback.match(/if \(cleanPath === '\/api\/anime\/season'\)[\s\S]*?(?=\n    \/\/ =+)/);
  assert.ok(fbSeasonMatch, 'frontendFallback.ts must handle /api/anime/season');
  assert.ok(
    fbSeasonMatch[0].includes('season: $season, seasonYear: $year') &&
      !fbSeasonMatch[0].includes('status: RELEASING'),
    'frontendFallback /api/anime/season must filter strictly by season + seasonYear'
  );
  assert.ok(
    edge.includes('endDate_lesser: 20160101'),
    'edgeAnimeEngine classic_historical slider mode must apply endDate_lesser: 20160101'
  );
  assert.ok(
    edge.includes('popularity_greater: 1000'),
    'edgeAnimeEngine manga topRated must enforce popularity floor'
  );
  assert.ok(
    cleaner.includes('work.romajiTitle'),
    'getUnifiedWorkTitle must support romajiTitle priority for anime'
  );
  assert.ok(
    details.includes("getUnifiedWorkTitle(anime, resolvedRecentTitle || 'Anime')"),
    'AnimeDetailsView must not override official anime title with scraped recentMatchedTitle'
  );
});
