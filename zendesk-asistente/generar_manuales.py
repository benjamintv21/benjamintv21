"""Genera la base de conocimientos de manuales para la extensión de respuestas.

Recorre los PDF de informacion/ (salvo el listado de vídeos), extrae el texto con
pdftotext, lo divide en secciones por los títulos en mayúsculas y calcula los
términos más característicos de cada sección (tf-idf). Resultado:
  - extension-respuestas/manuales.js   secciones (producto, título, página, texto, términos)
  - extension-respuestas/manuales/     copia de los PDF, para abrirlos por la página

Uso: python generar_manuales.py [carpeta_informacion] [carpeta_extension]
"""

import json
import math
import re
import shutil
import subprocess
import sys
import unicodedata
from collections import Counter
from pathlib import Path

EXCLUDE = {"Videos SAT Enlaces.pdf"}
MIN_WORDS = 12          # secciones más cortas se unen a la anterior
MAX_TEXT_CHARS = 2500   # texto guardado por sección
TOP_TERMS = 25

# Producto de cada manual (por palabras del nombre del archivo).
PRODUCTS = [
    ("electropilates", "Electropilates"),
    ("v25", "i-motion V25"),
    ("ishape", "iShape"),
    ("bike", "Shape Bike"),
    ("space", "Shape Space"),
    ("iface", "iFace"),
    ("iphysio", "iPhysio"),
]

STOPWORDS = set("""
a al algo algun alguna algunas alguno algunos ante antes aqui asi aun bajo bien cada como con
contra cual cuando de del desde donde dos durante e el ella ellas ello ellos en entre era es esa
esas ese eso esos esta estas este esto estos estan estar fue ha haber hace hacer han hasta hay
la las le les lo los mas me mediante mi mismo mucho muy nada ni no nos o otra otras otro otros
para pero poco por porque puede pueden que se segun ser si sin sobre solo su sus tambien tanto
te tiene tienen todo todos tras tu un una uno unos usted y ya pulsar pulsando pantalla apartado
opcion opciones permite seleccionar aparecera aparece debe deben forma parte cual manual pagina
ejemplo imagen siguiente siguientes nuevo nueva i-motion imotion
""".split())
# Nombres de producto: sirven para saber de qué equipo se habla (PRODUCTOS_MANUAL en
# sinonimos.js), no para elegir sección; si no, ganan las introducciones.
STOPWORDS |= set("""
shape space bike v25 v21 ishape iphysio physio iface electropilates pilates pro equipo profesional
introduccion manual uso
""".split())


def find_pdftotext():
    exe = shutil.which("pdftotext")
    if exe:
        return exe
    for p in (r"C:\Program Files\Git\mingw64\bin\pdftotext.exe", r"C:\Program Files\Git\usr\bin\pdftotext.exe"):
        if Path(p).exists():
            return p
    sys.exit("No encuentro pdftotext (viene con Git para Windows o con poppler).")


def normalize(text):
    text = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


def stem(word):
    """Raíz muy simple (plurales) compartida con la extensión."""
    if len(word) > 4 and word.endswith("es"):
        return word[:-2]
    if len(word) > 3 and word.endswith("s"):
        return word[:-1]
    return word


def tokens(text):
    return [stem(w) for w in re.findall(r"[a-z0-9ñ]+", normalize(text))
            if len(w) > 2 and w not in STOPWORDS and not w.isdigit()]


def is_heading(line):
    s = line.strip()
    letters = [c for c in s if c.isalpha()]
    if len(letters) < 4 or len(s) > 70 or len(s.split()) > 9:
        return False
    if re.search(r"\.{3,}|\s\d+(-\d+)?$", s):  # líneas del índice
        return False
    if re.search(r"UNE-EN|IEC|ISO\s\d", s) or re.search(r"[.,;”\"]$", s) or not s[0].isalnum() and s[0] not in "¡¿":
        return False  # normas, finales de frase en mayúsculas, viñetas
    upper = sum(c.isupper() for c in letters)
    return upper / len(letters) >= 0.85


