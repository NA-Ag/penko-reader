import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/**
 * Writes a Content Security Policy into the built page. Only the app's own files and the
 * inline scripts already in index.html (allowed by their hash) can run, so code hidden in
 * an opened file stays inert. Not applied by the dev server, which needs inline scripts.
 */
export function contentPolicy(extra: Record<string, string> = {}): Plugin {
  return {
    name: 'penko-content-policy',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
          .map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
        const rules: Record<string, string> = {
          'default-src': "'self'",
          'script-src': ["'self'", ...inline].join(' '),
          'style-src': "'self' 'unsafe-inline'",
          'img-src': "'self' data: blob:",
          'font-src': "'self' data: blob:",
          'media-src': "'self' data: blob:",
          'connect-src': "'self' data: blob:",
          'worker-src': "'self' blob:",
          'object-src': "'none'",
          'base-uri': "'none'",
          'form-action': "'none'",
          ...extra,
        };
        const policy = Object.entries(rules).map(([name, value]) => `${name} ${value}`).join('; ');
        const withoutOld = html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/i, '');
        return withoutOld.replace(/<meta charset="[^"]*"\s*\/?>/i, tag => `${tag}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}
