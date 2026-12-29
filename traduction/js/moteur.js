// Le moteur, dans un worker : Whisper écrit ce qui est dit et reconnaît la langue, OPUS-MT traduit dans l'autre.
// Tout tourne sur l'appareil ; seuls les modèles sont téléchargés (Hugging Face), une fois, puis gardés par le navigateur.
// ?local=<adresse> (essais, sur localhost seulement : en ligne, un lien piégé ferait charger n'importe quel code) prend la
// bibliothèque et les modèles à cette adresse au lieu du réseau.
import { nettoyer, phrases } from './texte.js';

const LOCAL = self.location.hostname === 'localhost' && new URLSearchParams(self.location.search).get('local');
const T = await import(LOCAL ? `${LOCAL}/transformers.js` : 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0/dist/transformers.min.js');
if (LOCAL) {
  T.env.remoteHost = LOCAL; T.env.remotePathTemplate = 'modeles/{model}/';
  T.env.backends.onnx.wasm.wasmPaths = `${LOCAL}/ort/`;
}

const ECOUTE = { rapide: 'Xenova/whisper-tiny', normale: 'Xenova/whisper-base', fine: 'Xenova/whisper-small' };
const TRADUCTION = { fr: 'Xenova/opus-mt-fr-en', en: 'Xenova/opus-mt-en-fr' };   // langue parlée → modèle
let processeur, whisper;
const traducteurs = {};

/// Écrit les premiers jetons de Whisper à sa place : langue = la plus probable du français et de l'anglais, puis
/// « transcrire », puis « sans horodatage ». (La bibliothèque ne détecte pas la langue : sans cela, tout serait pris pour de l'anglais.)
class ChoixLangue extends T.LogitsProcessor {
  constructor(g) { super(); this.g = g; this.langue = null; }
  _call(ids, logits) {
    const g = this.g, { '<|fr|>': fr, '<|en|>': en } = g.lang_to_id;
    const d = logits[0].data, n = ids[0].length;
    const forcer = (j) => { d.fill(-Infinity); d[j] = 0; };
    if (n === 1) { this.langue = d[fr] > d[en] ? 'fr' : 'en'; forcer(this.langue === 'fr' ? fr : en); }
    else if (n === 2) forcer(g.task_to_id.transcribe);
    else if (n === 3) forcer(g.no_timestamps_token_id);
    else if (n === 4) for (const j of g.begin_suppress_tokens ?? []) d[j] = -Infinity;
    return logits;
  }
}

async function charger(precision) {
  const octets = {};
  const suivi = (p) => {
    if (p.status !== 'progress' || !p.total) return;
    octets[`${p.name}/${p.file}`] = [p.loaded, p.total];
    const [fait, total] = Object.values(octets).reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]);
    postMessage({ type: 'progres', fait, total });
  };
  const id = ECOUTE[precision];
  const gpu = !!(await self.navigator.gpu?.requestAdapter().catch(() => null));
  const ouvrir = (o) => T.WhisperForConditionalGeneration.from_pretrained(id, { ...o, progress_callback: suivi });
  const wasm = { device: 'wasm', dtype: 'q8' };
  const ouvrirEcoute = async () => {
    if (!gpu) return [await ouvrir(wasm), 'processeur'];
    try { return [await ouvrir({ device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' } }), 'carte graphique']; }
    catch (e) { console.warn('WebGPU refusé, repli sur le processeur', e); return [await ouvrir(wasm), 'processeur']; }
  };
  let materiel;
  [processeur, [whisper, materiel], traducteurs.fr, traducteurs.en] = await Promise.all([
    T.AutoProcessor.from_pretrained(id), ouvrirEcoute(),
    ...['fr', 'en'].map((l) => T.pipeline('translation', TRADUCTION[l], { ...wasm, progress_callback: suivi })),
  ]);
  await ecouter(new Float32Array(16000));   // premier passage à vide, le plus lent
  const { duree } = await ecouter(new Float32Array(16000));
  postMessage({ type: 'pret', materiel, duree });
}

async function ecouter(audio) {
  const debut = performance.now();
  const { input_features } = await processeur(audio);
  const choix = new ChoixLangue(whisper.generation_config), liste = new T.LogitsProcessorList();
  liste.push(choix);
  const jetons = await whisper.generate({
    inputs: input_features, decoder_input_ids: [whisper.generation_config.decoder_start_token_id], logits_processor: liste,
    max_new_tokens: Math.min(220, 20 + Math.ceil(audio.length / 16000 * 12)),   // une voix ne dépasse pas ce débit ; borne les boucles
  });
  return { duree: performance.now() - debut, langue: choix.langue, original: nettoyer(processeur.batch_decode(jetons, { skip_special_tokens: true })[0]) };
}

async function traduire(texte, langue) {
  const sorties = [];
  for (const p of phrases(texte)) sorties.push((await traducteurs[langue](p))[0].translation_text);
  return sorties.join(' ');
}

let file = Promise.resolve();
onmessage = ({ data: m }) => {
  file = file.then(async () => {
    if (m.type === 'charger') return charger(m.precision);
    const { duree, langue, original } = await ecouter(m.audio);
    postMessage({ type: 'texte', id: m.id, finale: m.finale, duree, langue, original, traduction: original && await traduire(original, langue) });
  }).catch((e) => postMessage({ type: 'erreur', id: m.id, pendant: m.type, message: String(e?.message ?? e) }));
};
postMessage({ type: 'present' });   // les messages envoyés avant l'import de la bibliothèque seraient perdus
