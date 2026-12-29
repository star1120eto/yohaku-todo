// 依存パッケージなしで PWA 用アイコン PNG を生成する。
// モチーフ: 紙色の背景に墨色の円相(えんそう)。
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync, readFileSync, readdirSync } from "node:fs";

const PAPER = [245, 243, 240];
const INK = [51, 49, 46];

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

// ring: 短辺に対する円相の半径の比。transparent: Android の前景用(背景を透明にする)。
function makePng(width, height = width, { ring = 0.32, transparent = false } = {}) {
  const cx = width / 2;
  const cy = height / 2;
  const unit = Math.min(width, height);
  const rOuter = unit * ring;
  const stroke = unit * ring * 0.14;
  // 円相: 右上に切れ目のあるリング
  const gapStart = -Math.PI / 3.2;
  const gapEnd = -Math.PI / 14;
  const channels = transparent ? 4 : 3;

  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * channels);
    row[0] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const angle = Math.atan2(dy, dx);
      const inGap = angle > gapStart && angle < gapEnd;
      // 縁を1ピクセル分なめらかにする
      const alpha = inGap ? 0 : Math.max(0, Math.min(1, stroke + 0.5 - Math.abs(Math.hypot(dx, dy) - rOuter)));
      const o = 1 + x * channels;
      for (let i = 0; i < 3; i++) {
        row[o + i] = transparent ? INK[i] : Math.round(PAPER[i] + (INK[i] - PAPER[i]) * alpha);
      }
      if (transparent) row[o + 3] = Math.round(alpha * 255);
    }
    rows.push(row);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = transparent ? 6 : 2; // color type: RGBA / RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync("public", { recursive: true });
for (const size of [192, 512]) {
  writeFileSync(`public/icon-${size}.png`, makePng(size));
  console.log(`public/icon-${size}.png`);
}
writeFileSync("public/apple-touch-icon.png", makePng(180));
console.log("public/apple-touch-icon.png");

// ネイティブアプリのアイコンと起動画面は、雛形の PNG を同じ寸法で描き直す
function redraw(path, options) {
  const png = readFileSync(path);
  writeFileSync(path, makePng(png.readUInt32BE(16), png.readUInt32BE(20), options));
}
const res = "android/app/src/main/res";
for (const dir of readdirSync(res)) {
  for (const file of readdirSync(`${res}/${dir}`).filter((f) => f.endsWith(".png"))) {
    if (file === "ic_launcher_foreground.png") redraw(`${res}/${dir}/${file}`, { ring: 0.21, transparent: true });
    else if (file.startsWith("ic_launcher")) redraw(`${res}/${dir}/${file}`);
    else if (file === "splash.png") redraw(`${res}/${dir}/${file}`, { ring: 0.16 });
  }
}
const assets = "ios/App/App/Assets.xcassets";
redraw(`${assets}/AppIcon.appiconset/AppIcon-512@2x.png`);
for (const file of readdirSync(`${assets}/Splash.imageset`)) {
  if (file.endsWith(".png")) redraw(`${assets}/Splash.imageset/${file}`, { ring: 0.08 });
}
console.log("native icons / splash screens");
