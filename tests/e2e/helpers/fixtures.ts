import sharp from 'sharp';

const MINIO_HEALTH_URL = `${(process.env.S3_ENDPOINT ?? 'http://127.0.0.1:19000').replace(/\/$/, '')}/minio/health/ready`;

export async function isMinioAvailable(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      const res = await fetch(MINIO_HEALTH_URL, { signal: controller.signal, cache: 'no-store' });
      return res.ok;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

export async function createSyntheticBookPng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 400,
      height: 300,
      channels: 3,
      background: { r: 22, g: 60, b: 50 },
    },
  })
    .png()
    .toBuffer();
}
