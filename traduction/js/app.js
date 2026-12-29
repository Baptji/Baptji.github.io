// L'enchaînement : micro → phrases (son.js) → moteur (moteur.js) → fil à l'écran.
import { Decoupeur, Reechantillonneur, FREQ } from './son.js';

const $ = (q) => document.querySelector(q);
const bouton = $('#ecouter'), etat = $('#etat'), fil = $('#fil'), precision = $('#precision'), voix = $('#voix');
const LANGUES = { fr: 'français', en: 'anglais' }, AUTRE = { fr: 'en', en: 'fr' };
let moteur = null, pret = null, micro = null, verrou = null, vus = 0;
let phrase = 0, attente = 0, provisoire = false, dernierEssai = 0, dureeEcoute = Infinity;

const memoire = { lire: (c) => { try { return localStorage.getItem(c); } catch { return null; } },
  ecrire: (c, v) => { try { localStorage.setItem(c, v); } catch { /* navigation privée */ } } };
precision.value = memoire.lire('traduction.precision') || 'normale';
voix.checked = memoire.lire('traduction.voix') === '1';
voix.onchange = () => { memoire.ecrire('traduction.voix', voix.checked ? '1' : '0'); if (!voix.checked) speechSynthesis.cancel(); };
precision.onchange = () => { memoire.ecrire('traduction.precision', precision.value); moteur?.terminate(); moteur = pret = null; };

const dire = (t) => { etat.textContent = t; };

function preparer() {
  return pret ??= new Promise((ok, non) => {
    dire('Chargement…');
    moteur = new Worker(`js/moteur.js${location.search}`, { type: 'module' });
    const rater = (m) => { moteur?.terminate(); moteur = pret = null; non(new Error(m)); };
    moteur.onerror = () => rater('Le moteur de traduction ne se charge pas. Vérifiez la connexion.');
    moteur.onmessage = ({ data: m }) => {
      if (m.type === 'present') moteur.postMessage({ type: 'charger', precision: precision.value });
      else if (m.type === 'progres') dire(`Chargement des modèles : ${Math.round(m.fait / 1e6)} Mo sur ${Math.round(m.total / 1e6)}`);
      else if (m.type === 'pret') { document.body.dataset.materiel = m.materiel; dureeEcoute = m.duree; ok(); }
      else if (m.type === 'texte') recevoir(m);
      else if (m.type === 'erreur' && m.pendant === 'charger') rater(`Chargement impossible : ${m.message}`);
      else if (m.type === 'erreur') { console.error(m.message); finir(m.id); }
    };
  });
}

// ——— les phrases ———
function envoyer(audio, finale) {
  const id = phrase;
  if (finale) { phrase++; attente++; } else provisoire = true;
  moteur.postMessage({ type: 'phrase', id, finale, audio }, [audio.buffer]);
}
/// En direct : la phrase ouverte est relue au fil de l'eau, quand le moteur n'a rien d'autre à faire. Sur une machine lente (un
/// passage de Whisper dure plus d'une seconde et demie), on s'en passe : la relecture retarderait la phrase finie.
function relire(decoupeur) {
  if (provisoire || attente || dureeEcoute > 1500 || performance.now() - dernierEssai < 600) return;
  const audio = decoupeur.enCours();
  if (audio && audio.length > FREQ) { dernierEssai = performance.now(); envoyer(audio, false); }
}
const bloc = (id) => document.getElementById(`p${id}`);
function finir(id) { attente = Math.max(0, attente - (id < phrase ? 1 : 0)); }

function recevoir(m) {
  dureeEcoute = m.duree;
  if (m.finale) finir(m.id); else { provisoire = false; if (m.id < phrase) return; }   // la version finale arrive : inutile
  let b = bloc(m.id);
  if (!m.original) { if (m.finale) b?.remove(); return; }
  const enBas = fil.scrollHeight - fil.scrollTop - fil.clientHeight < 120;
  if (!b) {
    b = document.createElement('article'); b.id = `p${m.id}`;
    b.append(document.createElement('p'), document.createElement('p'));
    b.lastChild.className = 'original';
    fil.append(b); vus++;
  }
  const [t, o] = b.children;
  t.textContent = m.traduction; t.lang = AUTRE[m.langue];
  o.textContent = m.original; o.lang = m.langue;
  o.title = `Dit en ${LANGUES[m.langue]}`;
  b.dataset.langue = m.langue;
  b.classList.toggle('provisoire', !m.finale);
  document.body.classList.add('commence');
  if (enBas) fil.scrollTop = fil.scrollHeight;
  if (m.finale && voix.checked && micro) lire(m.traduction, AUTRE[m.langue]);
}
function lire(texte, langue) {
  const u = new SpeechSynthesisUtterance(texte);
  u.lang = langue === 'fr' ? 'fr-FR' : 'en-GB';
  speechSynthesis.speak(u);
}

// ——— le micro ———
async function ouvrirMicro() {
  const flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule('js/capteur.js');
  await ctx.resume();
  const source = ctx.createMediaStreamSource(flux), noeud = new AudioWorkletNode(ctx, 'capteur', { numberOfOutputs: 0 });
  const reduire = new Reechantillonneur(ctx.sampleRate), decoupeur = new Decoupeur((a) => envoyer(a, true));
  noeud.port.onmessage = ({ data }) => {
    if (!micro) return;
    if (speechSynthesis.speaking) { decoupeur.vider(); return; }   // ne pas traduire sa propre voix
    decoupeur.pousser(reduire.traiter(data));
    bouton.style.setProperty('--niveau', Math.min(1, (decoupeur.niveau ?? 0) * 12).toFixed(2));
    relire(decoupeur);
  };
  source.connect(noeud);
  flux.getAudioTracks()[0].onended = arreter;   // micro débranché ou repris par une autre app
  return { fermer() { decoupeur.fermer(); flux.getTracks().forEach((p) => p.stop()); ctx.close(); } };
}
const veiller = async () => { try { verrou = await navigator.wakeLock?.request('screen'); } catch { /* batterie faible */ } };
document.addEventListener('visibilitychange', () => { if (micro && !document.hidden) veiller(); });

async function demarrer() {
  bouton.disabled = precision.disabled = true;
  try {
    speechSynthesis.speak(new SpeechSynthesisUtterance(''));   // iOS n'autorise la voix qu'après un appel dans le geste
    await preparer();
    micro = await ouvrirMicro();
    veiller();
    dire('À l\'écoute, en français ou en anglais');
    bouton.textContent = 'Arrêter';
    document.body.classList.add('ecoute');
  } catch (e) {
    dire(e.name === 'NotAllowedError' ? 'Le micro est refusé. Autorisez-le dans les réglages du navigateur, puis réessayez.'
      : e.name === 'NotFoundError' ? 'Aucun micro trouvé.' : e.message);
  }
  bouton.disabled = false; precision.disabled = !!micro;
}
function arreter() {
  if (!micro) return;
  const m = micro; m.fermer(); micro = null;
  verrou?.release(); verrou = null; speechSynthesis.cancel();
  precision.disabled = false;
  bouton.textContent = 'Écouter';
  document.body.classList.remove('ecoute');
  dire(vus ? 'En pause' : '');
}
bouton.onclick = () => (micro ? arreter() : demarrer());
