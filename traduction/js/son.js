// Le son, sans navigateur : passage à 16 kHz et découpage en phrases. Tout est vérifié par tests.html.
export const FREQ = 16000;

/// Ramène un flux à 16 kHz (ce qu'attend Whisper), par sinus cardinal fenêtré : les aigus ne se replient pas dans la voix.
export class Reechantillonneur {
  constructor(entree, sortie = FREQ, demi = 16) {
    this.pas = entree / sortie;
    this.coupure = Math.min(1, sortie / entree);
    this.demi = Math.ceil(demi / this.coupure);
    this.reste = new Float32Array(this.demi);   // silence avant le premier échantillon
    this.position = this.demi;
  }
  traiter(bloc) {
    const x = new Float32Array(this.reste.length + bloc.length);
    x.set(this.reste); x.set(bloc, this.reste.length);
    const sortie = [], { demi, coupure } = this;
    let p = this.position;
    for (; p + demi < x.length; p += this.pas) {
      let somme = 0, poids = 0;
      for (let i = Math.ceil(p - demi); i <= p + demi; i++) {
        const d = i - p, a = Math.PI * d * coupure;
        const h = (a === 0 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos(Math.PI * d / (demi + 1)));
        somme += h * (x[i] ?? 0); poids += h;
      }
      sortie.push(somme / poids);
    }
    const debut = Math.max(0, Math.floor(p) - demi);
    this.reste = x.slice(debut);
    this.position = p - debut;
    return Float32Array.from(sortie);
  }
}

const TRAME = 320;                 // 20 ms
const s = (secondes) => Math.round(secondes * FREQ / TRAME);
export const REGLAGES = {
  avant: s(0.3),                   // gardé avant l'attaque, pour ne pas manger la première syllabe
  attaque: 3,                      // trames sonores de suite pour ouvrir une phrase (60 ms)
  silence: s(0.9),                 // silence qui ferme une phrase
  silenceLong: s(0.25), long: s(8),// passé 8 s, une simple respiration suffit
  max: s(15),                      // coupe d'office (Whisper lit 30 s au plus)
  minVoix: s(0.25),                // en dessous : un choc, pas une phrase
  facteur: 3, plancher: 0.004,     // seuil = facteur × bruit de fond, jamais sous le plancher
};

/// Coupe le flux en phrases d'après le niveau sonore, comparé au bruit de fond du lieu, suivi en continu.
/// surPhrase(audio) à chaque phrase finie ; enCours() rend l'audio de la phrase ouverte, ou null.
export class Decoupeur {
  constructor(surPhrase, reglages = {}) {
    this.r = { ...REGLAGES, ...reglages };
    this.surPhrase = surPhrase;
    this.niveaux = Array(10).fill(0.002);   // suppose un lieu calme, le temps d'entendre
    this.bruit = 0.002;
    this.tampon = new Float32Array(0);
    this.vider();
  }
  vider() { this.trames = []; this.ouverte = false; this.suite = 0; this.calme = 0; this.voix = 0; }
  pousser(audio) {
    const x = new Float32Array(this.tampon.length + audio.length);
    x.set(this.tampon); x.set(audio, this.tampon.length);
    let i = 0;
    for (; i + TRAME <= x.length; i += TRAME) this.trame(x.slice(i, i + TRAME));
    this.tampon = x.slice(i);
  }
  trame(t) {
    const r = this.r;
    let e = 0;
    for (const v of t) e += v * v;
    const niveau = this.niveau = Math.sqrt(e / t.length);
    const sonore = niveau > Math.max(r.plancher, this.bruit * r.facteur);
    // bruit de fond = le dixième le plus calme des 5 dernières secondes : une voix a toujours des creux, un ventilateur non
    this.niveaux.push(niveau);
    if (this.niveaux.length > s(5)) this.niveaux.shift();
    if (this.niveaux.length % 5 === 0) this.bruit = [...this.niveaux].sort((a, b) => a - b)[Math.floor(this.niveaux.length / 10)];
    this.trames.push(t);
    if (!this.ouverte) {
      this.suite = sonore ? this.suite + 1 : 0;
      if (this.suite >= r.attaque) { this.ouverte = true; this.voix = this.suite; this.calme = 0; }
      else if (this.trames.length > r.avant) this.trames.shift();
      return;
    }
    if (sonore) { this.voix++; this.calme = 0; } else this.calme++;
    const n = this.trames.length;
    if (this.calme >= (n > r.long ? r.silenceLong : r.silence) || n >= r.max) this.fermer();
  }
  fermer() {
    if (this.ouverte && this.voix >= this.r.minVoix) this.surPhrase(this.enCours());
    this.vider();
  }
  enCours() {
    if (!this.ouverte) return null;
    const a = new Float32Array(this.trames.length * TRAME);
    this.trames.forEach((t, i) => a.set(t, i * TRAME));
    return a;
  }
}
