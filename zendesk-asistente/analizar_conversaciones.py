"""Busca textos repetidos en las conversaciones exportadas (conversaciones/*.txt).

Genera en analisis/:
  - agente_frases_repetidas.csv   frases de agentes que se repiten en muchos tickets
                                  (candidatas a macros / respuestas automáticas)
  - cliente_expresiones.csv       expresiones de 3-5 palabras frecuentes en los
                                  mensajes de clientes (temas / intenciones recurrentes)
  - cliente_primer_mensaje.csv    expresiones frecuentes solo en el primer mensaje
                                  del cliente (motivo de contacto)

Uso: python analizar_conversaciones.py [carpeta_conversaciones] [carpeta_salida]
"""

import csv
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROLE_RE = re.compile(r"^(Cliente|Agente):\s*$")
SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?¿¡])\s+|\n+")
WORD_RE = re.compile(r"[a-zñ]+")

# Palabras vacías (es/it/en) que no forman una expresión útil por sí solas.
STOPWORDS = set("""
a al algo como con de del el en es esta este esto ha hay la las le lo los me mi
muy no nos o para pero por que se si sin su sus te tu un una y ya yo
il di che e la le lo gli per non un una con mi ti si ho ha
the to and of a in is it you i for on that this be
le les des du et est pour avec une je vous pas sur au ce qui
os as do da das dos em um uma com não ao na no meu
""".split())

MIN_TICKETS = 3  # una frase/expresión debe aparecer en al menos este nº de tickets

# Nombres con los que firman los agentes en las transcripciones de chat.
AGENT_NAMES = {"Carlos", "Luis Miguel"}
TRANSCRIPT_LINE_RE = re.compile(r"^\s*\(\d{1,2}:\d{2}(?::\d{2})?\)\s+(.+?)( cargó)?:\s?(.*)$")

# Palabras muy frecuentes y propias de cada idioma, para detectar el idioma del ticket.
LANG_WORDS = {
    "es": set("el los las del que y para por con una es pero como gracias hola muy esta estoy tengo".split()),
    "en": set("the and you to is for with this that have thank thanks hello please my can".split()),
    "fr": set("le les des et est pour avec une vous je merci bonjour pas sur mon nous".split()),
    "it": set("il gli che e per con una sono non grazie ciao buongiorno mi ho della questo".split()),
    "pt": set("os das que e para com uma não obrigado obrigada olá você está tenho meu muito".split()),
}


def detect_language(messages):
    """Idioma del ticket según los mensajes del cliente (o todos si no hay)."""
    texts = [t for r, t in messages if r == "Cliente"] or [t for _, t in messages]
    words = re.findall(r"[a-zà-ÿñçãõ]+", " ".join(texts).lower())
    scores = {lang: sum(w in vocab for w in words) for lang, vocab in LANG_WORDS.items()}
    lang, score = max(scores.items(), key=lambda kv: kv[1])
    return lang if score >= 3 else "otro"


def normalize(text):
    text = unicodedata.normalize("NFKD", text.lower())
    text = "".join(c for c in text if not unicodedata.combining(c) or c == "̃")
    text = unicodedata.normalize("NFC", text)
    text = re.sub(r"https?://\S+", "<url>", text)
    text = re.sub(r"\S+@\S+", "<email>", text)
    text = re.sub(r"\d+", "<n>", text)
    return re.sub(r"\s+", " ", text).strip(" .,;:!?¡¿-")


def parse(path):
    """Devuelve [(rol, texto), ...] de un archivo exportado."""
    blocks, role, buf = [], None, []
    for line in path.read_text(encoding="utf-8").splitlines()[1:]:
        m = ROLE_RE.match(line)
        if m:
            if role and buf:
                blocks.append((role, "\n".join(buf).strip()))
            role, buf = m.group(1), []
        else:
            buf.append(line)
    if role and buf:
        blocks.append((role, "\n".join(buf).strip()))

    messages = []
    for role, text in blocks:
        messages.extend(split_transcript(role, text.replace("&nbsp;", " ")))
    return messages


def split_transcript(role, text):
    """Los chats de WhatsApp llegan como un único comentario con líneas
    "(9:51:06) Nombre: mensaje"; se separan por quién habla."""
    if not any(TRANSCRIPT_LINE_RE.match(line) for line in text.splitlines()):
        return [(role, text)]
    messages, speaker_role, buf = [], None, []
    for line in text.splitlines():
        m = TRANSCRIPT_LINE_RE.match(line)
        if m:
            if speaker_role and buf:
                messages.append((speaker_role, "\n".join(buf).strip()))
            name, uploaded, rest = m.groups()
            speaker_role = "Agente" if name.strip() in AGENT_NAMES else "Cliente"
            buf = [] if uploaded else [rest]  # "X cargó: image.png" no es texto
        elif speaker_role:
            buf.append(line)
    if speaker_role and buf:
        messages.append((speaker_role, "\n".join(buf).strip()))
    return [(r, t) for r, t in messages if t]


def ngrams(text, sizes=(3, 4, 5)):
    words = WORD_RE.findall(normalize(text))
    for n in sizes:
        for i in range(len(words) - n + 1):
            gram = words[i:i + n]
            if gram[0] in STOPWORDS or gram[-1] in STOPWORDS:
                continue
            yield " ".join(gram)


