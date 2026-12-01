import { mkdir, open, link, unlink, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

export async function writeNew(path, contents, mode = 0o644) {
  path = resolve(path);
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${randomUUID()}.tmp`;
  const handle = await open(tmp, 'wx', mode);
  try {
    await handle.writeFile(contents);
    await handle.sync();
  } finally { await handle.close(); }
  try { await link(tmp, path); } finally { await unlink(tmp); }
}
export const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
export function hiddenInput(prompt) {
  if (!process.stdin.isTTY) throw new Error('토큰이 없습니다. 실제 터미널에서 npm run draw -- auth 를 실행하세요.');
  return new Promise((resolveInput, reject) => {
    const wasRaw = process.stdin.isRaw;
    let value = '';
    process.stderr.write(prompt);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    function finish(error) {
      process.stdin.off('data', onData);
      process.stdin.setRawMode(wasRaw);
      process.stdin.pause();
      process.stderr.write('\n');
      error ? reject(error) : resolveInput(value.trim());
    }
    function onData(data) {
      for (const c of data.toString('utf8')) {
        if (c === '\u0003' || c === '\u0004') return finish(new Error('입력을 취소했습니다.'));
        if (c === '\r' || c === '\n') return finish();
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else if (c >= ' ' && c <= '~') value += c;
      }
    }
    process.stdin.on('data', onData);
  });
}
