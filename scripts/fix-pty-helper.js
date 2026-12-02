import { access, chmod } from 'node:fs/promises';
import path from 'node:path';

if (process.platform !== 'win32') {
  const candidates = [
    path.resolve('node_modules/node-pty/prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper'),
    path.resolve('node_modules/node-pty/build/Release/spawn-helper')
  ];

  for (const helper of candidates) {
    try {
      await access(helper);
      await chmod(helper, 0o755);
      console.log(`Enabled node-pty helper: ${path.relative(process.cwd(), helper)}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}
