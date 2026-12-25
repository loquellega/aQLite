# Formato `.aqlite` · proyecto con medios

Un archivo `.aqlite` guarda el show **y todos sus medios** (videos, imágenes, audios) en un solo archivo, para llevarlo a otro aparato o a la función.

## Estructura

| bytes | contenido |
|---|---|
| 0–7 | la firma `AQLITE01` (texto ASCII) |
| 8–11 | largo del encabezado en bytes (entero sin signo de 32 bits, little-endian) |
| 12 … 12+largo | encabezado JSON en UTF-8 |
| después | los archivos de medios, tal cual, uno tras otro |

El encabezado:

```json
{
  "formato": "aqlite-proyecto/1",
  "app": "aQLite v0.9",
  "guardado": "2026-12-24T22:41:00.000Z",
  "show": { "formato": "aqlite/1", "nombre": "…", "resolucion": [1280, 720], "superficies": [], "cues": [], "patron": {}, "nombresMedios": {} },
  "medios": [
    { "id": "k3x9a1b", "nombre": "media.mp4", "tipo": "video", "mime": "video/mp4", "tam": 933034,
      "dur": 6.0, "w": 1280, "h": 720, "inicio": 0, "largo": 933034 }
  ]
}
```

`inicio` cuenta desde el primer byte después del encabezado. Cada cue apunta a su medio por `id`.

## Por qué así

- **Sin base64 ni compresión:** los videos ya vienen comprimidos. Guardar es casi instantáneo aunque el proyecto pese gigas, y el archivo no crece.
- **Abrir no carga todo a la memoria:** se lee el encabezado y cada medio se toma como un pedazo del archivo. Importa en teléfonos.
- **Sin tope de tamaño.**
- Al abrirlo en un aparato que ya tiene el mismo archivo (mismo nombre, tipo y tamaño), se reusa en lugar de duplicarlo.

Solo se guardan los medios que usa algún cue. *Exportar solo la lista* sigue dando un `.json` sin medios; al importarlo, los cues buscan sus archivos por nombre.

## Versión de escritorio (pendiente)

La versión web ya trae todo lo que necesitaría una versión de escritorio con Electron (Windows, Mac y Linux): el mismo formato `.aqlite`, la ventana de salida y el motor. Con Electron se sumaría elegir la pantalla del proyector sin arrastrar ventanas, abrir un `.aqlite` con doble clic en cualquier sistema y, más adelante, las cámaras IP (RTSP) para los cues de señal. En computadoras con Chrome o Edge, la app instalada desde el navegador ya puede abrir un `.aqlite` con doble clic.
