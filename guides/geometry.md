# Geometric archive and musical direction

Use geometry for short recipes and worlds for the complete renderer schema. Each result is editable act data. The generator is shared by the browser and the offline renderer. No remote request, model file or extra rendering package is needed.

## Choose a shape

Call geometry with a short query in Italian or English, or a group and limit. Select one returned id to get its act and controls. Save the act in the video's acts array with write or patch. Change set values in the saved work. Keep seed values and the camera reference across linked shots.

| Group | Recipe ids | Useful controls |
|---|---|---|
| water | sea, arch, rain, reverse, river | swell has run, clock, amplitude, length, chop, curl, foam and glint. falls has rise, threads, neck, twist, spray and flow. |
| land | dunes, summit, basalt, valley | summit fixes a ridge by seed, base, peak, width, crag, snow and strata. dunes freezes wave time. |
| growth | tree, coral, roots, flower | arbor has up to ten generations. Change fork, ratio, reach, grow, leaves and wind. |
| growth | rainforest, palm, orchard, woodland | grove controls seed, trees, grow, wind, spread, heightTree, fronds, leaves, scaleLeaf, bloom, lightLeaf, drift and floorY. |
| solid | rocket, tower, vessel, disc | lathe turns eight radii around an axis. Use facets, bands and spin. boosters adds two smaller parallel copies and jet enables propulsion. |
| space | orbit, spiral, debris | planet, galaxy and shards use the existing particle renderer. |

Examples for the geometry tool

```json
{"query":"montagna"}
{"id":"rocket"}
{"group":"water","limit":5}
```

The archive is a set of procedural starting points. Dunes and waves share a parameterization. The mountain generates a plausible surface without measuring the hidden side of a real photograph. Keep landmark and movement data for people separate. Run shot_check before planning orbits or character animation. Never infer a full performance or the reverse of a head from a silhouette.

## Convert a rigid silhouette

For a single upright, almost axisymmetric object pass one exterior ring to geometry as image coordinates, y increasing down. Use 4–4096 finite pairs. An optional height sets the rendered size in scene units. The last edge closes automatically. The shape can be a manually measured outline, a traced SVG sampled into points, or one outer ring from a d3-contour MultiPolygon in image coordinates. Do not send geographical longitude and latitude. Keep disconnected components separate.

```json
{"height":700,"outline":[[20,0],[32,36],[34,75],[38,100],[2,100],[6,75],[8,36],[20,0]]}
```

The tool measures 113 horizontal slices. It returns a lathe act and the largest sampled edge deviation as a percentage of the maximum radius across those slices. It compares evenly spaced radii with a minimax fit of eight samples. The adaptive profile uses u1 through u6 for increasing interior heights between 0 and 1. For an ellipse with below 1 percent sampled error that improves the fit, ovalRadius selects an analytic surface. Set ovalRadius to 0 to edit the eight radii instead. uniformError reports the baseline. This estimates the side profile only, before projection, lighting, axial faceting and sampling. Inspect an alert above 8 percent. Narrow details between slices can disappear. Discarding holes, separating appendages and checking symmetry remain the caller's responsibility. The result is a cloud of luminous points. For a printable closed surface use a verified solid workflow.

## Schedule one visual cue per act

```json
{
 "size":[576,720],"fps":24,"duration":12,
 "music":{"timing":{"hits":{"kick":[[7.5,0.93]]}}},
 "acts":[{"world":"summit","cue":{"at":0.65,"window":1.2,"prefer":"auto"},
          "set":{"seed":7,"dawn":"smooth(.48,.65,p)"},
          "camera":{"y":"80+840*p","tilt":"8-12*p"}}]
}
```

Here progress p reaches 0.65 at the selected kick. at is a fraction strictly inside the act, window is a search radius of 0–30 seconds. The safety bound further limits the radius near either end. Default settings use 0.72, one second and auto. Auto checks kick first, then local rise maxima. Explicit choices include kick, snare, rise, impact, energy and voice. Search uses the strongest positive event inside the window and resolves ties by proximity. Empty hit lists stay empty. Without a usable event the act keeps linear progress. The offline cue does not apply to a live stream.

