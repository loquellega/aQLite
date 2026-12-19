#!/usr/bin/env python3
"""
aQLite · arma el paquete para subir a tu hosting.

Uso:
  python3 herramientas/empaquetar.py https://espacioresonancias.com/aqlite/

Crea aqlite-vX.zip con la carpeta «aqlite» lista para subir por FTP o el administrador
de archivos. Pone tu URL en la tarjeta para compartir (og:image, canonical) y vuelve
a dibujar la imagen de la tarjeta con esa dirección. Sin URL usa GitHub Pages.

Parte de la colección Alchemy of Meaning (Alquimia del Significado).
© 2026 Héctor Cruz Juárez · https://hectorcruz.com.mx · GPL-3.0-or-later
"""
import importlib.util
import os
import re
import shutil
import sys
import tempfile
import zipfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE_GITHUB = 'https://loquellega.github.io/aQLite/'
ARCHIVOS = ['index.html', 'salida.html', 'app.js', 'motor.js', 'i18n.js', 'estilo.css', 'sw.js', 'manifest.webmanifest',
            'favicon.ico', '.htaccess', 'tarjeta-redes.png', 'LICENSE', 'README.md']
CARPETAS = ['iconos']
CAPTURAS = ['01-principal.png', '07-escritorio-sala.png', '09-patron.png']  # las usa el manifiesto


def main():
    url = sys.argv[1] if len(sys.argv) > 1 else BASE_GITHUB
    if not url.startswith('https://'):
        print('La URL debe empezar con https:// (la app necesita HTTPS para instalarse).')
        sys.exit(1)
    if not url.endswith('/'):
        url += '/'
    version = re.search(r"VERSION = '([^']+)'", open(os.path.join(RAIZ, 'app.js'), encoding='utf-8').read()).group(1)
    tmp = tempfile.mkdtemp()
    dest = os.path.join(tmp, 'aqlite')
    os.makedirs(os.path.join(dest, 'docs', 'capturas'))
    for f in ARCHIVOS:
        shutil.copy2(os.path.join(RAIZ, f), os.path.join(dest, f))
    for c in CARPETAS:
        shutil.copytree(os.path.join(RAIZ, c), os.path.join(dest, c))
    for c in CAPTURAS:
        shutil.copy2(os.path.join(RAIZ, 'docs', 'capturas', c), os.path.join(dest, 'docs', 'capturas', c))
    # la URL del hosting en la tarjeta para compartir
    idx = os.path.join(dest, 'index.html')
    html = open(idx, encoding='utf-8').read().replace(BASE_GITHUB, url)
    open(idx, 'w', encoding='utf-8').write(html)
    if url != BASE_GITHUB:
        spec = importlib.util.spec_from_file_location('gen', os.path.join(RAIZ, 'herramientas', 'generar-imagenes.py'))
        gen = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(gen)
        gen.tarjeta(url.replace('https://', '').rstrip('/')).save(os.path.join(dest, 'tarjeta-redes.png'))
    salida = os.path.join(os.getcwd(), 'aqlite-' + version + '.zip')
    with zipfile.ZipFile(salida, 'w', zipfile.ZIP_DEFLATED) as z:
        for base, _, archivos in os.walk(dest):
            for a in archivos:
                ruta = os.path.join(base, a)
                z.write(ruta, os.path.relpath(ruta, tmp))
    shutil.rmtree(tmp)
    print('Listo:', salida)
    print('Sube el contenido de la carpeta «aqlite» a', url)


if __name__ == '__main__':
    main()
