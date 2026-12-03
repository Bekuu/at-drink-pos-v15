const zlib = require('zlib');

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createAtDrinkIcon(size) {
  const rowSize = 1 + size * 3;
  const raw = Buffer.alloc(size * rowSize);

  for (let y = 0; y < size; y++) {
    const rowOffset = y * rowSize;
    raw[rowOffset] = 0;
    const ny = y / size;

    for (let x = 0; x < size; x++) {
      const nx = x / size;
      // Warna dasar #1c2e24 sesuai manifest.json
      let r = 28;
      let g = 46;
      let b = 36;

      // Huruf A
      const isALeft = Math.abs((nx - 0.36) + (ny - 0.33) * 0.34) < 0.032 && ny >= 0.33 && ny <= 0.67;
      const isARight = Math.abs((nx - 0.36) - (ny - 0.33) * 0.34) < 0.032 && ny >= 0.33 && ny <= 0.67;
      const isABar = ny >= 0.52 && ny <= 0.57 && nx >= 0.28 && nx <= 0.44;

      // Huruf T
      const isTTop = ny >= 0.33 && ny <= 0.39 && nx >= 0.53 && nx <= 0.77;
      const isTStem = nx >= 0.62 && nx <= 0.68 && ny >= 0.33 && ny <= 0.67;

      if (isALeft || isARight || isABar || isTTop || isTStem) {
        r = 255;
        g = 255;
        b = 255;
      }

      const px = rowOffset + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

exports.handler = async (event) => {
  const qs = event.queryStringParameters || {};
  const size = Number(qs.size) === 512 ? 512 : 192;
  const png = createAtDrinkIcon(size);

  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
    body: png.toString('base64'),
    isBase64Encoded: true,
  };
};
