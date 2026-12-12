import Dexie, { Table } from 'dexie';

export interface Mazzo {
  id?: number;
  titolo: string;      // es. "Animali", "Verbi", "Viaggio"
  lingua: string;      // lingua da imparare, es. 'es-ES'
  linguaBase: string;  // lingua della traduzione, es. 'de-DE'
  creato: number;
}

export interface Carta {
  id?: number;
  mazzoId: number;     // il mazzo a cui appartiene
  parola: string;      // parola nella lingua da imparare (fronte)
  traduzione: string;  // traduzione (retro)
  lingua: string;      // copiata dal mazzo
  linguaBase: string;  // copiata dal mazzo
  corso?: string;      // vecchio campo, non più usato
  audio?: Blob;        // audio registrato (facoltativo)
  livello: number;     // 0 = nuova, più alto = la sai meglio
  creata: number;
}

class FlashcardDB extends Dexie {
  carte!: Table<Carta, number>;
  mazzi!: Table<Mazzo, number>;

  constructor() {
    super('FlashcardDB');
    this.version(1).stores({
      carte: '++id, lingua, livello, creata',
    });
    // Versione 2: coppie di lingue
    this.version(2)
      .stores({ carte: '++id, corso, lingua, livello, creata' })
      .upgrade((tx) =>
        tx.table('carte').toCollection().modify((c: Carta) => {
          c.linguaBase = c.linguaBase ?? 'it-IT';
          c.corso = `${c.lingua}|${c.linguaBase}`;
        }),
      );
    // Versione 3: mazzi con titolo. Le carte vecchie finiscono in un mazzo per coppia di lingue.
    this.version(3)
      .stores({
        mazzi: '++id, creato',
        carte: '++id, mazzoId, corso, lingua, livello, creata',
      })
      .upgrade(async (tx) => {
        const carte = await tx.table('carte').toArray();
        const perCoppia = new Map<string, number>();
        for (const c of carte as Carta[]) {
          const chiave = `${c.lingua}|${c.linguaBase}`;
          if (!perCoppia.has(chiave)) {
            const id = await tx.table('mazzi').add({
              titolo: 'Le mie parole',
              lingua: c.lingua,
              linguaBase: c.linguaBase,
              creato: Date.now(),
            });
            perCoppia.set(chiave, id as number);
          }
          await tx.table('carte').update(c.id!, { mazzoId: perCoppia.get(chiave) });
        }
      });
  }
}

export const db = new FlashcardDB();

// Chiede al browser di non cancellare i dati da solo
navigator.storage?.persist?.();
