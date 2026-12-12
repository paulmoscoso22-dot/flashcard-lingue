# Flashcard Lingue

App di flashcard per imparare le lingue: Angular + Dexie (IndexedDB) + audio.

## Avviare sul PC

```bash
npm install
npm start
```

Apri http://localhost:4200

## Installare sul telefono

1. Crea la versione finale: `npm run build`
2. Metti online la cartella `dist/flashcard-lingue/browser`.
   Ci sono servizi gratuiti: Netlify, Vercel, GitHub Pages, Firebase Hosting.
   Serve **https**: senza https l'app non si installa e il microfono non funziona.
3. Apri il link dal telefono:
   - **Android (Chrome):** menu ⋮ → "Installa app" / "Aggiungi a schermata Home"
   - **iPhone (Safari):** tasto Condividi → "Aggiungi alla schermata Home"

Dopo il primo avvio l'app funziona anche senza internet.

## Cosa fa

- Mazzi con un titolo (es. "Animali", "Verbi"), raggruppati per coppia di lingue
- Ogni mazzo ha due lingue a scelta: es. Spagnolo → Tedesco, Spagnolo → Francese (tasto ⇄ per invertirle)
- 🔊 Voce automatica su tutti e due i lati della carta, oppure 🎤 la tua registrazione
- Studio con carta che si gira, "La so" / "Non la so"
- "La so": la carta esce dallo studio. "Non la so": torna alla fine del giro
- Quando le sai tutte, puoi ripassare tutto da capo
- Backup: Esporta / Importa in un file .json (audio compreso)

## File importanti

- `src/app/db.ts`: il database (Dexie)
- `src/app/app.ts`: la logica
- `src/app/app.html`: la grafica
- `src/app/app.css`: gli stili

Per aggiungere una lingua, modifica la lista `LINGUE` in `app.ts`.

## Nota

Le carte sono salvate solo su quel telefono. Fai ogni tanto **Esporta backup**.
