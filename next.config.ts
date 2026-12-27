import path from "node:path";
import type { NextConfig } from "next";
import { COMMON_MARK, COMMON_SECONDS } from "./src/lib/common-page";

const nextConfig: NextConfig = {
  // Un package-lock.json traîne dans le dossier utilisateur : on fixe la racine du projet.
  outputFileTracingRoot: path.join(__dirname),
  turbopack: { root: path.join(__dirname) },
  // Chaque page a deux parties : sa forme, prête d'avance et servie aussitôt, puis son contenu, fait à la demande avec
  // les réglages de l'appareil et les données du moment (components/PageWait.tsx).
  cacheComponents: true,
  // Un lien visible précharge la forme de sa page, une seule fois par sorte de page.
  partialPrefetching: true,
  async headers() {
    return [
      {
        // Le navigateur doit toujours revérifier le service worker : c'est lui
        // qui décide de ce qui est servi hors connexion.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
      {
        // La page d'accueil commune (src/lib/common-page.ts), la seule que le CDN garde : 30 secondes, et
        // jamais la réponse à une demande qui porte un cookie, quel qu'il soit.
        source: "/commune",
        missing: [{ type: "header", key: "cookie" }],
        headers: [
          { key: "Vercel-CDN-Cache-Control", value: `s-maxage=${COMMON_SECONDS}` },
          { key: COMMON_MARK, value: "1" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
