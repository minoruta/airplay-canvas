const { test } = require('node:test');
const assert = require('node:assert/strict');
const { clearFramebuffer } = require('../scripts/clear-screen.cjs');

function framebuffer({ stride = '1280', size = '320,240', fail = false } = {}) {
  const output = Buffer.alloc(1280 * 240, 255);
  const calls = [];
  return {
    output, calls,
    readFileSync: (path) => path.endsWith('/stride') ? stride : size,
    openSync: (path, flags) => { calls.push([path, flags]); return 7; },
    writeSync: (fd, bytes, start, length, offset) => {
      if (fail) throw new Error('Write failed');
      // Simulate partial writes, too.
      const written = Math.min(length, 12345);
      bytes.copy(output, offset, start, start + written);
      return written;
    },
    closeSync: (fd) => calls.push(['close', fd]),
  };
}

test('clears all framebuffer bytes, including partial writes', () => {
  const io = framebuffer();
  assert.equal(clearFramebuffer('/dev/fb1', io), io.output.length);
  assert.ok(io.output.every(byte => byte === 0));
  assert.deepEqual(io.calls, [['/dev/fb1', 'r+'], ['close', 7]]);
});

test('rejects invalid geometry and non-framebuffer paths before opening', () => {
  const io = framebuffer({ stride: 'invalid' });
  assert.throws(() => clearFramebuffer('/dev/fb1', io), /geometry/);
  assert.throws(() => clearFramebuffer('/tmp/file', io), /framebuffer device/);
  assert.equal(io.calls.length, 0);
});

test('closes the framebuffer when writing fails', () => {
  const io = framebuffer({ fail: true });
  assert.throws(() => clearFramebuffer('/dev/fb1', io), /Write failed/);
  assert.deepEqual(io.calls.at(-1), ['close', 7]);
});
