#!/usr/bin/env python3
"""
aQLite · genera los íconos de la app y la tarjeta para redes sociales.

Uso:  python3 herramientas/generar-imagenes.py [URL donde vivirá la app]
Requiere Pillow. Usa Liberation Mono Bold (mismas medidas que Courier New) e Inter
como sustituto local de Hanken Grotesk; si no están, toma la fuente que encuentre.

Parte de la colección Alchemy of Meaning (Alquimia del Significado).
© 2026 Héctor Cruz Juárez · https://hectorcruz.com.mx · GPL-3.0-or-later
"""
import glob
import os
from PIL import Image, ImageDraw, ImageFont

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VERDE, NEGRO, BLANCO, GRIS = '#b4f000', '#000000', '#ffffff', '#6b6b6b'


def fuente(patrones, tam):
    for p in patrones:
        for f in glob.glob(p, recursive=True):
            return ImageFont.truetype(f, tam)
    return ImageFont.load_default()


MONO = ['/usr/share/fonts/**/LiberationMono-Bold.ttf', '/usr/share/fonts/**/DejaVuSansMono-Bold.ttf', '/System/Library/Fonts/Supplemental/Courier New Bold.ttf']
SANS = ['/usr/share/fonts/**/HankenGrotesk-Regular.ttf', '/usr/share/fonts/**/Inter-Regular.otf', '/usr/share/fonts/**/DejaVuSans.ttf']
SANS_SEMI = ['/usr/share/fonts/**/HankenGrotesk-SemiBold.ttf', '/usr/share/fonts/**/Inter-SemiBold.otf', '/usr/share/fonts/**/DejaVuSans-Bold.ttf']


def icono(n, zona=1.0, fondo=VERDE, lite=True):
    """Ícono cuadrado: «aQ» en monoespaciada con el cursor delgado de Resonancias y LITE abajo.
    zona < 1 encoge el dibujo para los íconos enmascarables (círculo seguro del 80 %)."""
    s = 4  # sobremuestreo para bordes limpios
    N = n * s
    im = Image.new('RGB', (N, N), fondo)
    d = ImageDraw.Draw(im)
    k = zona
    f1 = fuente(MONO, int(N * 0.40 * k))
    f2 = fuente(MONO, int(N * 0.105 * k))
    cx, cy = N / 2, N / 2
    txt = 'aQ'
    w = d.textlength(txt, font=f1)
    x0 = cx - w / 2 - N * 0.03 * k
    d.text((x0, cy - N * 0.04 * k), txt, font=f1, fill=NEGRO, anchor='lm')
    # cursor delgado, firma de los títulos de Resonancias
    xc = x0 + w + N * 0.035 * k
    d.rectangle([xc, cy - N * 0.20 * k, xc + max(2, N * 0.022 * k), cy + N * 0.13 * k], fill=NEGRO)
    if lite:
        d.text((cx, cy + N * 0.25 * k), 'L I T E', font=f2, fill=NEGRO, anchor='mm')
    else:  # en tamaños chicos solo «aQ», centrado
        im = im.crop((0, int(N * 0.06 * k), N, N)).resize((N, N))
    return im.resize((n, n), Image.LANCZOS)


def tarjeta(url):
    """Tarjeta para compartir 1200 × 630 con el estilo de anuncio de Resonancias:
    fondo verde, marco negro, rótulo //, título en monoespaciada, barra negra con la URL,
    y la app en un teléfono a la derecha."""
    W, H = 1200, 630
    im = Image.new('RGB', (W, H), VERDE)
    d = ImageDraw.Draw(im)
    m = 22
    d.rectangle([m, m, W - m, H - m], outline=NEGRO, width=4)
    rot = fuente(MONO, 22)
    d.text((64, 70), '// ESPACIO RESONANCIAS REGALA', font=rot, fill=NEGRO)
    tit = fuente(MONO, 104)
    d.text((58, 118), 'AQLITE', font=tit, fill=NEGRO)
    tw = d.textlength('AQLITE', font=tit)
    d.rectangle([58 + tw + 10, 132, 58 + tw + 16, 222], fill=NEGRO)
    sub = fuente(SANS, 36)
    y = 250
    for linea in ['Tu teléfono es la cabina.', 'Micro media server', 'y show control.']:
        d.text((64, y), linea, font=sub, fill=NEGRO)
        y += 46
    det = fuente(SANS, 22)
    d.text((64, 412), 'Prototipos y narrativa escénica · gratis · libre', font=det, fill=NEGRO)
    # barra inferior
    d.rectangle([m, H - m - 70, W - m, H - m], fill=NEGRO)
    bar = fuente(MONO, 22)
    d.text((64, H - m - 35), url, font=bar, fill=VERDE, anchor='lm')
    d.text((W - 64, H - m - 35), 'ALBORADA 2027', font=bar, fill=VERDE, anchor='rm')
    # teléfono con la captura principal
    cap = os.path.join(RAIZ, 'docs', 'capturas', '01-principal.png')
    if os.path.exists(cap):
        sc = Image.open(cap).convert('RGB')
        ph_h = 500
        ph_w = int(ph_h * sc.width / sc.height)
        sc = sc.resize((ph_w, ph_h), Image.LANCZOS)
        # recorta la parte inferior para que el teléfono «salga» del marco por debajo de la barra
        px, py = W - ph_w - 92, 64
        caja = Image.new('RGB', (ph_w + 24, ph_h + 24), NEGRO)
        mask = Image.new('L', caja.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, caja.width - 1, caja.height - 1], radius=40, fill=255)
        caja.paste(sc, (12, 12))
        mi = Image.new('L', sc.size, 0)
        ImageDraw.Draw(mi).rounded_rectangle([0, 0, ph_w - 1, ph_h - 1], radius=30, fill=255)
        caja.paste(sc, (12, 12), mi)
        alto_vis = H - m - 70 - py
        caja = caja.crop((0, 0, caja.width, alto_vis))
        mask = mask.crop((0, 0, caja.width, alto_vis))
        im.paste(caja, (px, py), mask)
    return im


def main():
    import sys
    url = sys.argv[1] if len(sys.argv) > 1 else 'https://loquellega.github.io/aQLite/'
    url = url.replace('https://', '').replace('http://', '').rstrip('/')
    os.makedirs(os.path.join(RAIZ, 'iconos'), exist_ok=True)
    salida = {
        'iconos/icono-192.png': icono(192),
        'iconos/icono-512.png': icono(512),
        'iconos/icono-maskable-192.png': icono(192, zona=0.72),
        'iconos/icono-maskable-512.png': icono(512, zona=0.72),
        'iconos/apple-touch-icon.png': icono(180, zona=0.9),
        'iconos/favicon-32.png': icono(32, zona=1.25, lite=False),
        'iconos/favicon-16.png': icono(16, zona=1.3, lite=False),
        'tarjeta-redes.png': tarjeta(url),
    }
    for ruta, im in salida.items():
        im.save(os.path.join(RAIZ, ruta))
        print('ok', ruta, im.size)
    # favicon.ico con dos tamaños
    icono(48, zona=1.25, lite=False).save(os.path.join(RAIZ, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
    print('ok favicon.ico')


if __name__ == '__main__':
    main()
