import { Component, HostListener, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { db, Carta, Mazzo } from './db';

type Vista = 'mazzi' | 'mazzoForm' | 'studio' | 'lista' | 'modifica';

export const LINGUE = [
  { codice: 'it-IT', nome: 'Italiano' },
  { codice: 'en-US', nome: 'Inglese' },
  { codice: 'es-ES', nome: 'Spagnolo' },
  { codice: 'fr-FR', nome: 'Francese' },
  { codice: 'de-DE', nome: 'Tedesco' },
  { codice: 'pt-PT', nome: 'Portoghese' },
  { codice: 'ja-JP', nome: 'Giapponese' },
];

interface Gruppo {
  nome: string;                                  // es. "Spagnolo → Tedesco"
  mazzi: { mazzo: Mazzo; quante: number; imparate: number }[];
}

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  lingue = LINGUE;
  vista = signal<Vista>('mazzi');

  // Mazzi
  gruppi = signal<Gruppo[]>([]);
  mazzo = signal<Mazzo | null>(null);      // il mazzo aperto
  bozzaMazzo: Mazzo = this.nuovoMazzoVuoto();
  confermaEliminaMazzo = signal(false);

  // Carte del mazzo aperto
  carte = signal<Carta[]>([]);

  // Studio
  giro = signal<Carta[]>([]);          // le carte di questo giro
  posizione = signal(0);               // a che carta sei arrivato nel giro
  numeroGiro = signal(1);
  sbagliate = signal<Carta[]>([]);     // "Non la so" -> vanno nel giro dopo
  mancano = computed(() => this.giro().length - this.posizione()); // carte ancora da scorrere nel giro
  ordineFisso = signal(localStorage.getItem('ordineFisso') === '1');
  girata = signal(false);
  cartaAttuale = computed(() => this.giro()[this.posizione()]);
  imparate = computed(() => this.carte().filter((c) => c.livello > 0).length);
  percentuale = computed(() => (this.giro().length ? Math.round((this.posizione() / this.giro().length) * 100) : 0));

  // Modifica carta
  bozza!: Carta;
  registrando = signal(false);
  confermaElimina = signal(false);
  private recorder?: MediaRecorder;

  // Avvisi
  messaggio = signal('');
  private timerMsg?: number;

  constructor() {
    this.caricaMazzi();
  }

  nomeLingua(codice: string) {
    return this.lingue.find((l) => l.codice === codice)?.nome ?? codice;
  }

  coppia(m: { lingua: string; linguaBase: string }) {
    return `${this.nomeLingua(m.lingua)} → ${this.nomeLingua(m.linguaBase)}`;
  }

  // ---------- MAZZI ----------
  async caricaMazzi() {
    const mazzi = await db.mazzi.toArray();
    const gruppi = new Map<string, Gruppo>();
    for (const m of mazzi.sort((a, b) => a.titolo.localeCompare(b.titolo))) {
      const nome = this.coppia(m);
      if (!gruppi.has(nome)) gruppi.set(nome, { nome, mazzi: [] });
      const carte = await db.carte.where('mazzoId').equals(m.id!).toArray();
      const imparate = carte.filter((c) => c.livello > 0).length;
      gruppi.get(nome)!.mazzi.push({ mazzo: m, quante: carte.length, imparate });
    }
    this.gruppi.set([...gruppi.values()].sort((a, b) => a.nome.localeCompare(b.nome)));
  }

  nuovoMazzoVuoto(): Mazzo {
    return {
      titolo: '',
      lingua: localStorage.getItem('lingua') ?? 'es-ES',
      linguaBase: localStorage.getItem('linguaBase') ?? 'it-IT',
      creato: Date.now(),
    };
  }

  nuovoMazzo() {
    this.bozzaMazzo = this.nuovoMazzoVuoto();
    this.confermaEliminaMazzo.set(false);
    this.vista.set('mazzoForm');
  }

  modificaMazzo() {
    this.bozzaMazzo = { ...this.mazzo()! };
    this.confermaEliminaMazzo.set(false);
    this.vista.set('mazzoForm');
  }

  invertiBozzaMazzo() {
    const a = this.bozzaMazzo.lingua;
    this.bozzaMazzo.lingua = this.bozzaMazzo.linguaBase;
    this.bozzaMazzo.linguaBase = a;
  }

  async salvaMazzo() {
    const m = this.bozzaMazzo;
    m.titolo = m.titolo.trim();
    if (!m.titolo) return;
    localStorage.setItem('lingua', m.lingua);
    localStorage.setItem('linguaBase', m.linguaBase);
    const id = await db.mazzi.put(m);
    // Se cambiano le lingue, aggiorno anche le carte
    await db.carte.where('mazzoId').equals(id).modify({ lingua: m.lingua, linguaBase: m.linguaBase });
    await this.caricaMazzi();
    this.apriMazzo((await db.mazzi.get(id))!);
  }

  async eliminaMazzo() {
    const m = this.mazzo();
    if (!m?.id) return;
    if (!this.confermaEliminaMazzo()) {
      this.confermaEliminaMazzo.set(true);
      return;
    }
    await db.carte.where('mazzoId').equals(m.id).delete();
    await db.mazzi.delete(m.id);
    this.mazzo.set(null);
    await this.caricaMazzi();
    this.vista.set('mazzi');
    this.avvisa('Mazzo eliminato.');
  }

  async apriMazzo(m: Mazzo) {
    this.mazzo.set(m);
    await this.caricaCarte();
    this.vista.set(this.carte().length ? 'studio' : 'lista');
  }

  async tornaAiMazzi() {
    this.mazzo.set(null);
    await this.caricaMazzi();
    this.vista.set('mazzi');
  }

  // ---------- CARTE ----------
  async caricaCarte() {
    const m = this.mazzo();
    if (!m?.id) return;
    const tutte = await db.carte.where('mazzoId').equals(m.id).toArray();
    this.carte.set(tutte.sort((a, b) => b.creata - a.creata));
    this.preparaMazzo();
  }

  // Ordine fisso = come le hai create. Altrimenti mescolate.
  private ordina(carte: Carta[]): Carta[] {
    if (this.ordineFisso()) return [...carte].sort((a, b) => a.creata - b.creata);
    return carte
      .map((c) => ({ c, r: Math.random() }))
      .sort((a, b) => a.r - b.r)
      .map((x) => x.c);
  }

  // Nuovo studio: solo le carte che non sai ancora
  preparaMazzo() {
    this.giro.set(this.ordina(this.carte().filter((c) => c.livello === 0)));
    this.posizione.set(0);
    this.numeroGiro.set(1);
    this.sbagliate.set([]);
    this.girata.set(false);
  }

  cambiaOrdine() {
    this.ordineFisso.update((v) => !v);
    localStorage.setItem('ordineFisso', this.ordineFisso() ? '1' : '0');
    this.preparaMazzo();
    this.avvisa(this.ordineFisso() ? 'Ordine fisso' : 'Ordine mescolato');
  }

  gira() {
    this.girata.update((v) => !v);
  }

  // ---------- TRASCINARE LA CARTA ----------
  // Sinistra = "Non la so", destra = "La so"
  dx = signal(0);
  trascinando = signal(false);
  senzaAnimazione = signal(false);
  trasformazione = computed(() => `translateX(${this.dx()}px) rotate(${this.dx() / 18}deg)`);
  private x0 = 0;
  private y0 = 0;
  private mosso = false;
  private uscendo = false;
  private larghezza = 300;

  inizio(e: PointerEvent) {
    if (this.uscendo) return;
    this.x0 = e.clientX;
    this.y0 = e.clientY;
    this.mosso = false;
    this.larghezza = (e.currentTarget as HTMLElement).offsetWidth;
    this.trascinando.set(true);
  }

  muovi(e: PointerEvent) {
    if (!this.trascinando()) return;
    const dx = e.clientX - this.x0;
    if (!this.mosso) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - this.y0)) return;
      this.mosso = true;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {}
    }
    this.dx.set(dx);
  }

  fine() {
    if (!this.trascinando()) return;
    this.trascinando.set(false);
    const soglia = Math.min(100, this.larghezza * 0.25);
    if (this.mosso && Math.abs(this.dx()) > soglia) this.esci(this.dx() > 0);
    else this.dx.set(0);
  }

  // Tocco senza trascinare = gira la carta
  tocca() {
    if (this.mosso) {
      this.mosso = false;
      return;
    }
    this.gira();
  }

  esci(laSo: boolean) {
    if (this.uscendo) return;
    this.uscendo = true;
    this.dx.set((laSo ? 1 : -1) * this.larghezza * 1.6);
    setTimeout(async () => {
      this.senzaAnimazione.set(true); // la carta nuova arriva senza far vedere la risposta
      await this.rispondi(laSo);
      this.dx.set(0);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          this.senzaAnimazione.set(false);
          this.uscendo = false;
        }),
      );
    }, 220);
  }

  // Sul PC: freccia sinistra / destra, spazio per girare
  @HostListener('document:keydown', ['$event'])
  tasto(e: KeyboardEvent) {
    if (this.vista() !== 'studio' || !this.cartaAttuale()) return;
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.key === 'ArrowLeft') this.esci(false);
    else if (e.key === 'ArrowRight') this.esci(true);
    else if (e.key === ' ') {
      e.preventDefault();
      this.gira();
    }
  }

  // Ogni risposta fa andare avanti di una carta.
  // "La so": la carta esce e non torna più.
  // "Non la so": la carta torna nel giro successivo.
  async rispondi(laSo: boolean) {
    const c = this.cartaAttuale();
    if (!c?.id) return;
    if (laSo) {
      await db.carte.update(c.id, { livello: 1 });
      this.carte.update((tutte) => tutte.map((x) => (x.id === c.id ? { ...x, livello: 1 } : x)));
    } else {
      this.sbagliate.update((l) => [...l, c]);
    }
    this.girata.set(false);

    if (this.posizione() + 1 < this.giro().length) {
      this.posizione.update((p) => p + 1);
      return;
    }
    // Fine del giro
    if (this.sbagliate().length) {
      const n = this.sbagliate().length;
      this.giro.set(this.ordina(this.sbagliate()));
      this.sbagliate.set([]);
      this.posizione.set(0);
      this.numeroGiro.update((g) => g + 1);
      this.avvisa(`Giro ${this.numeroGiro()}: ripassa ${n === 1 ? 'la carta' : 'le ' + n + ' carte'} che non sapevi`);
    } else {
      this.giro.set([]); // finito: le sai tutte
      this.posizione.set(0);
    }
  }

  // Rimette tutte le carte del mazzo da studiare
  async ricominciaTutto() {
    const m = this.mazzo();
    if (!m?.id) return;
    await db.carte.where('mazzoId').equals(m.id).modify({ livello: 0 });
    await this.caricaCarte();
    this.vista.set('studio');
  }

  // Dalla lista: segna una carta come "da studiare" o "la so"
  async cambiaStato(c: Carta, event: Event) {
    event.stopPropagation();
    const livello = c.livello > 0 ? 0 : 1;
    await db.carte.update(c.id!, { livello });
    await this.caricaCarte();
  }

  nuovaBozza(): Carta {
    const m = this.mazzo()!;
    return {
      mazzoId: m.id!,
      parola: '',
      traduzione: '',
      lingua: m.lingua,
      linguaBase: m.linguaBase,
      livello: 0,
      creata: Date.now(),
    };
  }

  nuova() {
    this.bozza = this.nuovaBozza();
    this.confermaElimina.set(false);
    this.vista.set('modifica');
  }

  modifica(c: Carta) {
    this.bozza = { ...c };
    this.confermaElimina.set(false);
    this.vista.set('modifica');
  }

  async salva() {
    if (!this.bozza.parola.trim() || !this.bozza.traduzione.trim()) return;
    this.bozza.parola = this.bozza.parola.trim();
    this.bozza.traduzione = this.bozza.traduzione.trim();
    const nuova = !this.bozza.id; // put() aggiunge l'id, quindi lo controllo prima
    await db.carte.put(this.bozza);
    await this.caricaCarte();
    if (nuova) {
      this.avvisa('Carta aggiunta.');
      this.bozza = this.nuovaBozza(); // pronta per la prossima carta
    } else {
      this.vista.set('lista');
    }
  }

  async elimina(c: Carta) {
    if (!c.id) return;
    // Primo tocco: chiede conferma. Secondo tocco: elimina.
    if (!this.confermaElimina()) {
      this.confermaElimina.set(true);
      return;
    }
    this.confermaElimina.set(false);
    await db.carte.delete(c.id);
    await this.caricaCarte();
    this.vista.set('lista');
  }

  // ---------- AUDIO ----------
  // retro = true -> legge la traduzione nella lingua base
  ascolta(c: Carta, event?: Event, retro = false) {
    event?.stopPropagation();
    if (retro) {
      this.parla(c.traduzione, c.linguaBase);
      return;
    }
    if (c.audio) {
      const url = URL.createObjectURL(c.audio);
      const a = new Audio(url);
      a.onended = () => URL.revokeObjectURL(url);
      a.play();
      return;
    }
    this.parla(c.parola, c.lingua);
  }

  private parla(testo: string, lingua: string) {
    speechSynthesis.cancel();
    const voce = new SpeechSynthesisUtterance(testo);
    voce.lang = lingua;
    voce.rate = 0.9;
    speechSynthesis.speak(voce);
  }

  async registra() {
    if (this.registrando()) {
      this.recorder?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const pezzi: Blob[] = [];
      this.recorder = new MediaRecorder(stream);
      this.recorder.ondataavailable = (e) => pezzi.push(e.data);
      this.recorder.onstop = () => {
        this.bozza.audio = new Blob(pezzi, { type: this.recorder?.mimeType });
        stream.getTracks().forEach((t) => t.stop());
        this.registrando.set(false);
      };
      this.recorder.start();
      this.registrando.set(true);
    } catch {
      this.avvisa('Non riesco a usare il microfono.');
    }
  }

  togliAudio() {
    this.bozza.audio = undefined;
  }

  avvisa(testo: string) {
    this.messaggio.set(testo);
    clearTimeout(this.timerMsg);
    this.timerMsg = setTimeout(() => this.messaggio.set(''), 2500) as unknown as number;
  }

  // ---------- BACKUP ----------
  async esporta() {
    const mazzi = await db.mazzi.toArray();
    const carte = await db.carte.toArray();
    const dati = {
      versione: 3,
      mazzi,
      carte: await Promise.all(
        carte.map(async (c) => ({
          ...c,
          id: undefined,
          audio: c.audio ? await blobInBase64(c.audio) : undefined,
        })),
      ),
    };
    const file = new Blob([JSON.stringify(dati)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = `flashcard-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }

  async importa(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const dati = JSON.parse(await file.text());
      // Vecchio formato (solo carte) -> un mazzo per coppia di lingue
      const mazziVecchi: Mazzo[] = Array.isArray(dati) ? [] : dati.mazzi;
      const carteVecchie: any[] = Array.isArray(dati) ? dati : dati.carte;

      const nuoviId = new Map<number | string, number>();
      for (const m of mazziVecchi) {
        const id = await db.mazzi.add({ titolo: m.titolo, lingua: m.lingua, linguaBase: m.linguaBase, creato: m.creato ?? Date.now() });
        nuoviId.set(m.id!, id);
      }
      for (const d of carteVecchie) {
        const linguaBase = d.linguaBase ?? 'it-IT';
        let mazzoId = nuoviId.get(d.mazzoId);
        if (mazzoId === undefined) {
          const chiave = `${d.lingua}|${linguaBase}`;
          mazzoId = nuoviId.get(chiave);
          if (mazzoId === undefined) {
            mazzoId = await db.mazzi.add({ titolo: 'Importate', lingua: d.lingua, linguaBase, creato: Date.now() });
            nuoviId.set(chiave, mazzoId);
          }
        }
        await db.carte.add({
          mazzoId,
          parola: d.parola,
          traduzione: d.traduzione,
          lingua: d.lingua,
          linguaBase,
          livello: d.livello ?? 0,
          creata: d.creata ?? Date.now(),
          audio: d.audio ? await (await fetch(d.audio)).blob() : undefined,
        });
      }
      this.avvisa(`Importate ${carteVecchie.length} carte.`);
      await this.caricaMazzi();
    } catch {
      this.avvisa('File non valido.');
    }
    input.value = '';
  }
}

function blobInBase64(b: Blob): Promise<string> {
  return new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.readAsDataURL(b);
  });
}
