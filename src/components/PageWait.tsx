import { Suspense } from "react";

/** La forme d'une page : une scène, un titre, des lignes. */
export function PageShape() {
  return (
    <>
      <div className="sk sk-arena" />
      <div className="sk sk-title" />
      <div className="sk sk-row" />
      <div className="sk sk-row" />
      <div className="sk sk-row" />
    </>
  );
}

/**
 * Au premier chargement, la forme ne se montre que si elle sert. Le contenu suit souvent d'un souffle, et un téléphone
 * qui affiche la forme puis lance React ne le montre alors qu'une à deux secondes plus tard. Deux gestes l'évitent.
 *
 * 1. React retient un contenu déjà arrivé jusqu'à 300 ms après avoir montré sa forme, dont il note l'heure dans `$RT`.
 *    Cette heure lui est donnée très ancienne : il met le contenu en place aussitôt reçu. Entre 2 et 2,3 s, il
 *    attendrait quand même : sans heure, il prend l'image suivante.
 * 2. Le premier affichage attend le contenu : jusqu'à ce qu'il soit en place (React écrit alors `$RT`), un quart de
 *    seconde si le serveur tarde, deux secondes quoi qu'il arrive. Le lien vise un repère qui n'existe pas, le seul
 *    qu'un navigateur attende sans le trouver trop tôt. Safari ne connaît pas `rel="expect"` : il montre la forme.
 *
 * À placer dans l'en-tête du document, seul endroit où le lien agit. Si React change de façon de faire, on ne perd que
 * ces délais (tests/next16.test.ts prévient).
 */
export const FIRST_PAINT =
  "(function(){var d=document,l=d.createElement('link');function go(){l.remove()}" +
  "l.rel='expect';l.href='#fin-du-document';l.setAttribute('blocking','render');d.head.appendChild(l);" +
  "setTimeout(function(){var n=performance.getEntriesByType('navigation')[0];if(!(n&&n.responseEnd))go()},250);setTimeout(go,2000);" +
  "Object.defineProperty(window,'$RT',{get:function(){var a=performance.now();return a>2000&&a<2300?null:-1e9}," +
  "set:function(){Promise.resolve().then(function(){if(d.querySelector('main')&&!d.querySelector('main [data-attente]'))go()})}})})()";

/**
 * Le contenu d'une page, fait à la demande : il lit les réglages de l'appareil, les données du moment et l'heure.
 * Tout le reste part aussitôt, avec cette forme à sa place. `data-attente` dit aux animations que la page n'est
 * pas encore là (lib/motion/page.ts).
 */
export function PageWait({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div data-attente className="page-wait" aria-busy="true" aria-label="Chargement">
          <PageShape />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
