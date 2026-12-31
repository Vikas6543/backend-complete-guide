// Stops with a clear message when npm runs these scripts on an old Node.js.
const major = Number(process.versions.node.split('.')[0]);
if (major < 24) {
  console.error(`This module needs Node.js 24 or later, but npm is using ${process.version}
from ${process.execPath}

If "node -v" shows a newer version, an npm package named "node" is overriding it.
See "Troubleshooting" in 01-javascript-typescript/README.md.`);
  process.exit(1);
}
