# Filament Fabric Lab

A browser clothing material viewer, extended with a **24-year-old adult** anime character: long straight black hair, white shirt, dark blazer, burgundy bow, arms and hands. The blazer follows the existing skirt color choices. Existing hosiery, skirt, leather trousers, footwear and standing poses remain available.

The upper body follows the approved concept sheet: a sculpted anime face with canvas-painted brown eyes, parted bangs, side locks, back hair to the waist, a standing shirt collar, a silk bow, a notched-lapel two-button blazer with pocket flaps and shirt cuffs, and fingers with nails. Geometry and textures are generated locally with the embedded Three.js.

This fork builds on [xiangyugd-crypto/filament-fabric-lab](https://github.com/xiangyugd-crypto/filament-fabric-lab), itself adapted from [Filament by liyue_ai](https://play.liyue.io/filament/). Original author credits and embedded third-party notices are retained. The upstream repository does not include a separate project license; the embedded Three.js MIT notice applies to Three.js.

## Run

Serve this directory with any static HTTP server, for example:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open `http://127.0.0.1:8080/`. No installation, build step, external model download or API key is needed. Keep `character.js` next to `index.html`.

## Verify

```sh
npm run check
```

Open `http://127.0.0.1:8080/tests/verify.html` for geometry, material and camera checks against the real scene. For a visual check, open the main page, rotate to the side and back, change standing pose and skirt color, zoom in, then return to the overview. Repeat at a narrow viewport.

The added upper outfit is a visual model. It does not add upper-garment tearing or undressing. The appearance concept is a design reference; the procedural 3D result is verified separately in the browser. This repository does not configure hosting or publishing.
