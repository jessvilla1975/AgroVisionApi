"""Dibuja señales numeradas sobre las gráficas de stonesbig v1.2.0."""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "anotadas"
RED = (198, 40, 40)
NAVY = (15, 60, 140)
FONT = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", 28)
FONT_SM = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", 22)


def arrow(draw: ImageDraw.ImageDraw, start: tuple[int, int], end: tuple[int, int], fill: tuple[int, int, int], width: int = 5) -> None:
    draw.line([start, end], fill=fill, width=width)
    angle = math.atan2(end[1] - start[1], end[0] - start[0])
    back = angle + math.pi
    for delta in (-0.45, 0.45):
        tip = (
            end[0] + 22 * math.cos(back + delta),
            end[1] + 22 * math.sin(back + delta),
        )
        draw.line([end, tip], fill=fill, width=width)


def badge(draw: ImageDraw.ImageDraw, center: tuple[int, int], number: str, fill: tuple[int, int, int] = RED) -> None:
    radius = 22
    x, y = center
    draw.ellipse([x - radius, y - radius, x + radius, y + radius], fill=fill, outline=(255, 255, 255), width=3)
    box = draw.textbbox((0, 0), number, font=FONT)
    draw.text(
        (x - (box[2] - box[0]) / 2, y - (box[3] - box[1]) / 2 - 2),
        number,
        font=FONT,
        fill=(255, 255, 255),
    )


def note(draw: ImageDraw.ImageDraw, xy: tuple[int, int], text: str, fill: tuple[int, int, int] = RED) -> None:
    x, y = xy
    box = draw.textbbox((x, y), text, font=FONT_SM)
    pad = 6
    draw.rounded_rectangle(
        [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad],
        radius=8,
        fill=(255, 255, 255),
        outline=fill,
        width=3,
    )
    draw.text((x, y), text, font=FONT_SM, fill=fill)


def mark(draw: ImageDraw.ImageDraw, number: str, text_at: tuple[int, int], text: str, point: tuple[int, int], fill: tuple[int, int, int] = RED) -> None:
    note(draw, text_at, f"{number}  {text}", fill)
    badge_at = (text_at[0] - 8, text_at[1] + 16)
    arrow(draw, (text_at[0] + 8, text_at[1] + 28), point, fill)


def save(image: Image.Image, name: str) -> None:
    OUT.mkdir(exist_ok=True)
    image.save(OUT / name, optimize=True)
    print(name, image.size)


def annotate_results() -> None:
    image = Image.open(ROOT / "results.png").convert("RGB")
    draw = ImageDraw.Draw(image)
    # Rejilla 5 x 2 sobre 2400 x 1200.
    mark(draw, "1", (70, 70), "bajan", (250, 430))
    mark(draw, "2", (40, 700), "se estanca", (360, 980), NAVY)
    mark(draw, "3", (1960, 1000), "epoca 24", (2070, 760), (0, 120, 60))
    mark(draw, "4", (2140, 980), "epoca 120", (2320, 1040))
    mark(draw, "5", (1500, 70), "oscilan", (1680, 250), NAVY)
    save(image, "results.png")


def annotate_confusion() -> None:
    image = Image.open(ROOT / "confusion_matrix.png").convert("RGB")
    draw = ImageDraw.Draw(image)
    mark(draw, "1", (430, 280), "57 aciertos", (1100, 700))
    mark(draw, "2", (1680, 280), "36 falsos", (2100, 780), NAVY)
    mark(draw, "3", (430, 1450), "2 no vistas", (1050, 1500), (0, 120, 60))
    save(image, "confusion_matrix.png")


def annotate_confusion_norm() -> None:
    image = Image.open(ROOT / "confusion_matrix_normalized.png").convert("RGB")
    draw = ImageDraw.Draw(image)
    mark(draw, "1", (430, 280), "97% vistas", (1100, 700), (0, 120, 60))
    mark(draw, "2", (1680, 280), "no es el suelo entero", (2100, 780), NAVY)
    mark(draw, "3", (430, 1450), "3% no vistas", (1050, 1500))
    save(image, "confusion_matrix_normalized.png")


def annotate_pr() -> None:
    image = Image.open(ROOT / "BoxPR_curve.png").convert("RGB")
    draw = ImageDraw.Draw(image)
    mark(draw, "1", (180, 180), "precision 1.0", (520, 280), (0, 120, 60))
    mark(draw, "2", (640, 620), "cae fuerte", (1180, 400))
    save(image, "BoxPR_curve.png")


def annotate_f1() -> None:
    image = Image.open(ROOT / "BoxF1_curve.png").convert("RGB")
    draw = ImageDraw.Draw(image)
    mark(draw, "1", (620, 250), "mejor: confianza 0.50", (900, 340), (0, 120, 60))
    mark(draw, "2", (180, 700), "muchos falsos", (280, 620))
    mark(draw, "3", (1250, 700), "deja de ver piedras", (1400, 900), NAVY)
    save(image, "BoxF1_curve.png")


def annotate_p() -> None:
    image = Image.open(ROOT / "BoxP_curve.png").convert("RGB")
    draw = ImageDraw.Draw(image)
    mark(draw, "1", (900, 220), "precision 1.0 desde 0.74", (1180, 280), (0, 120, 60))
    save(image, "BoxP_curve.png")


def annotate_r() -> None:
    image = Image.open(ROOT / "BoxR_curve.png").convert("RGB")
    draw = ImageDraw.Draw(image)
    mark(draw, "1", (180, 180), "al abrir, ve todas", (360, 280), (0, 120, 60))
    mark(draw, "2", (900, 500), "cae despues de 0.50", (1050, 620))
    save(image, "BoxR_curve.png")


def annotate_labels() -> None:
    image = Image.open(ROOT / "labels.jpg").convert("RGB")
    draw = ImageDraw.Draw(image)
    mark(draw, "1", (80, 80), "918 cajas", (280, 180), NAVY)
    mark(draw, "2", (80, 980), "repartidas en la foto", (350, 1150))
    mark(draw, "3", (980, 900), "piedras chicas", (1250, 1100), (0, 120, 60))
    save(image, "labels.jpg")


def main() -> None:
    annotate_results()
    annotate_confusion()
    annotate_confusion_norm()
    annotate_pr()
    annotate_f1()
    annotate_p()
    annotate_r()
    annotate_labels()


if __name__ == "__main__":
    main()
