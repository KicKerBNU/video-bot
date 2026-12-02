import { access, copyFile, mkdir, readdir, writeFile } from 'fs/promises';
import { join } from 'path';

const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

export function imageLibrarySceneDir(
  libraryRoot: string,
  category: string,
  sceneId: string,
): string {
  return join(libraryRoot, category, sceneId);
}

/** List image files in a scene folder (sorted). */
export async function listLibraryImages(
  libraryRoot: string,
  category: string,
  sceneId: string,
): Promise<string[]> {
  const dir = imageLibrarySceneDir(libraryRoot, category, sceneId);
  try {
    await access(dir);
  } catch {
    return [];
  }

  const entries = await readdir(dir);
  return entries
    .filter((name) => IMAGE_EXT.test(name))
    .sort((a, b) => a.localeCompare(b))
    .map((name) => join(dir, name));
}

/** Pick one library image, preferring files not in `avoidPaths`. */
export async function pickLibraryImage(
  libraryRoot: string,
  category: string,
  sceneId: string,
  avoidPaths: Set<string> = new Set(),
): Promise<string | null> {
  const files = await listLibraryImages(libraryRoot, category, sceneId);
  if (files.length === 0) {
    return null;
  }
  const fresh = files.filter((file) => !avoidPaths.has(file));
  const pool = fresh.length > 0 ? fresh : files;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

/** Save a generated JPEG into the library as the next numbered file. */
export async function saveLibraryImage(params: {
  libraryRoot: string;
  category: string;
  sceneId: string;
  jpegBuffer: Buffer;
}): Promise<string> {
  const { libraryRoot, category, sceneId, jpegBuffer } = params;
  const dir = imageLibrarySceneDir(libraryRoot, category, sceneId);
  await mkdir(dir, { recursive: true });
  const existing = await listLibraryImages(libraryRoot, category, sceneId);
  const next = String(existing.length + 1).padStart(2, '0');
  const target = join(dir, `${next}.jpg`);
  await writeFile(target, jpegBuffer);
  return target;
}

export async function copyIntoOutput(
  libraryPath: string,
  outputPath: string,
): Promise<void> {
  await copyFile(libraryPath, outputPath);
}
