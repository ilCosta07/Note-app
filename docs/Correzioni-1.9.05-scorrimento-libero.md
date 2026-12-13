# 1.9.05: scorrimento libero della pagina

Segnalato da Ia il 9 dicembre 2026 sulla 1.9.04 (build28) e su `dev`: «Scorrimento libero della pagina non funziona».

## Cosa succedeva
Con lo scorrimento libero acceso la pagina scorreva su e giù oltre i bordi, ma **di lato non andava mai oltre i suoi bordi**: al 100% non si spostava proprio, sopra il 100% si fermava ai bordi come con lo scorrimento spento. Uguale su telefono, tablet e PC, col dito e con la rotella.

## Causa
Dal 1° dicembre (commit e0e22e7, «pagina ferma se entra nello schermo») `InkBlock.tsx` scrive sull'elemento `.ink-pages-inner` i margini laterali `paddingLeft`/`paddingRight` (anche 0). Gli stili scritti sull'elemento vincono su quelli del foglio di stile, quindi annullavano i margini larghi dello scorrimento libero (`.free-scroll .ink-pages-inner { padding: 8vh 40vw 40vh }` in `styles.css`). Le PR #41 e #42 non c'entrano.

## Correzione
`InkBlock.tsx` legge l'impostazione (anche quando cambia dal pannello dello zoom o dalle Impostazioni) e, con lo scorrimento libero acceso, non scrive più i margini laterali. Con lo scorrimento spento non cambia niente.

## Prove
`tests/features/scorrimento-libero-1.9.05.cjs` (42 controlli, tutti OK): tablet orizzontale e verticale e telefono al 100% e al 200% col dito (bordi destro e sinistro della pagina dentro lo schermo, su e giù), senza scorrimento libero la pagina resta ferma come prima, acceso dal pannello dello zoom lo spazio arriva subito, la penna scrive senza spostare la pagina, PC con la rotella. Rifatta anche la prova `zoom-portapenne-cerca-1.9.05.cjs`: nessun errore.

Da riprovare sul tablet vero quando è collegato.
