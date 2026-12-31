# Materials and motion

Use `references` with kind `parts` before analysing a local photograph. Inspect the matching map with `parts` using project and name. To check a pixel, also pass integer x and y measured from the top left of the original. The response includes the selected material, motion description, physics, area totals and analysis. Search uses material names and tags.

On a miss, the visual agent inspects the image and supplies the outlines. Trace the hairline, gaps and overlapping locks at the original resolution. Record estimates in shadow in the analysis field. Look at structure as well as colour. The server validates and converts this analysis to a material ID for each point. It does not infer a new subject from a file name or track unseen surfaces. Keep private captures local.

## Save a version

Example arguments for the `parts` tool, assuming an imported 320 × 400 image. Adjust the polygon and guides to the actual subject.

```json
{
  "project":"study","name":"portrait-v1",
  "map":{
    "format":"vision-parts-1","source":"assets/head.png","size":[320,400],
    "analysis":"One lock over the left temple. The lower edge is estimated.",
    "materials":[
      {"id":0,"name":"background"},
      {"id":1,"name":"skin","tags":["forehead"],"motion":"Follows the head."},
      {"id":4,"name":"hair","tags":["fringe","capelli"],"physics":{
        "type":"strands","amplitude":0.08,"inertia":0.16,"stiffness":1.1,"delay":1.9,
        "guides":[{"root":[112,42],"tip":[79,132],"radius":28}]
      }}
    ],
    "regions":[
      {"material":1,"polygon":[[70,57],[248,55],[232,266],[162,309],[80,267]]},
      {"material":4,"polygon":[[56,57],[122,30],[136,62],[83,147],[59,118]]}
    ]
  }
}
```

Files are create-only under `assets/<name>.parts.json`. Increment the version to revise. Use up to 64 distinct IDs (0–63). Uncovered pixels have ID 0. Later polygons win, including ID 0 to reopen a gap. Overlay eyes, brows and separate strands in the desired order. Use the same image and size for all regions. A render resizes and centre-crops image and map together. The GPU stores the ID alongside the source RGB.

## Drive the drawing

Set top-level `photo` to `assets/head.png`, `partMap` to `assets/portrait-v1.parts.json` and use an act with `"world":"photo","set":{"wind":0.8}`. Animate wind around zero. A custom world can call `rlPart(i)`, `rlPartAt(pixelUV)` or `rlWindUV(pixelUV,tt,wind,lag)` with a map. Coordinates are in the cropped source raster, before any face deformation. Apply the same inverse projection to the lookup and artwork. Use distinct control names such as `headTurn` and `headTilt` to avoid a second rotation through common layer controls `turn` and `tilt`.

Only `physics.type="strands"` opts into wind. Each guide specifies root and tip in original pixels and a radius from 1 to 4096. Up to 40 guides across all materials. Amplitude 0–0.35 scales wind, inertia 0–1 scales the supplied lag, stiffness 0.15–20 resists bending and delay 0–8 sets the phase difference along the guide. The photo world supplies zero lag. Custom worlds can drive lag from head acceleration. Other physics fields are metadata for individual rigs. Neighbouring guides blend. Sampling stays within the material, so the existing silhouette limits travel. Large crossings require another layer and a view of the uncovered skin.

For a wind isolation test, render identical timestamps at wind 0 and 1, keep lag constant and switch off bloom and defocus. Compare RGB before compression against the projected labels. Check visible hair changes and zero changes outside hair. Inspect the overlay separately because this test cannot detect a wrongly traced region.
