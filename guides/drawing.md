# Drawing a shot in 2D

For freehand work start with [Pennino](pennino.md). When the user wants an unaided drawing, skip reference lookup and generation. Draw the construction, check the moving line pass and then add light.

For videoclips use [direction](direction.md) first. Connect music to the geometry of the current image. Check camera feasibility with `shot_check`. For layered type and custom glyphs use [lettering](lettering.md). Treat synthetic organic 3D and unobserved rotations as experimental. Use drawn angles or an exact recording.

Use this route first for people, animals and invented creatures. A realistic illustration may use imaginary measurements. Label what comes from the source, what was traced, what was designed and what remains unseen. If recognition from a hidden side matters, ask for that view. Preserve approved frames and source files.

1. Make a cut list in integer frames. Give each shot a subject, opening and closing pose, lens direction, focus, light, duration and a transition cue. Identify a common line, motion or colour at each cut. Keep the song clock for expressions and shot time for camera motion.
2. Use references for each pose and material separately. Reuse local assets. When authorized, inspect open references at the relevant angle, record credit, page, licence, modifications and intended use. Keep private recordings local. Trace useful landmarks in drawing units. Separate silhouette, overlap, fold, reflection and shadow. Avoid baking a whole source photograph into a new angle. External generators require an explicit request.
3. Draw every frame as an editable line pass. Each moving layer has key drawings, pivots, intermediate poses and occlusion. Use a fresh view for foreshortening. Draw perspective by changing spacing, sizes and overlaps. Hold skin still under moving hair. Use performance for a personal vocal take. Treat anatomy paths as guides. Verify silhouette, joints, proportions and contact at speed, both sides of each cut and the closest frame. Check for sudden scale changes, exposed edges and texture slipping.
4. Save the line cut. Light the same shapes using gradients, reflected light, small surface variation and selective focus. Reduce visible outlines. Give the scene its own palette, density and stroke. Review at target size and at playback speed. Keep each drawing, reference note and shot as its own asset in the local archive using guide references.
5. For rigid objects such as chairs and chess pieces use the simplest suitable geometry. For explicit 3D character work, explain the limits of inferred anatomy, offer a supplied or artist-refined model and check its appearance across angles. An external modeller and Blender are optional. A turn in a video alone does not request geometry.

## Moving ink in a videoclip

Use write with inline data, then sheet, look, check and render. This complete small example moves a drawn arc. A single frame from look also serves as a still study.

```json
{
 "size":[320,400],"fps":30,"duration":2,
 "pictures":{"arc":{"ink":{
   "format":"vision-ink-1",
   "camera":[[0,160,200,320,0,0],[2,155,182,221,6,0]],
   "layers":[{"name":"crest","pivot":[160,210],
     "pose":[[0,0,0,0,0],[2,4,0,3,1]],
     "paths":[{"d":"M18 224 Q155 55 295 214","to":"M18 224 Q208 32 295 214","stroke":"#abcfff","width":3}]
   }]
 }}},
 "acts":[{"picture":"arc"}]
}
```

For reuse, a picture can also refer to {"ink":"assets/arc.ink.json"} containing the inner object. A local file may contain up to 4 MB, 128 layers and 8000 paths. No embedded scripts. Camera rows are [song seconds, centre x, centre y, frame width, roll degrees, cut into this key]. Pose rows are [song seconds, dx, dy, degrees, drawing mix]. Times strictly increase. Coordinates increase right and down. Poses ease between matching SVG path strings d and to. Match commands and spacing. Use absolute M, L, Q, C, Z for interpolated paths. Keep unrelated shapes on independent layers. clip and clipTo use the same rules. A layer can use fade [x0,y0,x1,y1] for a transparent to opaque ramp and opacity rows [seconds,factor] to scale stroke and fill alpha per path. Paint with hex colours or {"at":[0,0,0,70],"stops":[[0,"#102035"],[1,"#daeaff"]]}. Six gradient coordinates define two circles.

For shot libraries in code, engine/shot-list.js exports assembleDrawings(library,sequence,fps). Supply a dictionary of reusable acts and a list of {shot,frames,label,settings}. It returns acts and duration. Use p(P).y for shot progress in a custom world (guide worlds). Recalculate absolute ink keys from each returned start time after reordering. Keep the same motion functions for outline and finished versions. Offline ink uses the canvas backend. Test web or live delivery separately.

## From sketch to an articulated study

The host handles generation. Vision supplies a brief, traces the chosen study locally and animates the result. For a complex sequence, use the saved line pass as a shot list. Build the sketchbook one subject and one camera angle at a time. Reuse an approved study when scale or light changes. Request a new angle for hidden surfaces. Keep identity footage private. Preserve the subject, direction of light, pose, crop and negative space across studies.

- After sketching, call `study` with `{"subject":"dorsal hand, cuff above, thumb on image right, fingertips down, short nails","style":"high resolution photographic macro, midnight blue rim","generator":"available"}`. Choose the look requested, including illustration or anime. The response is a brief for an authorised host tool. Pass generator unavailable if missing. State the limitation and use a local reference, an authorised open catalogue, a connected MCP or a capable host. Do not claim a prompt is a generated image.
- Inspect digit count, silhouette, nails, joints and shadow direction before importing the chosen image with asset. Keep the study separate from the final drawing. Use anatomy when possible and visually verify anchors. Trace a tightly framed subject against black or transparency. Keep the aspect ratio within 6 to 1. Simple tonal backgrounds work best.
- Call `study` again, for example `{"project":"demo","file":"assets/hand.png","name":"hand-v1","levels":32,"palette":"warm","origin":"host study","anchors":{"index":[654,668]}}`. Pick actual source pixel coordinates. The command creates a new ink file. It traces connected luminance bands at up to 640 samples on the long side. Silver and warm are tonal palettes. Color accents and material details belong in the lighting pass. The result is a drawing approximation. Review dark edges, fine lines, overlap and major pose changes. Version filenames when retracing.
- In the picture spec, override camera or bind one or more joints. The animated contours use the ink file alone. Example for the study above:

```json
{"ink":"assets/hand-v1.ink.json","camera":[[0,540,705,1150,-6,0],[2,548,741,895,3,0]],"joints":[{"at":"index","tip":[721,1263],"radius":94,"keys":[[0,0],[1,-4],[2,0]]}]}
```

Joint keys use song seconds and degrees. They bend points from an anchor toward a tip, fading at the sides of the indicated radius. They apply only to traced M/L/Z contours. Test at fixed camera with all other angles zero. Check unaffected neighbours and contact. Multiple influences add in the rest pose. Large turns, self-occlusion, impacts and changing anatomy require new drawings or additional effects.
