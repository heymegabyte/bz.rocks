import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const icons = [
  ...readdirSync(publicDir).filter(name =>
    /^(?:favicon(?:-\d+x\d+)?\.(?:svg|ico|png)|apple-touch-icon(?:-\d+x\d+|-precomposed)?\.png|android-chrome-\d+x\d+\.png|mstile-150x150\.png|safari-pinned-tab\.svg|browserconfig\.xml|site\.webmanifest)$/.test(
      name
    )
  ),
  ...readdirSync(join(publicDir, 'art'))
    .filter(name => /^(?:bz-app-icon(?:-\d+|-maskable-1024)?|icon-\d+)\.png$/.test(name))
    .map(name => `art/${name}`)
];
const staging = mkdtempSync(join(tmpdir(), 'bz-brand-icons-'));
const host = 'bz.rocks';

try {
  const assets = join(staging, 'public');
  for (const icon of icons) {
    const destination = join(assets, icon);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(publicDir, icon), destination);
  }
  writeFileSync(
    join(assets, '_headers'),
    '/*\n  Cache-Control: public, max-age=0, must-revalidate\n  X-Content-Type-Options: nosniff\n'
  );
  const paths = icons.map(icon => `/${icon}`);
  // Cloudflare matches route patterns against the full URL, including its query.
  // Route the versioned forms here, then restrict servicing to the exact paths.
  writeFileSync(
    join(staging, 'worker.mjs'),
    `
const iconPaths = new Set(${JSON.stringify(paths)});
export default {
  fetch(request, env) {
    if ((request.method === 'GET' || request.method === 'HEAD')
      && iconPaths.has(new URL(request.url).pathname)) {
      return env.ASSETS.fetch(request);
    }
    return fetch(request);
  }
};
`
  );
  const config = join(staging, 'wrangler.json');
  writeFileSync(
    config,
    JSON.stringify({
      name: 'bz-rocks-brand-icons',
      compatibility_date: '2026-10-01',
      main: './worker.mjs',
      workers_dev: false,
      preview_urls: false,
      assets: {
        directory: './public',
        binding: 'ASSETS',
        run_worker_first: true,
        not_found_handling: 'none'
      },
      routes: paths.map(path => ({ pattern: `${host}${path}*`, zone_name: host }))
    })
  );
  execFileSync(process.execPath, [wrangler, 'deploy', '--config', config, ...process.argv.slice(2)], {
    stdio: 'inherit'
  });
} finally {
  rmSync(staging, { recursive: true, force: true });
}
