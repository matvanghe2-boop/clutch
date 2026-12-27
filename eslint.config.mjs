import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Arrivées avec Next 16. Elles préparent au compilateur React, que Clutch n'utilise pas, et prennent l'heure lue
    // par une page serveur pour une faute : elles avertissent sans bloquer.
    rules: {
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  globalIgnores([
    "node_modules/**",
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Copies des scripts du réseau Orbit : ils se corrigent dans le dépôt Orbit.
    "public/orbit-*.js",
  ]),
]);