Set `cue.easing` to `"c2"` for a quintic adjustment with continuous velocity and acceleration at the selected accent and the act boundaries. This eases the change in progress. Camera or object curves still need their own smooth joins. Omit the option or use `"smooth"` for the original cubic adjustment.

Only p in act formulas and the shader act progress follow the adjustment. Global variables, absolute time T, local clock t, audio, travel windows and boundaries keep their timing. Use p in the property you intend to synchronize. Integrated speed curves follow real elapsed time with the speed sampled at the current progress. Offline cue_sheet accepts project and name, reports one record per act and uses zero-based frame numbers. It shows when progress reaches the target. Visibility, contact and musical phrasing still require frame review.

Check sheet and check before render. Verify motion with and without a signal and compare the cover at both ends. See also direction, parts, drawing and worlds.

## Compile a reusable geometry asset

Search references first with kind geometry. Use one of the following tools in an existing project. Each writes assets/name.geo.json and returns the picture definition, one suggested act, byte count and measurements. Add the returned pictures to the work and append the act with the desired from and travel. Reopening an identical asset is safe. Use a fresh name to change the construction. Keep project names and picture ids separate. Picture ids start with a letter, allow letters, digits and underscore, and use at most 31 characters. Reserved formula names are excluded.

| Tool | Example arguments |
|---|---|
| trace_outline | `{"project":"demo","name":"ridge","file":"assets/mountain.png","channel":"dark","threshold":140,"blur":8,"tolerance":1.5}` |
| terrain_mesh | `{"project":"demo","name":"land","grid":129,"error":0.005,"seed":42}` |
| branch_growth | `{"project":"demo","name":"oak","rounds":5,"seed":70,"ruleX":"F[+X][-X]F[++X][--X]"}` |
| solve_chain | `{"project":"demo","name":"arm","root":[0,0],"lengths":[120,96],"limits":[[0,155]],"targets":[[0,150,30],[1,172,-53],[2,104,-113]]}` |

Each file stores format vision-geometry-1, kind, input, stats and data. A local render reads the compiled arrays without invoking any solver. Move the file with asset into another project's assets folder and retain the .geo.json suffix. The original source PNG is only needed to retrace. Use an explicit geometry key in pictures because bare JSON paths select scene. Example work after creating land and oak

```json
{"size":[640,800],"duration":8,"fps":24,
 "pictures":{"land":{"geometry":"assets/land.geo.json","yaw":25,"speed":15},
             "oak":{"geometry":"assets/oak.geo.json","start":4,"wind":0.1,"grow":3}},
 "acts":[{"picture":"land","set":{"wave":0,"relief":0}},
         {"from":4,"picture":"oak","travel":{"seconds":0.4}}]}
```

Geometry moves in absolute seconds, offset by start. The picture source is transparent and can be an act, a background or an overlay. Use zoom, color and accent with six-digit hex colours. For browser embedding, engine/core/geometry-player.js exports geometryPlayer(document, controls, canvas). Call the returned function at a time in seconds to obtain RGBA bytes. Offline worlds can turn the result into points or letters. The browser function handles the four raw assets. The ink attachment below uses the offline renderer.

### Contour and height

Use local PNG files up to 20 megapixels and 32 MB. Optional crop is [x,y,width,height] in source pixels. The sampled contour grid has a longest side of at most 1536. Choose light, dark or alpha, a box blur radius and a threshold. Only the largest exterior component is selected. Holes below minHole in sampled square pixels are discarded. Review the selected area and topology before using a measurement. The error reported by trace_outline compares the retained ring samples with the simplified path at 1080 wide. It does not evaluate semantic segmentation, crop borders or discarded components. Stored ring coordinates use the sampled width as unit for both axes. Set fill for solid silhouettes and width for stroke weight. For clean upright rigid solids only, turnHeight also returns the existing lathe act in stats.turned.

