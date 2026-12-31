/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ['@x-nurse/ui', '@x-nurse/contracts', '@x-nurse/i18n'],
  poweredByHeader: false,
  // The release command keeps pages of the version before, which name the build (039, T-015).
  generateBuildId: () => process.env.PAGES_FINGERPRINT || null,
  // Next writes `localhost` in place of the 127.0.0.1 it listens on, takes the page of a language
  // for another server, and asks itself over the network: behind nginx that is a call over HTTPS to
  // a port without it, and every page answers 500. The address stays as it came (032/FR-004,
  // 035/FR-001).
  skipProxyUrlNormalize: true,
  // Next keeps a cached read in memory and then writes it below `.next/cache` too. On the server a
  // release is read-only, so each of those writes failed and filled the log (035/FR-016). The
  // public pages are files of their own (039/FR-001) and do not need that directory.
  experimental: { isrFlushToDisk: false },
  async redirects() {
    return [
      { source: '/entrar', destination: '/app/entrar', permanent: false },
      { source: '/criar-conta', destination: '/app/criar-conta', permanent: false },
      { source: '/confirmar', destination: '/app/confirmar', permanent: false },
      { source: '/confirmar-email', destination: '/app/confirmar-email', permanent: false },
      { source: '/confirmar-exclusao', destination: '/app/confirmar-exclusao', permanent: false },
      { source: '/esqueci-a-senha', destination: '/app/esqueci-a-senha', permanent: false },
      { source: '/recuperar-senha', destination: '/app/recuperar-senha', permanent: false },
      { source: '/profissional/senha', destination: '/app/profissional/senha', permanent: false },
      { source: '/insumos', destination: '/controle-de-danos', permanent: true },
      { source: '/insumos/:slug', destination: '/controle-de-danos/:slug', permanent: true },
      { source: '/guia/insumos', destination: '/guia/controle-de-danos', permanent: true },
      { source: '/p/agenda/:token', destination: '/app/p/agenda/:token', permanent: false },
    ];
  },
  async rewrites() {
    return [
      { source: '/app', destination: '/app/index.html' },
      { source: '/app/:path*', destination: '/app/index.html' },
    ];
  },
};
