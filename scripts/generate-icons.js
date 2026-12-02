import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const SOURCE_IMAGE = path.resolve('public/assets/aistudio/file_00000000fd4c8208a30b1c1ec4eaafb7_9b781fe8.png');

async function main() {
  if (!fs.existsSync(SOURCE_IMAGE)) {
    console.error('Source image not found:', SOURCE_IMAGE);
    process.exit(1);
  }

  console.log('Reading source image from:', SOURCE_IMAGE);

  // 1. Generate Web Icons in public/
  const publicDir = path.resolve('public');
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  // Copy/save master logo as logo-audis.png
  await sharp(SOURCE_IMAGE)
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'logo-audis.png'));

  // favicon.png (32x32 & 64x64)
  await sharp(SOURCE_IMAGE)
    .resize(64, 64)
    .png()
    .toFile(path.join(publicDir, 'favicon.png'));

  // favicon.ico (fallback as 32x32 png / ico)
  await sharp(SOURCE_IMAGE)
    .resize(32, 32)
    .png()
    .toFile(path.join(publicDir, 'favicon.ico'));

  // apple-touch-icon (180x180)
  await sharp(SOURCE_IMAGE)
    .resize(180, 180)
    .png()
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));

  // icon-192.png (192x192)
  await sharp(SOURCE_IMAGE)
    .resize(192, 192)
    .png()
    .toFile(path.join(publicDir, 'icon-192.png'));

  // icon-512.png (512x512)
  await sharp(SOURCE_IMAGE)
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'icon-512.png'));

  console.log('✓ Web icons generated in public/');

  // 2. Generate Android Mipmap Icons
  const androidResDir = path.resolve('android/app/src/main/res');
  if (fs.existsSync(androidResDir)) {
    const mipmapSizes = [
      { dir: 'mipmap-mdpi', size: 48 },
      { dir: 'mipmap-hdpi', size: 72 },
      { dir: 'mipmap-xhdpi', size: 96 },
      { dir: 'mipmap-xxhdpi', size: 144 },
      { dir: 'mipmap-xxxhdpi', size: 192 }
    ];

    for (const item of mipmapSizes) {
      const targetDir = path.join(androidResDir, item.dir);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      // Standard square/rounded launcher icon
      await sharp(SOURCE_IMAGE)
        .resize(item.size, item.size)
        .png()
        .toFile(path.join(targetDir, 'ic_launcher.png'));

      // Circular/round icon
      // Create circular mask for round launcher
      const radius = item.size / 2;
      const circleSvg = Buffer.from(
        `<svg width="${item.size}" height="${item.size}"><circle cx="${radius}" cy="${radius}" r="${radius}" fill="#000" /></svg>`
      );

      await sharp(SOURCE_IMAGE)
        .resize(item.size, item.size)
        .composite([{ input: circleSvg, blend: 'dest-in' }])
        .png()
        .toFile(path.join(targetDir, 'ic_launcher_round.png'));

      console.log(`✓ Generated ${item.dir} (${item.size}x${item.size})`);
    }

    // Generate Adaptive Icon Foreground (432x432 with safe zone padding)
    const drawableDir = path.join(androidResDir, 'drawable');
    if (!fs.existsSync(drawableDir)) {
      fs.mkdirSync(drawableDir, { recursive: true });
    }

    // Adaptive icon foreground: resize logo to 260x260 inside 432x432 transparent canvas
    const innerLogo = await sharp(SOURCE_IMAGE)
      .resize(260, 260, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toBuffer();

    await sharp({
      create: {
        width: 432,
        height: 432,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      }
    })
      .composite([{ input: innerLogo, gravity: 'center' }])
      .png()
      .toFile(path.join(drawableDir, 'ic_launcher_foreground.png'));

    // Splash screen PNG
    await sharp(SOURCE_IMAGE)
      .resize(200, 200, { fit: 'contain' })
      .png()
      .toFile(path.join(drawableDir, 'splash_logo.png'));

    console.log('✓ Android drawable launcher foreground and splash generated');
  }

  console.log('All icons generated successfully!');
}

main().catch(console.error);
