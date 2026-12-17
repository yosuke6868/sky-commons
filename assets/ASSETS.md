# Third-stage visual assets

Local texture sets (diffuse, OpenGL normal and roughness, 1K except fabric 512px) from
[Poly Haven](https://polyhaven.com/license), CC0. Images resized or encoded to WebP;
stone, roof and fabric color maps are adjusted to fit the architectural palette.

- [marble_01](https://polyhaven.com/a/marble_01)
- [oak_wood_planks](https://polyhaven.com/a/oak_wood_planks)
- [terrazzo_tiles](https://polyhaven.com/a/terrazzo_tiles)
- [rough_linen](https://polyhaven.com/a/rough_linen)
- [smooth_concrete_floor](https://polyhaven.com/a/smooth_concrete_floor)

The following 1K glTF models and their original maps are repackaged as GLB
(the geometry is unchanged); scene instances are fitted to original collision footprints:
- [sofa_03](https://polyhaven.com/a/sofa_03)
- [dining_chair_02](https://polyhaven.com/a/dining_chair_02)
- [potted_plant_02](https://polyhaven.com/a/potted_plant_02)

Original city footprints and surveyed heights: Osaka 2024 PLATEAU / MLIT,
aerial imagery and elevation: GSI. Window colors and interior design are illustrative.

## Osaka night radiance (artistic lighting approximation)

Source: [GSI tiles](https://maps.gsi.go.jp/development/ichiran.html), layers
`std` and `seamlessphoto`. Original tiles were processed by SKY COMMONS into
new night-light textures (2026-12-17); these are not GSI night imagery,
not measured occupancy/lighting, nor intended for geographic navigation.
See `scripts/generate-night-atlas.py` for the reproducible process.

The files in `night-overview/` cache unmodified PLATEAU 2024 coarse survey
geometry for seven western/northern districts; the cache only rewrites
resource URLs to bundled root models. Children load the official survey URLs.
Sources: `night-overview/index.json`. Rebuild via `scripts/cache-night-overview.py`.

## Tokyo maps (2025)
- `tokyo-tiles.json`: filtered official MLIT PLATEAU Tokyo 2025 LOD1 composite (district roots near the tower; Minato replaced by official LOD2), obtained from `https://api.plateauview.mlit.go.jp/datacatalog/3dtiles/13-bldg-lod1-2025/tileset.json` and `.../13-bldg-maxlod2-latest/tileset.json`. Real building geography; artistic day/night facade shading.
- `tokyo-overview/`: seven original official LOD1 district root b3dm tiles (Minato, Shibuya, Shinjuku, Chiyoda, Chuo, Koto, Shinagawa), unmodified bytes, as local coarse fallback. Attribution: 国土交通省 PLATEAU (2025).
- `tokyo-aerial-12.webp`: mosaic of nine 国土地理院 seamlessphoto tiles z12, x3636–3638, y1612–1614, resized only by native tile assembly, encoded WebP. No simulated city layout. Night brightness is inferred, not measured.
- Tower shells and interiors are original approximations, not surveyed indoor geometry. Heights are nominal; site ellipsoid offsets are approximate.
