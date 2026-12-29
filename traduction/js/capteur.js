// Dans le fil audio : regroupe les échantillons du micro et les passe à la page.
registerProcessor('capteur', class extends AudioWorkletProcessor {
  constructor() { super(); this.bloc = new Float32Array(2048); this.n = 0; }
  process([entree]) {
    for (const v of entree[0] ?? []) {
      this.bloc[this.n++] = v;
      if (this.n === this.bloc.length) { this.port.postMessage(this.bloc); this.n = 0; }
    }
    return true;
  }
});
