# Traduction

Une page à poser à côté de quelqu'un : ce qui est dit en français s'affiche en anglais, et l'inverse, sans rien régler.

Essayer : `python3 -m http.server` à la racine du site, puis http://localhost:8000/traduction/ (le micro exige `localhost` ou https).
Vérifications : `traduction/tests.html`.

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

## À faire

- [ ] Essayer avec WebGPU sur l'ordinateur : vitesse, et passage au `small` si elle le permet.
- [ ] Essayer sur téléphone (mémoire, vitesse, micro).
- [ ] Sans WebGPU : plusieurs fils (il faut les en-têtes COOP/COEP, que GitHub Pages n'envoie pas ; un service worker peut les ajouter).
- [ ] Découpage : un vrai détecteur de voix (Silero) à la place du niveau sonore, pour les lieux bruyants.
- [ ] Pauses : une phrase coupée par un long silence est traduite en deux morceaux, et Whisper base saute parfois un mot isolé
      après une pause (« J'adore. J'aime. » → « J'adore ! »). Réglage `silence` dans `js/son.js`.
- [ ] Icône, puis bloc sur l'accueil et `outils/versions.py`.
