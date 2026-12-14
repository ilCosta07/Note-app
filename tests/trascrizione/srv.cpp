// Banco di prova: la stessa chiamata di whisper_jni.cpp (Android), come processo che resta acceso con i modelli caricati.
// Richiesta su stdin: una riga JSON-light "model|lang|prompt|threads|beam|vad(0/1)|audioCtx|n|opts" e poi n float32.
// Risposta su stdout: una riga per segmento "t0\tt1\ttesto", poi "END\tms".
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
#include <map>
#include <chrono>
#include <sstream>
#include <iostream>
#include "whisper.h"

static std::map<std::string, whisper_context *> ctxs;
static std::string vadPath;

static std::vector<std::string> split(const std::string &s, char c) {
  std::vector<std::string> out; std::string cur; for (char x : s) { if (x == c) { out.push_back(cur); cur.clear(); } else cur += x; } out.push_back(cur); return out;
}

int main(int argc, char **argv) {
  if (argc > 1) vadPath = argv[1];
  whisper_log_set([](enum ggml_log_level, const char *, void *) {}, nullptr);
  std::string line;
  while (std::getline(std::cin, line)) {
    auto f = split(line, '|');
    if (f.size() < 9) { printf("ERR\tbad\n"); fflush(stdout); continue; }
    std::string model = f[0], lang = f[1], prompt = f[2];
    int threads = atoi(f[3].c_str()), beam = atoi(f[4].c_str()), vad = atoi(f[5].c_str()), actx = atoi(f[6].c_str());
    long n = atol(f[7].c_str());
    std::string opts = f[8];
    std::vector<float> pcm(n);
    std::cin.read(reinterpret_cast<char *>(pcm.data()), n * sizeof(float));
    auto t0 = std::chrono::steady_clock::now();
    if (!ctxs.count(model)) {
      whisper_context_params cp = whisper_context_default_params(); cp.use_gpu = false; cp.flash_attn = false;
      ctxs[model] = whisper_init_from_file_with_params(model.c_str(), cp);
    }
    whisper_context *ctx = ctxs[model];
    // options: k=v,k=v (vadth, vadpad, vadsil, vadminsp, pad, nst, temp, maxtok, nctx, single, bestof, entropy, nospeech)
    std::map<std::string, std::string> o;
    for (auto &kv : split(opts, ',')) { auto p = kv.find('='); if (p != std::string::npos) o[kv.substr(0, p)] = kv.substr(p + 1); }
    auto has = [&](const char *k) { return o.count(k) > 0; };
    auto fl = [&](const char *k) { return (float) atof(o[k].c_str()); };
    int pad = vad ? 4800 : 0; if (has("pad")) pad = atoi(o["pad"].c_str());
    pcm.resize(n + pad, 0.0f);
    whisper_full_params p = whisper_full_default_params(beam > 1 ? WHISPER_SAMPLING_BEAM_SEARCH : WHISPER_SAMPLING_GREEDY);
    if (beam > 1) p.beam_search.beam_size = beam;
    p.print_realtime = p.print_progress = p.print_timestamps = p.print_special = false;
    p.translate = false; p.language = lang.c_str(); p.detect_language = false; p.n_threads = threads;
    p.no_context = true; p.single_segment = false; p.suppress_blank = true; p.suppress_nst = true;
    p.initial_prompt = prompt.empty() ? nullptr : prompt.c_str();
    if (actx > 0) { p.audio_ctx = actx; p.temperature_inc = 0.0f; p.max_tokens = 64; }
    if (has("temp")) p.temperature_inc = fl("temp");
    if (has("maxtok")) p.max_tokens = atoi(o["maxtok"].c_str());
    if (has("bestof")) p.greedy.best_of = atoi(o["bestof"].c_str());
    if (has("entropy")) p.entropy_thold = fl("entropy");
    if (has("nospeech")) p.no_speech_thold = fl("nospeech");
    if (has("nst")) p.suppress_nst = atoi(o["nst"].c_str()) != 0;
    if (has("single")) p.single_segment = atoi(o["single"].c_str()) != 0;
    if (vad && !vadPath.empty()) {
      p.vad = true; p.vad_model_path = vadPath.c_str(); p.vad_params = whisper_vad_default_params();
      if (has("vadth")) p.vad_params.threshold = fl("vadth");
      if (has("vadpad")) p.vad_params.speech_pad_ms = atoi(o["vadpad"].c_str());
      if (has("vadsil")) p.vad_params.min_silence_duration_ms = atoi(o["vadsil"].c_str());
      if (has("vadminsp")) p.vad_params.min_speech_duration_ms = atoi(o["vadminsp"].c_str());
    }
    int rc = whisper_full(ctx, p, pcm.data(), (int) pcm.size());
    double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    if (rc == 0) {
      int ns = whisper_full_n_segments(ctx);
      for (int i = 0; i < ns; i++) {
        std::string t = whisper_full_get_segment_text(ctx, i);
        for (auto &c : t) if (c == '\n' || c == '\t') c = ' ';
        printf("%lld\t%lld\t%s\n", (long long) whisper_full_get_segment_t0(ctx, i) * 10, (long long) whisper_full_get_segment_t1(ctx, i) * 10, t.c_str());
      }
    }
    printf("END\t%.0f\t%d\n", ms, rc);
    fflush(stdout);
  }
}
