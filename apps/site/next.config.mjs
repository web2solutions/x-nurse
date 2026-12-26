/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ['@x-nurse/ui', '@x-nurse/contracts', '@x-nurse/i18n'],
  poweredByHeader: false,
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
