import type { RGB } from '../types';

function clampByte(n: number): number {
  return Math.min(255, Math.max(0, Math.round(n)));
}

function rgbDistance(a: RGB, b: RGB): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function colorSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

function boostForLed(c: RGB): RGB {
  const max = Math.max(c.r, c.g, c.b);
  if (max === 0) return { r: 255, g: 180, b: 120 };
  if (max >= 210) return c;
  const scale = Math.min(2.2, 235 / max);
  return {
    r: clampByte(c.r * scale),
    g: clampByte(c.g * scale),
    b: clampByte(c.b * scale),
  };
}

/**
 * Extracts up to `count` distinct harmonious RGB colors from an image file
 * completely offline using an in-memory Canvas.
 */
export function extractPaletteFromImage(file: File, count = 4): Promise<RGB[]> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        URL.revokeObjectURL(objectUrl);

        interface Bucket {
          count: number;
          weight: number;
          rSum: number;
          gSum: number;
          bSum: number;
        }

        // Quantize to 24-step buckets so close shades merge cleanly
        const buckets = new Map<string, Bucket>();
        for (let i = 0; i < data.length; i += 4) {
          const alpha = data[i + 3];
          if (alpha < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 2;
          // Skip near-black and near-white pixels unless everything is neutral
          if (lum < 22 || lum > 246) continue;

          const sat = colorSaturation(r, g, b);
          const weight = 0.25 + sat * 2.4;
          const key = `${Math.floor(r / 24)}-${Math.floor(g / 24)}-${Math.floor(b / 24)}`;
          const existing = buckets.get(key);
          if (existing) {
            existing.count += 1;
            existing.weight += weight;
            existing.rSum += r * weight;
            existing.gSum += g * weight;
            existing.bSum += b * weight;
          } else {
            buckets.set(key, {
              count: 1,
              weight,
              rSum: r * weight,
              gSum: g * weight,
              bSum: b * weight,
            });
          }
        }

        const sorted = Array.from(buckets.values())
          .sort((a, b) => b.weight - a.weight)
          .map((bk) => ({
            r: clampByte(bk.rSum / bk.weight),
            g: clampByte(bk.gSum / bk.weight),
            b: clampByte(bk.bSum / bk.weight),
          }));

        const picked: RGB[] = [];
        for (const candidate of sorted) {
          if (picked.every((p) => rgbDistance(p, candidate) >= 58)) {
            picked.push(boostForLed(candidate));
            if (picked.length >= count) break;
          }
        }

        // Relax distance threshold if the photo has a monochromatic mood
        if (picked.length < Math.min(2, count)) {
          for (const candidate of sorted) {
            if (picked.every((p) => rgbDistance(p, candidate) >= 24)) {
              picked.push(boostForLed(candidate));
              if (picked.length >= count) break;
            }
          }
        }

        if (picked.length < 2) {
          resolve([
            { r: 255, g: 132, b: 64 },
            { r: 64, g: 176, b: 255 },
          ]);
          return;
        }

        resolve(picked.slice(0, count));
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err instanceof Error ? err : new Error('Failed to extract palette'));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image'));
    };

    img.src = objectUrl;
  });
}
