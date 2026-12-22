/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['three'],
  // Une seule page de présentation : l'ancienne adresse mène à l'accueil.
  redirects: async () => [{ source: '/decouvrir.html', destination: '/accueil', permanent: false }],
};

export default nextConfig;
