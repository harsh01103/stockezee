const backend = new URL(process.env.AZURE_API_ORIGIN || '');
if (backend.protocol !== 'https:' || backend.href !== backend.origin + '/') {
  throw new Error('Set AZURE_API_ORIGIN to the HTTPS origin of the private dashboard gateway.');
}

export const config = {
  framework: 'vite',
  installCommand: 'npm ci',
  buildCommand: 'VITE_READ_ONLY_FEED=true npm run build',
  outputDirectory: 'dist',
  rewrites: [{ source: '/api/:path*', destination: backend.origin + '/api/:path*' }],
  headers: [{ source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] }],
};
