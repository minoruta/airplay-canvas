#!/usr/bin/env node
const fs = require('node:fs');

// Clear the entire virtual framebuffer, using the kernel's actual stride/height.
// No Canvas, fonts, metadata FIFO or TypeScript build is required.
function clearFramebuffer(device = '/dev/fb1', io = fs) {
  if (!/^\/dev\/fb\d+$/.test(device)) {
    throw new Error('Specify a framebuffer device such as /dev/fb1');
  }
  const sysfs = `/sys/class/graphics/${device.slice(5)}`;
  const stride = Number(io.readFileSync(`${sysfs}/stride`, 'utf8').trim());
  const dimensions = io.readFileSync(`${sysfs}/virtual_size`, 'utf8').trim().split(',').map(Number);
  const [width, height] = dimensions;
  const size = stride * height;
  if (dimensions.length !== 2 || ![width, height, stride, size].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new Error(`Invalid framebuffer geometry for ${device}`);
  }
  const zeros = Buffer.alloc(Math.min(size, 65536));
  const fd = io.openSync(device, 'r+');
  try {
    for (let offset = 0; offset < size;) {
      const written = io.writeSync(fd, zeros, 0, Math.min(zeros.length, size - offset), offset);
      if (written <= 0) throw new Error(`Failed to clear ${device}`);
      offset += written;
    }
  } finally {
    io.closeSync(fd);
  }
  return size;
}

module.exports = { clearFramebuffer };

if (require.main === module) {
  const device = process.argv[2] ?? process.env.FB_DEVICE ?? '/dev/fb1';
  try {
    const bytes = clearFramebuffer(device);
    console.log(`Cleared ${device} (${bytes} bytes)`);
  } catch (error) {
    console.error(`Screen clear failed: ${error.message}`);
    process.exitCode = 1;
  }
}
