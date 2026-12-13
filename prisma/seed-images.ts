// Gambar contoh untuk seeder, disimpan di bucket MinIO milik aplikasi (bukan layanan luar).
// File sumber ada di prisma/seed-assets/. Key-nya tetap, jadi seed boleh diulang: objek yang
// sama cukup ditimpa. Bucket tetap privat; aplikasi membuka gambar lewat temporary URL.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getS3Client, getStorageConfig, storageFolderPrefix } from "@/lib/storage";

const SEED_IMAGE_FILES = {
  campus: "kampus.png",
  parking: "parkiran-penuh.png",
  airConditioner: "ac-mati.png",
  trash: "tumpukan-sampah.png",
  pothole: "jalan-berlubang.png",
  crack: "dinding-retak.png",
  rust: "pagar-berkarat.png"
} as const;

export type SeedImageName = keyof typeof SEED_IMAGE_FILES;

const ASSET_DIR = path.join(__dirname, "seed-assets");

/** Object key gambar contoh, di folder upload resmi "general" (lihat lib/storage.ts). */
export function seedImageKey(name: SeedImageName) {
  return `${storageFolderPrefix("general")}/seed-${SEED_IMAGE_FILES[name]}`;
}

export const SEED_IMAGE_KEYS = Object.fromEntries(
  (Object.keys(SEED_IMAGE_FILES) as SeedImageName[]).map((name) => [name, seedImageKey(name)])
) as Record<SeedImageName, string>;

export async function uploadSeedImages() {
  const config = getStorageConfig();
  if (!config.bucket || !config.endpoint) {
    throw new Error("Storage belum dikonfigurasi (AWS_ENDPOINT / AWS_BUCKET). Jalankan: docker compose up -d minio minio-init");
  }

  const client = getS3Client();
  await Promise.all(
    (Object.entries(SEED_IMAGE_FILES) as [SeedImageName, string][]).map(async ([name, file]) => {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: seedImageKey(name),
          Body: await readFile(path.join(ASSET_DIR, file)),
          ContentType: "image/png"
        })
      );
    })
  );
  return Object.keys(SEED_IMAGE_FILES).length;
}
