'use strict';
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, 'fresh-server.js');
const destDir = path.join(__dirname, 'dist', 'src');
const dest = path.join(destDir, 'main.js');

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, dest);
console.log('✅ Built zero-MongoDB fresh backend -> dist/src/main.js');
