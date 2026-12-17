# Regional tower expansion
The next tower button cycles only through released maps. The viewing spaces are original virtual interiors using the Osaka architectural material/lighting approach, not exact replicas of real interiors. Nominal deck elevations and geographic origins are approximate; virtual lounge floors are not representations of public access.

## Stage 3: Yokohama
- Landmark Tower: 69F (nominal 273m observation deck) and virtual 70F lounge.
- Shin-Yokohama Prince Hotel: circular 41F/42F virtual lounge levels (42F top restaurant reference).
- Source: MLIT PLATEAU Yokohama 2024 LOD1, selected source tiles enumerated in `docs/*-survey-sources.json`, GSI seamless aerial imagery, standard road/water mask and GSI DEM. PLATEAU buildings retain surveyed geometry, reprojected and quantized to 0.25m. The host tower features are selectively masked to prevent blocking the playable deck. No synthetic surrounding building positions.
- The night atlas and building windows are artistic estimates, not measured nighttime photographs; building facades and tower interiors are authored visual interpretations.
- Browser verification: local data must load without external services; visual views from each deck; lift/touch/next-map interaction; software WebGL rendering is not a measurement of phone or real-GPU performance.

## Stage 4: Ikebukuro
- Sunshine 60: 60F garden observation space and virtual 59F lounge. Shared Harukas materials; garden islands, foliage, window-side seating.
- PLATEAU Tokyo 2025 LOD1: 214 meshes (2,303,374 triangles) in six districts; GSI day/night imagery and DEM. Source manifest: `docs/ikebukuro-survey-sources.json`.
- The host tower is an original silhouette; night lights are estimated.

## Stage 5: Seoul
- Lotte World Tower: original virtual 117F and 123F observation lounges.
- OpenStreetMap building footprints, source height tags/levels or estimated height; 3994 buildings in 300 batches. EOxCloudless 2016 10m-class satellite imagery and Terrarium elevation. This is not a PLATEAU survey or current aerial photography. License, extent and reproduction: [seoul-sources.md](seoul-sources.md).
