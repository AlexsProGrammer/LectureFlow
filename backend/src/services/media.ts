/** Uploaded images. Every file is decoded and written anew before it is stored. */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, exists, lt, not, sql } from "drizzle-orm";
import sharp, { type Sharp } from "sharp";
import type { Media } from "@lectureflow/shared";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { media, questions, quizRunQuestions } from "../db/schema.js";
import { AppError } from "../lib/errors.js";

mkdirSync(config.UPLOAD_DIR, { recursive: true });

// No other decoder can be reached at all, in particular not the one for SVG.
sharp.block({ operation: ["VipsForeignLoad"] });
sharp.unblock({
  operation: ["VipsForeignLoadJpeg", "VipsForeignLoadPng", "VipsForeignLoadWebp", "VipsForeignLoadNsgif"],
});

const FORMATS = ["png", "jpeg", "webp", "gif"];
const MAX_PIXELS = 40_000_000;
const MAX_WIDTH = 2000;
/** The largest side a WebP file can have. */
const MAX_HEIGHT = 16_383;
const MAX_ANIMATION_BYTES = 5 * 1024 * 1024;
const UNUSED_AFTER_MS = 24 * 60 * 60 * 1000;

const open = (input: Buffer, animated = false) =>
  sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error", animated });

/** Rotated as the camera meant it, without any metadata (`sharp` keeps none). */
const toWebp = (image: Sharp) =>
  image
    .autoOrient()
    .resize({ width: MAX_WIDTH, height: MAX_HEIGHT, fit: "inside", withoutEnlargement: true })
    .webp()
    .toBuffer({ resolveWithObject: true });

async function reencode(input: Buffer) {
  const { format, width, height, pages = 1 } = await open(input).metadata();
  if (!FORMATS.includes(format) || width * height > MAX_PIXELS) throw new AppError("INVALID_IMAGE", 400);
  if (format === "gif" && pages > 1) {
    // Too many pixels in all frames together, or too large as a result: the first frame only.
    const animation = await toWebp(open(input, true)).catch(() => null);
    if (animation && animation.data.length < MAX_ANIMATION_BYTES) {
      const { data, info } = animation;
      return { data, width: info.width, height: info.pageHeight ?? info.height };
    }
  }
  const { data, info } = await toWebp(open(input));
  return { data, width: info.width, height: info.height };
}

export const toMedia = ({ id, filename, width, height }: typeof media.$inferSelect): Media => ({
  id,
  url: `/uploads/${filename}`,
  width,
  height,
});

export async function storeImage(ownerId: string, input: Buffer): Promise<Media> {
  const image = await reencode(input).catch((error: unknown) => {
    // Whatever cannot be decoded is not an image we accept.
    throw error instanceof AppError ? error : new AppError("INVALID_IMAGE", 400);
  });

  const filename = `${randomUUID()}.webp`;
  const target = path.join(config.UPLOAD_DIR, filename);
  const temporary = `${target}.tmp`;
  try {
    await writeFile(temporary, image.data, { flag: "wx" });
    await rename(temporary, target);
    const [row] = await db
      .insert(media)
      .values({ ownerId, filename, sizeBytes: image.data.length, width: image.width, height: image.height })
      .returning();
    return toMedia(row);
  } catch (error) {
    await Promise.all([rm(temporary, { force: true }), rm(target, { force: true })]);
    throw error;
  }
}

/**
 * For an account that is about to go: images that others use pass to them, the
 * rest is removed. Returns the files to delete once the transaction is through.
 */
export async function releaseMedia(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], ownerId: string) {
  await tx.execute(sql`
    UPDATE media SET owner_id = quizzes.owner_id
    FROM questions JOIN quizzes ON quizzes.id = questions.quiz_id
    WHERE questions.media_id = media.id AND media.owner_id = ${ownerId} AND quizzes.owner_id <> ${ownerId}`);
  await tx.execute(sql`
    UPDATE media SET owner_id = quiz_runs.owner_id
    FROM quiz_run_questions JOIN quiz_runs ON quiz_runs.id = quiz_run_questions.run_id
    WHERE quiz_run_questions.question -> 'media' ->> 'url' = '/uploads/' || media.filename
      AND media.owner_id = ${ownerId} AND quiz_runs.owner_id <> ${ownerId}`);
  const rows = await tx.delete(media).where(eq(media.ownerId, ownerId)).returning({ filename: media.filename });
  return rows.map((row) => row.filename);
}

export const deleteFiles = (filenames: string[]) =>
  Promise.all(filenames.map((filename) => rm(path.join(config.UPLOAD_DIR, filename), { force: true })));

/** Removes images that no question and no stored result uses, once they are old enough to not be part of an unsaved quiz. */
export async function deleteUnusedMedia(now = Date.now()): Promise<number> {
  const unused = await db
    .delete(media)
    .where(
      and(
        lt(media.createdAt, new Date(now - UNUSED_AFTER_MS)),
        not(exists(db.select().from(questions).where(eq(questions.mediaId, media.id)))),
        not(
          exists(
            db
              .select()
              .from(quizRunQuestions)
              .where(sql`${quizRunQuestions.question} -> 'media' ->> 'url' = '/uploads/' || ${media.filename}`),
          ),
        ),
      ),
    )
    .returning({ filename: media.filename });
  await deleteFiles(unused.map(({ filename }) => filename));
  return unused.length;
}