def clean(lines):
    text = "\n".join(re.sub(r"\s{2,}", " ", l.strip()) for l in lines if l.strip())
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)          # palabras partidas por guion
    text = re.sub(r"(?<![.:;!?)])\n(?=[a-záéíóúñ])", " ", text)  # une líneas de un mismo párrafo
    text = re.sub(r"\n\d{1,3}$", "", text)                 # número de página final
    return text.strip()


def sections_of(pdf, pdftotext):
    out = subprocess.run([pdftotext, "-enc", "UTF-8", "-layout", str(pdf), "-"],
                         capture_output=True, check=True).stdout.decode("utf-8", "replace")
    sections, current = [], None
    for page_no, page in enumerate(out.split("\f"), start=1):
        if re.search(r"ÍNDICE|INDICE", page) and page_no <= 3:
            continue
        for line in page.splitlines():
            if is_heading(line):
                title = re.sub(r"\s{2,}", " ", line.strip())
                if current and current["title"] == title:
                    continue  # mismo título en la página siguiente: misma sección
                if current and len(" ".join(current["lines"]).split()) < MIN_WORDS:
                    # Sección vacía: el título se suma al de la siguiente.
                    current["title"] = f'{current["title"]} · {title}'
                    continue
                current = {"title": title, "page": page_no, "lines": []}
                sections.append(current)
            elif current:
                current["lines"].append(line)
    return [s for s in sections if len(" ".join(s["lines"]).split()) >= MIN_WORDS]


ACRONYMS = {"mci", "ems", "led", "pin", "ir", "ram", "rgb", "usb", "wifi", "v25", "v21", "v45", "v5", "sat", "kcal"}


def pretty_title(title):
    if not title.isupper():
        return title
    words = title.lower().split()
    out = [w.upper() if w.strip("():-.·") in ACRONYMS else w for w in words]
    text = " ".join(out)
    text = re.sub(r"(^|· )([a-zñáéíóú¡¿])", lambda m: m.group(1) + m.group(2).upper(), text)
    return re.sub(r"\bi-(\w)", lambda m: "i-" + m.group(1), text)


def product_of(name):
    n = normalize(name)
    for key, label in PRODUCTS:
        if key in n.replace(" ", ""):
            return label
    return Path(name).stem


def main():
    info = Path(sys.argv[1] if len(sys.argv) > 1 else "informacion")
    ext = Path(sys.argv[2] if len(sys.argv) > 2 else "extension-respuestas")
    pdftotext = find_pdftotext()
    pdf_dir = ext / "manuales"
    pdf_dir.mkdir(exist_ok=True)

    entries = []
    for pdf in sorted(info.rglob("*.pdf")):
        if pdf.name in EXCLUDE:
            continue
        safe_name = re.sub(r"[^A-Za-z0-9_.-]+", "_", pdf.name)
        shutil.copy2(pdf, pdf_dir / safe_name)
        secs = sections_of(pdf, pdftotext)
        for s in secs:
            text = clean(s["lines"])
            entries.append({
                "producto": product_of(pdf.name),
                "archivo": f"manuales/{safe_name}",
                "titulo": " · ".join(pretty_title(t) for t in s["title"].split(" · ")),
                "pagina": s["page"],
                "texto": text[:MAX_TEXT_CHARS],
                "_tokens": tokens(s["title"]) * 3 + tokens(text),
            })
        print(f"{pdf.name}: {len(secs)} secciones")

    # tf-idf: términos característicos de cada sección.
    df = Counter()
    for e in entries:
        df.update(set(e["_tokens"]))
    n = len(entries)
    for e in entries:
        tf = Counter(e.pop("_tokens"))
        total = sum(tf.values()) or 1
        scored = {t: (c / total) * math.log(n / df[t]) for t, c in tf.items()}
        top = sorted(scored.items(), key=lambda kv: -kv[1])[:TOP_TERMS]
        peak = top[0][1] if top else 1
        e["terminos"] = {t: round(w / peak, 2) for t, w in top}

    (ext / "manuales.js").write_text(
        "// Generado por generar_manuales.py a partir de los PDF de informacion/. No editar a mano.\n"
        f"const MANUALES = {json.dumps(entries, ensure_ascii=False)};\n",
        encoding="utf-8",
    )
    print(f"Total: {len(entries)} secciones -> {ext / 'manuales.js'}")


if __name__ == "__main__":
    main()
