# Prove della trascrizione (dal vivo e finale)

Banco di prova usato per la 1.9.06 (`docs/Correzioni-1.9.06-trascrizione.md`).

- `gen.py`: lezione di 2 minuti in italiano (`testo.txt`) con due voci (pico2wave it-IT, espeak-ng mbrola it4), pulita, «aula» (riverbero, brusio, rumore, voce lontana, 10 dB) e «aula rumorosa» (4 dB). Serve `apt install libttspico-utils espeak-ng mbrola-it4`.
- `srv.cpp`: la stessa chiamata di `android/app/src/main/cpp/whisper_jni.cpp` come processo che tiene i modelli caricati. Si compila con whisper.cpp 1.7.6 (commit a8d002c):
  `cmake -B build -DBUILD_SHARED_LIBS=OFF -DWHISPER_SDL2=OFF && cmake --build build -j4 --target whisper-cli`, poi
  `g++ -O2 -std=c++17 srv.cpp -I$W/include -I$W/ggml/include $W/build/src/libwhisper.a $W/build/ggml/src/libggml.a $W/build/ggml/src/libggml-cpu.a $W/build/ggml/src/libggml-base.a -lpthread -fopenmp -o srv`.
  Accanto: `silero.bin` (da `models/for-tests-silero-v5.1.2-ggml.bin` di whisper.cpp). Modelli in `/tmp/w/base.bin` e `/tmp/w/small.bin` (release `models` del repository).
- `live.cjs <wav> <tablet|pc> <porta> [rallentamento]`: l'app vera (build `--mode test` servita con `vite preview`) con il microfono finto che suona il WAV; il motore «desktop» finto passa i pezzi a `srv` (tablet: modelli tenuti caricati, ogni lettura allungata di `rallentamento` volte) o a `whisper-cli` lanciato a ogni pezzo come `desktop/whisper.cjs` (pc). Misura: ritardo di ogni frase (60% delle sue parole sullo schermo, dalla fine della frase), frasi mai comparse, secondi in cui il testo resta fermo mentre si parla, parole sbagliate (WER) del testo dal vivo e di quello salvato, attesa del salvataggio dopo «Ferma e salva». `LS='{"liveMode":"precise"}'` imposta la scelta.
- `final.cjs <file,...> '<varianti JSON>'`: la trascrizione finale come su Android (Small, VAD, un blocco) con impostazioni diverse.