def write_csv(path, header, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(header)
        w.writerows(rows)


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else "conversaciones")
    out = Path(sys.argv[2] if len(sys.argv) > 2 else "analisis")
    out.mkdir(exist_ok=True)

    by_lang = defaultdict(dict)
    for path in sorted(src.glob("*.txt")):
        messages = parse(path)
        by_lang[detect_language(messages)][path.stem] = messages

    write_csv(out / "idiomas.csv", ["ticket", "idioma"],
              sorted((tid, lang) for lang, convs in by_lang.items() for tid in convs))
    print(f"Conversaciones analizadas: {sum(len(c) for c in by_lang.values())}")
    all_convs = {tid: m for convs in by_lang.values() for tid, m in convs.items()}
    # Secuencias de mensajes para generar_siguientes.js (extensión de respuestas).
    with (out / "secuencias.json").open("w", encoding="utf-8") as f:
        json.dump(all_convs, f, ensure_ascii=False)
    n = common_replies(all_convs, out / "respuestas_comunes.csv")
    print(f"Respuestas de agente comunes (todos los idiomas): {n}")
    for lang, convs in sorted(by_lang.items(), key=lambda kv: -len(kv[1])):
        print(f"\n[{lang}] {len(convs)} conversaciones")
        analyze(convs, out / lang)


def common_replies(convs, path, top_words=12):
    """Mensajes completos de agente que se repiten (normalizados) y las palabras
    del cliente que más los preceden, comparadas con su frecuencia general."""
    reply_tickets = defaultdict(set)
    reply_example = {}
    prev_words = defaultdict(Counter)
    global_words = Counter()

    for tid, messages in convs.items():
        last_client = ""
        for role, text in messages:
            if role == "Cliente":
                last_client = text
                global_words.update(set(content_words(text)))
                continue
            key = normalize(text)
            if len(key.split()) < 3:
                continue
            reply_tickets[key].add(tid)
            reply_example.setdefault(key, text.strip())
            if last_client:
                prev_words[key].update(set(content_words(last_client)))

    total = sum(global_words.values()) or 1
    rows = []
    for key, tickets in sorted(reply_tickets.items(), key=lambda kv: -len(kv[1])):
        if len(tickets) < MIN_TICKETS:
            break
        pw = prev_words[key]
        n = sum(pw.values()) or 1
        # Palabras sobrerrepresentadas antes de esta respuesta (lift), con mínimo 2 apariciones.
        lifted = sorted(
            (w for w, c in pw.items() if c >= 2),
            key=lambda w: -(pw[w] / n) / (global_words[w] / total),
        )[:top_words]
        rows.append((len(tickets), reply_example[key].replace("\n", " ⏎ "),
                     " ".join(lifted), ", ".join(sorted(tickets)[:5])))
    write_csv(path, ["tickets", "respuesta", "palabras_cliente_antes", "ejemplos"], rows)
    return len(rows)


def content_words(text):
    return [w for w in WORD_RE.findall(normalize(text)) if len(w) > 2 and w not in STOPWORDS]


def analyze(convs, out):
    out.mkdir(exist_ok=True)

    agent_tickets = defaultdict(set)
    agent_example = {}
    client_tickets = defaultdict(set)
    first_tickets = defaultdict(set)

    for tid, messages in convs.items():
        first_client_seen = False
        for role, text in messages:
            if role == "Agente":
                for sentence in SENTENCE_SPLIT_RE.split(text):
                    key = normalize(sentence)
                    if len(key.split()) < 4:
                        continue
                    agent_tickets[key].add(tid)
                    agent_example.setdefault(key, sentence.strip())
            else:
                grams = set(ngrams(text))
                for g in grams:
                    client_tickets[g].add(tid)
                if not first_client_seen:
                    first_client_seen = True
                    for g in grams:
                        first_tickets[g].add(tid)

    def ranked(index):
        items = [(k, v) for k, v in index.items() if len(v) >= MIN_TICKETS]
        return sorted(items, key=lambda kv: (-len(kv[1]), kv[0]))

    agent_rows = [
        (len(v), agent_example[k], ", ".join(sorted(v)[:5])) for k, v in ranked(agent_tickets)
    ]
    write_csv(out / "agente_frases_repetidas.csv",
              ["tickets", "frase", "ejemplos"], agent_rows)

    def gram_rows(index):
        rows, kept = [], []
        for k, v in ranked(index):
            # Evitar repetir expresiones contenidas en otra más larga con los mismos tickets.
            if any(k in longer and len(v) == lv for longer, lv in kept):
                continue
            kept.append((k, len(v)))
            rows.append((len(v), k, ", ".join(sorted(v)[:5])))
        return rows

    client_rows = gram_rows(client_tickets)
    first_rows = gram_rows(first_tickets)
    write_csv(out / "cliente_expresiones.csv", ["tickets", "expresion", "ejemplos"], client_rows)
    write_csv(out / "cliente_primer_mensaje.csv", ["tickets", "expresion", "ejemplos"], first_rows)

    print(f"  Frases de agente repetidas (>= {MIN_TICKETS} tickets): {len(agent_rows)}")
    print(f"  Expresiones de cliente frecuentes: {len(client_rows)}")
    print(f"  Expresiones en primer mensaje: {len(first_rows)}")
    print(f"  Resultados en: {out.resolve()}")


if __name__ == "__main__":
    main()
