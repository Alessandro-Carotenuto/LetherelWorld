"""Split the camp export across two portrait A4 pages at one inch per tile."""
import argparse
import zlib
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps/accampamento-banditi-foresta"
STEM = "accampamento-banditi-foresta"
MM = 72 / 25.4
PAGE_W, PAGE_H = 210 * MM, 297 * MM
MAP_W, MAP_H = 7 * 72, 10 * 72
LEFT, BOTTOM = (PAGE_W - MAP_W) / 2, (PAGE_H - MAP_H) / 2


def stream(dictionary, data):
    return f"<< {dictionary} /Length {len(data)} >>\nstream\n".encode("ascii") + data + b"\nendstream"


def page_marks(side, number):
    def label(x, y, size, text):
        text = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        return f"BT /F1 {size} Tf 1 0 0 1 {x:.4f} {y:.4f} Tm ({text}) Tj ET\n"

    commands = "0.19 0.17 0.13 rg 0.35 0.33 0.29 RG 0.45 w\n"
    commands += label(LEFT, PAGE_H - 28, 12, f"Accampamento di banditi - {side}")
    commands += label(LEFT, PAGE_H - 42, 8, f"Pagina {number}/2  |  1 quadretto = 25,4 mm")
    commands += f"q {MAP_W} 0 0 {MAP_H} {LEFT:.6f} {BOTTOM:.6f} cm /Im0 Do Q\n"
    for x in (LEFT, LEFT + MAP_W):
        for y in (BOTTOM, BOTTOM + MAP_H):
            sx, sy = (-1 if x == LEFT else 1), (-1 if y == BOTTOM else 1)
            commands += f"{x + sx*2:.4f} {y:.4f} m {x + sx*8:.4f} {y:.4f} l S\n"
            commands += f"{x:.4f} {y + sy*2:.4f} m {x:.4f} {y + sy*8:.4f} l S\n"
    commands += label(LEFT, 29, 8, "Stampa al 100%. Unisci i bordi interni delle due pagine.")
    return commands.encode("ascii")


def make_pdf(image):
    if image.size != (14 * 192, 10 * 192):
        raise ValueError(f"Expected 192 pixels per tile, got {image.size}")
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>"]
    for i, side in enumerate(("Ovest", "Est")):
        image_id, content_id = 4 + 3*i, 5 + 3*i
        objects.append((f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_W:.6f} {PAGE_H:.6f}] "
                        f"/Resources << /XObject << /Im0 {image_id} 0 R >> /Font << /F1 9 0 R >> >> "
                        f"/Contents {content_id} 0 R >>").encode("ascii"))
        crop = image.crop((i*7*192, 0, (i+1)*7*192, 10*192)).convert("RGB")
        data = zlib.compress(crop.tobytes(), 6)
        objects.append(stream(f"/Type /XObject /Subtype /Image /Width {crop.width} /Height {crop.height} "
                              "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode", data))
        objects.append(stream("", page_marks(side, i+1)))
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    pdf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for n, obj in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf.extend(f"{n} 0 obj\n".encode("ascii") + obj + b"\nendobj\n")
    xref = len(pdf)
    pdf.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("ascii"))
    for offset in offsets[1:]:
        pdf.extend(f"{offset:010} 00000 n \n".encode("ascii"))
    pdf.extend((f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n").encode("ascii"))
    return pdf


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    versions = parser.add_mutually_exclusive_group()
    versions.add_argument("--tattica", action="store_true", help="Print the revised terrain layout")
    versions.add_argument("--v2", action="store_true", help="Print the stream and open-tent revision")
    versions.add_argument("--v3", action="store_true", help="Print the closed-tent stream revision")
    args = parser.parse_args()
    stem = f"{STEM}-v3" if args.v3 else f"{STEM}-v2" if args.v2 else f"{STEM}-tattica" if args.tattica else STEM
    with Image.open(OUT / f"{stem}.png") as image:
        pdf = make_pdf(image)
    destination = OUT / f"{stem}.pdf"
    with destination.open("wb" if args.replace else "xb") as file:
        file.write(pdf)
    print(destination)


if __name__ == "__main__":
    main()
