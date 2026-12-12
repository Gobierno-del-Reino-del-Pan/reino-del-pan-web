"""Prepara registro_civil (copia exacta del bot) para ejecutarse desde la web.

Usa los logos de api/src y la fuente DejaVu Sans de api/fonts, igual que el bot.
"""
from pathlib import Path

import registro_civil
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

_API = Path(__file__).resolve().parent / "api"
registro_civil.ASSETS = _API / "src"
if "RC-Regular" not in pdfmetrics.getRegisteredFontNames():
    _regular, _bold = _API / "fonts" / "DejaVuSans.ttf", _API / "fonts" / "DejaVuSans-Bold.ttf"
    if _regular.is_file() and _bold.is_file():
        pdfmetrics.registerFont(TTFont("RC-Regular", str(_regular)))
        pdfmetrics.registerFont(TTFont("RC-Bold", str(_bold)))
