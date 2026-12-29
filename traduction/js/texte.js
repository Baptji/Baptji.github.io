// Whisper, sur du bruit, récite des génériques de sous-titres appris par cœur : on les jette.
const FANTOMES = [
  /sous-titr(es|age)/i, /amara\.org/i, /radio-canada/i, /merci d'avoir regardé/i, /abonnez-vous/i,
  /thanks? (you )?for watching/i, /subtitles? by/i, /please subscribe/i,
];
/// Texte prêt à afficher, ou '' s'il n'y a rien de dit.
export function nettoyer(brut) {
  const t = brut.replace(/[[(*♪][^\])*♪]*[\])*♪]/g, ' ').replace(/\s+/g, ' ').trim();   // [Musique], (rires), *bruit*
  if (!/[\p{L}\p{N}]/u.test(t) || FANTOMES.some((f) => f.test(t))) return '';
  const mots = t.toLowerCase().split(' ');
  if (mots.length >= 8 && new Set(mots).size <= mots.length / 5) return '';   // boucle « oui oui oui oui… »
  return t;
}
/// Découpe en phrases : les modèles de traduction en oublient quand on leur en donne plusieurs à la fois.
export const phrases = (t) => t.match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|$|[.!?…]+)/g)?.reduce((l, p) => {
  // « 3.5 » ou « M. Martin » ne finissent pas une phrase
  if (l.length && (!/\s/.test(p[0]) || /(^|\s)(M|MM|Mr|Mrs|Ms|Dr|St)\.$/.test(l.at(-1)))) l[l.length - 1] += p; else l.push(p);
  return l;
}, []).map((p) => p.trim()).filter(Boolean) ?? [];
