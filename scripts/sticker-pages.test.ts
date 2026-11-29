// Runs the redirect scripts of web/public/404.html and the generated c/<CODE>/index.html in a vm with a fake
// browser location, to prove where a phone camera ends up.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { stickerPageHtml } from './sticker-pages.ts';

const page404 = readFileSync(new URL('../web/public/404.html', import.meta.url), 'utf8');

function run(html: string, pathname: string) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
  const el = () => ({ href: '', textContent: '' });
  const els: Record<string, ReturnType<typeof el>> = { open: el(), title: el(), hint: el() };
  const replaced: string[] = [];
  vm.runInNewContext(script, {
    location: { pathname, replace: (u: string) => replaced.push(u) },
    document: { getElementById: (id: string) => els[id] },
  });
  return { replaced, els };
}

describe('404.html sticker redirect', () => {
  it.each([
    ['/hogc-board-games/c/CDN-B', 'c_CDN-B'],
    ['/hogc-board-games/c/cdn-b', 'c_CDN-B'],
    ['/hogc-board-games/c/cdn-b/', 'c_CDN-B'],
    ['/hogc-board-games/c/NEW-A', 'c_NEW-A'],
    ['/hogc-board-games/c/nfr-19', 'c_NFR-19'],
  ])('%s → Telegram with %s', (path, param) => {
    const { replaced, els } = run(page404, path);
    expect(replaced).toEqual([`https://t.me/hogc_boardgames_bot?startapp=${param}`]);
    expect(els.open!.href).toBe(replaced[0]);
  });

  it.each(['/hogc-board-games/c/%3Cscript%3E', '/hogc-board-games/c/' + 'A'.repeat(13), '/hogc-board-games/c/a_b'])(
    'a malformed code %s does not redirect',
    (path) => {
      const { replaced, els } = run(page404, path);
      expect(replaced).toEqual([]);
      expect(els.title!.textContent).toBe("We don't know this sticker");
    },
  );

  it('any other missing page says so', () => {
    const { replaced, els } = run(page404, '/hogc-board-games/nope');
    expect(replaced).toEqual([]);
    expect(els.title!.textContent).toBe('Page not found');
  });

  it('is not indexed by search engines', () => {
    expect(page404).toContain('<meta name="robots" content="noindex">');
  });
});

describe('generated c/<CODE>/index.html', () => {
  it('redirects to the bot with the code, has a fallback link, and is noindex', () => {
    const html = stickerPageHtml('CDN-B');
    const { replaced } = run(html, '/hogc-board-games/c/CDN-B/');
    expect(replaced).toEqual(['https://t.me/hogc_boardgames_bot?startapp=c_CDN-B']);
    expect(html).toContain('href="https://t.me/hogc_boardgames_bot?startapp=c_CDN-B"');
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain('<meta http-equiv="refresh" content="0; url=https://t.me/hogc_boardgames_bot?startapp=c_CDN-B">');
  });
});