For terrain_mesh choose a procedural seed or a PNG height map. Input brightness encodes elevation. A normal photograph needs a separate elevation study. The grid is square. The height scale and error tolerance are fractions of tile width. The compiler tests every sampled height against the triangulation, refining if necessary. Check stats.full and stats.triangles before accepting the asset. A rough surface at a tight tolerance may cost as much as the dense grid. Playback uses orthographic projection and a depth buffer. The mesh remains fixed as the camera moves. yaw is the starting angle and speed is in degrees per second.

### Growth and joints

branch_growth supports string rules for F (forward), X (rewrite), + and - (turn), [ and ] (branch and return). Limits are nine iterations, 24,000 expanded symbols and 6,000 segments. grow sets the growth duration in seconds, zero shows all segments. wind sets angular movement. A segment begins at its parent's current end.

solve_chain uses image coordinates with y pointing down. Each joint accepts two nonnegative angle magnitudes [negative,positive] in degrees relative to the preceding segment. Use [0,155] or [155,0] to choose one bend direction. Targets interpolate in seconds. Up to 8,192 samples and 12 rigid segments. Inspect unreachable, missesOverOne, maxTipError and maxStepDegrees. The reach test checks length only. Limits and convergence can also prevent contact. Playback interpolates relative angles then reconstructs the chain so intermediate lengths stay fixed. For organic subjects run shot_check and compare to real contact poses before use.

To attach an illustration, give an ink picture the chain path and use a zero-based bone on each moving layer. Draw the layer with the origin at the joint and local positive x along the segment. Unbound layers stay in drawing space. A bound layer omits pose and pivot. Example picture after solve_chain above

```json
{"chain":"assets/arm.geo.json","ink":{"format":"vision-ink-1",
 "camera":[[0,80,-30,340,0,0]],
 "layers":[{"bone":0,"paths":[{"d":"M0 0 L120 0","stroke":"#cadbec","width":14}]},
           {"bone":1,"paths":[{"d":"M0 0 L96 0","stroke":"#56dacf","width":9}]}]}}
```

Run `node tests/core/test-geometry-kit.js` for MCP, archive, CPU and GPU checks. Set VISION_KIT_CPU_ONLY=1 for the CPU and MCP subset.

## Living vegetation

Call `geometry({"query":"natura"})` then `geometry({"id":"rainforest"})`. Use the returned act and save the seed. Pick a fixed tree count from 1 to 200. One central tree sits at the origin with neighbours planted on both sides. Hold seed and tree count across camera changes. Set grow from 0 to 1 to unfold branches and leaves. Set wind from 0 to 2 for sway and faster blade motion. Animate drift from 0 to 1 to release the crown. Tie lightLeaf to a measured audio signal. Keep fronds at 1 for palms or 0 for broadleaf. Choose a new seed between shots when no leaves are visible.

The GPU evaluates branch addresses and their attached leaf blades from absolute time. This is stylized geometry designed for points. Tree habits and dimensions are visual controls. The partial implementations described in [plant modelling research](https://algorithmicbotany.org/papers/enviro.sig96.html) and [GPU Gems](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-16-vegetation-procedural-animation-and-shading-crysis) informed the design. Compare [EZ-Tree](https://github.com/dgreenheck/ez-tree) for a Three.js mesh workflow. This implementation uses the existing renderer and adds no dependency.

Explicit `cue.prefer` can also select Music events `scoreHit`, `riseEnd`, `hat`, `bassNote`, `vox`, `perc` and the continuous score or mix controls listed in [Particle states](particle-states.md). To align a peak with its actual rendered frame, list `attackFlux` under `music.framePeaks` and select that signal. A bin belongs to the frame containing its left timestamp. Existing event accents still snap to the nearest frame.
