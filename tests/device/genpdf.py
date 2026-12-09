import random, json
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib.utils import simpleSplit
random.seed(7)
topics = [
 ("La cellula", ["membrana","mitocondrio","ribosoma","nucleo","citoplasma","reticolo endoplasmatico","apparato di Golgi","lisosoma"]),
 ("La fotosintesi", ["clorofilla","cloroplasto","stroma","tilacoide","RuBisCO","ciclo di Calvin","fotosistema","ATP sintasi"]),
 ("La Rivoluzione francese", ["Stati generali","Bastiglia","Terzo stato","Robespierre","Direttorio","Termidoro","Convenzione","girondini"]),
 ("L'Impero romano", ["Augusto","limes","legione","Senato","Diocleziano","tetrarchia","Costantino","provincia"]),
 ("La termodinamica", ["entropia","entalpia","calore specifico","ciclo di Carnot","rendimento","temperatura assoluta","energia interna","trasformazione adiabatica"]),
 ("L'elettromagnetismo", ["campo elettrico","flusso magnetico","legge di Faraday","induttanza","corrente alternata","equazioni di Maxwell","onda elettromagnetica","potenziale"]),
 ("La genetica", ["allele","genotipo","fenotipo","Mendel","crossing-over","mutazione","DNA polimerasi","codice genetico"]),
 ("L'economia politica", ["domanda","offerta","inflazione","PIL","moneta","tasso di interesse","bilancia commerciale","elasticità"]),
 ("La letteratura italiana", ["Dante","Petrarca","Boccaccio","Ariosto","Leopardi","Manzoni","Verga","Pirandello"]),
 ("La chimica organica", ["alcano","alchene","gruppo funzionale","estere","ammina","isomeria","polimero","benzene"]),
]
verbs = ["regola","determina","descrive","influenza","collega","trasforma","spiega","limita","favorisce","misura"]
adj = ["fondamentale","complesso","stabile","variabile","essenziale","caratteristico","principale","secondario","rapido","lento"]
facts = {  # page -> sentence (planted facts to ask about)
 3: "Nota importante: il coefficiente di Brentani, usato in tutto il manuale, vale esattamente 4,73.",
 120: "Nota importante: la battaglia di Ostravia, citata come esempio, si combatté nell'anno 1412.",
 250: "Nota importante: il catalizzatore Verdelite riduce il tempo di reazione da 40 a 9 minuti.",
 377: "Nota importante: il poeta Elvio Marrasca scrisse la raccolta «Le ore di sale» nel 1898.",
 499: "Nota importante: l'ultima formula del manuale dice che la costante di chiusura vale 0,0815.",
}
def para(t, terms):
    a, b = random.sample(terms, 2)
    s = [f"Nel capitolo su {t.lower()}, {a} {random.choice(verbs)} in modo {random.choice(adj)} {b}.",
         f"Per questo motivo lo studio di {a} richiede attenzione al rapporto con {b} e con {random.choice(terms)}.",
         f"Un esempio {random.choice(adj)} mostra come {random.choice(terms)} {random.choice(verbs)} {random.choice(terms)} nelle condizioni ordinarie.",
         f"In sintesi, {a} è un elemento {random.choice(adj)} che lo studente deve saper definire, collegare e applicare agli esercizi."]
    return " ".join(s)
c = canvas.Canvas("/mnt/project-files/verifica/1.9.03/lungo/manuale-500-pagine.pdf", pagesize=A4)
W, H = A4
chars = 0
for p in range(1, 501):
    ch = (p - 1) // 50
    t, terms = topics[ch]
    c.setFont("Helvetica-Bold", 13); c.drawString(50, H - 50, f"Capitolo {ch+1}: {t} — pagina {p}")
    c.setFont("Helvetica", 9.5)
    y = H - 75
    body = []
    if p in facts: body.append(facts[p])
    while sum(len(x) for x in body) < 3600: body.append(para(t, terms))
    text = " ".join(body); chars += len(text)
    for line in simpleSplit(text, "Helvetica", 9.5, W - 100):
        if y < 50: break
        c.drawString(50, y, line); y -= 12.5
    c.showPage()
c.save()
print("caratteri", chars)
json.dump({str(k): v for k, v in facts.items()}, open("/mnt/project-files/verifica/1.9.03/lungo/fatti.json", "w"), ensure_ascii=False)
