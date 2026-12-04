"""Genera extension-respuestas/videos.js con los vídeos de ayuda.

Fuentes (en informacion/):
  - videos_palabras_clave.csv   nombre;titulo;claves;url   (claves separadas por |;
                                 "a+b" = deben aparecer ambas; "x*" = prefijo;
                                 url vacía = vídeo del servidor SAT)
  - listado_videos.xlsx         columna A nombre, B dispositivo, C cuándo usarlo
  - Videos SAT Enlaces.pdf      enlaces del servidor SAT (para comprobarlos)
  - *.txt                       se avisa de enlaces de vídeo que no estén en el CSV

Uso: python generar_videos.py [carpeta_informacion] [carpeta_extension]
"""

import csv
import json
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
import zlib
from pathlib import Path

SAT_BASE = "https://imotionhost.com/videos/sat/"
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
VIDEO_URL_RE = re.compile(r"https?://(?:www\.)?(?:youtube\.com|youtu\.be|imotionhost\.com)/\S+")


def read_xlsx(path):
    """{nombre: (dispositivo, cuando)} de la primera hoja."""
    z = zipfile.ZipFile(path)
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).iter(NS + "si"):
            shared.append("".join(t.text or "" for t in si.iter(NS + "t")))
    rows = {}
    for row in ET.fromstring(z.read("xl/worksheets/sheet1.xml")).iter(NS + "row"):
        cells = {}
        for c in row.iter(NS + "c"):
            v = c.find(NS + "v")
            if c.get("t") == "inlineStr":
                val = "".join(t.text or "" for t in c.iter(NS + "t"))
            elif v is None:
                val = ""
            elif c.get("t") == "s":
                val = shared[int(v.text)]
            else:
                val = v.text
            cells[re.sub(r"\d", "", c.get("r"))] = val.strip()
        name = cells.get("A", "")
        if name and name.lower() != "título" and row.get("r") != "1":
            rows[name] = (cells.get("B", ""), cells.get("C", ""))
    return rows


def read_pdf_links(path):
    data = path.read_bytes()
    uris = re.findall(rb"/URI\s*\(([^)]*)\)", data)
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", data, re.S):
        try:
            uris += re.findall(rb"/URI\s*\(([^)]*)\)", zlib.decompress(m.group(1)))
        except zlib.error:
            pass
    return {u.decode("latin-1") for u in uris}


def main():
    info = Path(sys.argv[1] if len(sys.argv) > 1 else "informacion")
    ext = Path(sys.argv[2] if len(sys.argv) > 2 else "extension-respuestas")

    xlsx = read_xlsx(info / "listado_videos.xlsx")
    pdf_links = read_pdf_links(info / "Videos SAT Enlaces.pdf")

    videos, warnings = [], []
    with (info / "videos_palabras_clave.csv").open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f, delimiter=";"):
            name = row["nombre"].strip()
            url = (row.get("url") or "").strip() or f"{SAT_BASE}{name}.mp4"
            if url.startswith(SAT_BASE) and url not in pdf_links:
                warnings.append(f"{name}: el enlace {url} no está en el PDF")
            device, when = xlsx.get(name, ("", ""))
            videos.append({
                "nombre": name,
                "titulo": row["titulo"].strip(),
                "url": url,
                "dispositivo": device,
                "cuando": when,
                "claves": [k.strip() for k in (row.get("claves") or "").split("|") if k.strip()],
            })

    known_names = {v["nombre"] for v in videos}
    known_urls = {v["url"].split("?")[0].split("&")[0] for v in videos}
    for name in xlsx:
        if name not in known_names:
            warnings.append(f"{name}: está en el Excel pero no en videos_palabras_clave.csv")
    for link in sorted(pdf_links - {v["url"] for v in videos}):
        warnings.append(f"enlace del PDF sin entrada en el CSV: {link}")
    for txt in info.rglob("*.txt"):
        for link in VIDEO_URL_RE.findall(txt.read_text(encoding="utf-8", errors="replace")):
            base = link.split("&")[0]
            if not any(base.startswith(k) or k.startswith(base.split("?")[0]) for k in known_urls):
                warnings.append(f"enlace en {txt.relative_to(info)} sin entrada en el CSV: {link}")

    out = ext / "videos.js"
    out.write_text(
        "// Generado por generar_videos.py a partir de informacion/. No editar a mano:\n"
        "// cambia informacion/videos_palabras_clave.csv o el Excel y vuelve a generarlo.\n"
        f"const VIDEOS = {json.dumps(videos, ensure_ascii=False, indent=2)};\n",
        encoding="utf-8",
    )
    print(f"Vídeos: {len(videos)} ({sum(1 for v in videos if v['claves'])} con palabras clave) -> {out}")
    for w in warnings:
        print("AVISO:", w)


if __name__ == "__main__":
    main()
