import numpy as np, subprocess, json, sys, os, wave
rng=np.random.default_rng(7)
sents=[l.strip() for l in open('testo.txt') if l.strip()]
def rd(f):
  a=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-f','s16le','-ac','1','-ar','16000','-'],capture_output=True).stdout,dtype=np.int16)/32768
  return a
def tts(voice,t,f):
  if voice=='pico': subprocess.run(['pico2wave','-l','it-IT','-w',f,t],check=True)
  else: subprocess.run(['espeak-ng','-v','mb-it4','-s','150','-w',f,t],check=True,capture_output=True)
  a=rd(f)
  # trim silence
  i=np.where(abs(a)>0.01)[0]; return a[max(0,i[0]-800):i[-1]+800]
def wr(f,a,rate=16000):
  a=np.clip(a,-1,1); w=wave.open(f,'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes((a*32767).astype(np.int16).tobytes()); w.close()
for voice in ['pico','it4']:
  parts=[np.zeros(int(16000*1.0))]; t=1.0; times=[]
  for i,s in enumerate(sents):
    a=tts(voice,s,'/tmp/s.wav'); a=a/abs(a).max()*0.7
    times.append({'t0':t,'t1':t+len(a)/16000,'text':s}); parts.append(a); t+=len(a)/16000
    g=rng.uniform(0.4,1.4); parts.append(np.zeros(int(16000*g))); t+=g
  parts.append(np.zeros(16000*2))
  clean=np.concatenate(parts)
  wr(f'audio/{voice}-pulita.wav',clean)
  # aula: riverbero + brusio (parlato al contrario) + rumore rosa, voce lontana
  n=int(0.6*16000); rir=rng.standard_normal(n)*np.exp(-6.9*np.arange(n)/n); rir[0]=4; rir/=np.sqrt((rir**2).sum())
  rev=np.convolve(clean,rir)[:len(clean)]
  bab=np.zeros_like(clean)
  for k in range(4):
    o=rng.integers(0,len(clean)); bab+=np.roll(clean[::-1],o)*rng.uniform(.6,1)
  pink=np.cumsum(rng.standard_normal(len(clean))); pink-=np.convolve(pink,np.ones(400)/400,'same'); 
  def rms(x): return np.sqrt((x[abs(clean)>0.02]**2).mean()) if x is rev else np.sqrt((x**2).mean())
  sp=np.sqrt((rev**2).mean())
  for name,snr in [('rumore',10),('rumore-forte',4)]:
    noise=bab/np.sqrt((bab**2).mean())*0.6+pink/np.sqrt((pink**2).mean())*0.4
    noise=noise/np.sqrt((noise**2).mean())*sp/10**(snr/20)
    x=(rev+noise); x=x/abs(x).max()*0.12  # voce lontana: picco -18 dB
    wr(f'audio/{voice}-{name}.wav',x)
  json.dump(times,open(f'audio/{voice}-tempi.json','w'),ensure_ascii=False,indent=0)
  print(voice, round(t,1),'s')
