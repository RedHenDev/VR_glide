const fs = require('node:fs');
const path = require('node:path');
const jpeg = require('jpeg-js');
const { createSkyPixels } = require('../world-atmosphere');

const width = 1024;
const height = 512;
const image = { data: Buffer.from(createSkyPixels(width, height)), width, height };
const output = path.join(__dirname, '..', 'sky-painted.jpg');
fs.writeFileSync(output, jpeg.encode(image, 90).data);
console.log(`Wrote ${output}`);