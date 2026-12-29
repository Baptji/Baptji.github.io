# Traduction

Une page à poser à côté de quelqu'un : ce qui est dit en français s'affiche en anglais, et l'inverse, sans rien régler.

**État : première version, commencée le 29/12/2026 dans une session en ligne. Pas publiée** : elle n'est que sur la branche
`claude/confident-ptolemy-lfyvq2`, pas sur `main`. À comparer avec les notes d'idées, qui n'étaient pas lisibles de là.

## Reprendre sur l'ordinateur

Dans le dossier du site :

    git fetch origin claude/confident-ptolemy-lfyvq2
    git switch claude/confident-ptolemy-lfyvq2
    python3 -m http.server

puis http://localhost:8000/traduction/ dans Chrome (le micro exige `localhost` ou https). Vérifications :
http://localhost:8000/traduction/tests.html. Pour revenir au site : `git switch main`.

Attention : `publier.sh` fait `git add -A` et envoie la branche courante ; revenir sur `main` avant de s'en servir.
Fusionner cette branche dans `main` mettrait l'app en ligne.

## Fonctionnement

micro (`js/capteur.js`) → 16 kHz et découpage en phrases (`js/son.js`) → `js/moteur.js` (worker) → fil à l'écran (`js/app.js`)

- Écoute et reconnaissance de la langue : Whisper (tiny, base ou small selon « Précision »), sur la carte graphique si le navigateur
  offre WebGPU, sinon sur le processeur.
- Traduction : OPUS-MT, un modèle par sens, sur le processeur.
- Tout tourne sur l'appareil, sans clé ni abonnement. Les modèles viennent de Hugging Face au premier lancement
  (≈ 290 Mo sur processeur, ≈ 420 Mo avec WebGPU en précision normale) et restent dans le cache du navigateur.

## Mesuré (29/12/2026, Chromium, processeur seul, 4 cœurs)

Whisper base : 4 à 6 s par phrase sur un fil ; 2,6 à 3,7 s sur plusieurs fils ; traduction : 0,2 à 1 s.
Trop lent pour du vrai direct : tout dépend de WebGPU, **pas encore essayé**.

## Essayé, pas essayé

- Essayé dans Chromium : la chaîne entière, avec deux enregistrements de vraies voix (un anglais, un français) dans un faux micro ;
  le chargement depuis les vraies adresses ; `tests.html` (18/18).
- Pas essayé : WebGPU, Mac, iPhone, vrai micro dans une vraie pièce, lecture à voix haute, précisions « rapide » et « fine ».

## Mac ou iPhone

- Mac : le plus prometteur (WebGPU dans Chrome, ou Safari 26). Si le texte s'affiche pendant que la personne parle, la machine
  suit : la relecture en direct ne s'active que si un passage de Whisper dure moins de 1,5 s.
- iPhone 13 Pro : a un GPU, utilisable par Safari à partir d'iOS 26. Risque : la mémoire, Safari peut fermer la page. Commencer par
  « rapide ». Il faut une adresse https, donc une mise en ligne ou un tunnel.
- Si la page est trop lourde pour l'iPhone : une app native avec la reconnaissance vocale et la traduction d'Apple, plus légères.
  À régler alors : la détection de la langue, que la reconnaissance d'Apple ne ferait pas d'elle-même (à vérifier).

## À faire

- [ ] Essayer avec WebGPU sur l'ordinateur : vitesse, et passage au `small` si elle le permet.
- [ ] Essayer sur téléphone (mémoire, vitesse, micro).
- [ ] Sans WebGPU : plusieurs fils (il faut les en-têtes COOP/COEP, que GitHub Pages n'envoie pas ; un service worker peut les ajouter).
- [ ] Découpage : un vrai détecteur de voix (Silero) à la place du niveau sonore, pour les lieux bruyants.
- [ ] Pauses : une phrase coupée par un long silence est traduite en deux morceaux, et Whisper base saute parfois un mot isolé
      après une pause (« J'adore. J'aime. » → « J'adore ! »). Réglage `silence` dans `js/son.js`.
- [ ] Icône, puis bloc sur l'accueil et `outils/versions.py`.
