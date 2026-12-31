# Anatomy and camera guide

For videoclips use [direction](direction.md) first. Connect music to the geometry of the current image. Check camera feasibility with `shot_check`. For layered type and custom glyphs use [lettering](lettering.md). Treat synthetic organic 3D and unobserved rotations as experimental. Use drawn angles or an exact recording.

For an imported PNG, JPEG, HEIC (converted to JPEG) or WebP use the anatomy summary returned by `asset`. For an existing file use `anatomy` with project and file. Reuse matching local measurements through `references` with kind `anatomy`. No remote lookup is needed. A new picture creates a new local measurement version. The report lists available detectors and gaps. If a method is unavailable the import still succeeds. Use the local face runtime described in the performance guide. Body, hands and supported animal poses currently use macOS Vision.

## Choosing the shot

- Locked front portrait — keep the entire raster aligned. Drive only measured areas on the character. Preserve the frame of the glasses, hair, background and clothes. Inspect the raw RGB difference.
- Small turns — redraw silhouette, light and occlusion through intermediate poses. Inspect the temple, ear and collar before extending the motion.
- Rear and profile — draw a sequence of views with matching landmarks and moving overlaps. Read drawing. Use the same time track across cuts. Record which surfaces are inferred. Obtain clean left and right profiles, back of head and a full standing view if identity at those angles matters.
- Historical preview only. Avoid the synthetic bust in new character films. Legacy files with `bust` need the calibrated 4:5 portrait layout. Version 1 accepts 478 positions in eye coordinates and ordered camera rows. Each row is [seconds, yaw degrees, target y, distance, focal length, pitch degrees, offset, hard cut]. The width of the reference is 1080 drawing units. Eyes are 231 apart on row 493. Use the same material IDs for hair 4, eyes 5 and glasses 9. The base act draws the flat, animated front at its original address. Geometry uses actgap, actcheek, actwind, actnod and actturn from music.timing when present. The offline pass builds a depth-tested figure, including inferred side hair, collar, coat, sleeves, hands and footwear. Body proportions and clothes are a preset. Recalibrate them for a different character.

## Surface controls

These paths are read by the archive. They approximate directions on the visible surface. They do not measure bone centres, muscle insertions or internal anatomy. Keep measured surface positions separate from control hypotheses. The last column gives the action to inspect. Sides follow the image. Pins refer to the MediaPipe topology. Each row holds a path, with comma-separated indices.

| Path | Group | Surface indices | Action |
| --- | --- | --- | --- |
| jaw | bone | 234,172,136,150,152,379,365,397,454 | Follow chin and lower arch, preserve upper teeth |
| maxilla | bone | 116,98,2,327,345 | Keep bridge and upper arch with skull |
| orbitL | bone | 33,246,159,133,145,33 | Keep orbital rim stable |
| orbitR | bone | 362,386,263,374,362 | Keep orbital rim stable |
| zygomaticL | muscle | 116,50,61 | Pull left mouth corner upward and outward |
| zygomaticR | muscle | 345,280,291 | Pull right mouth corner upward and outward |
| levatorL | muscle | 101,205,37 | Lift upper lip alongside nose |
| levatorR | muscle | 330,425,267 | Lift upper lip alongside nose |
| depressorL | muscle | 172,57,61 | Lower the left corner |
| depressorR | muscle | 397,287,291 | Lower the right corner |
| mentalis | muscle | 152,175,17 | Raise lower lip and wrinkle chin |
| frontalisL | muscle | 67,105,66 | Raise left brow |
| frontalisR | muscle | 297,334,296 | Raise right brow |
| corrugator | muscle | 107,9,336 | Draw medial brows inward |
| eyelidL | eye | 33,160,159,158,133,153,145,144,33 | Narrow opening independently |
| eyelidR | eye | 362,385,386,387,263,373,374,380,362 | Narrow opening independently |
| irisL | eye | 469,470,471,472,469 | Track gaze behind left lens |
| irisR | eye | 474,475,476,477,474 | Track gaze behind right lens |
| lipOuter | mouth | 61,40,37,0,267,270,291,321,314,17,84,91,61 | Round or press lips |
| lipInner | mouth | 78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95,78 | Seal, opening and occlusion |
| nose | bone | 168,6,197,4,1,2 | Depth reference for the bridge |

## Body, hand and other families

Use the following chains as fitting constraints. Keep detector confidence and missing joints. The animated figure is a stylized stand-in where no full-body take exists.

| Chain | Rotation and coupling | Screen test |
| --- | --- | --- |
| Pelvis → spine → chest → neck → skull | Distribute axial rotation, breathe through rib cage, allow small head counterturn | No slipping at collar |
| Clavicle → scapula → upper arm | Elevation and rotation precede overhead reach | Shoulder lifts with sleeve |
| Humerus → radius and ulna → wrist | Flex elbow, turn forearm before hand | Elbow anchors sleeve |
| Wrist → palm → fingers | Bend each knuckle and interphalangeal segment, separate thumb opposition | Contact and gaps between digits |
| Hip → knee → ankle → foot | Rotate hip, flex knee, pivot planted sole onto toes | No sliding, check ground shadow |
| Quadruped | Use returned joint names, then confirm species and shoulder, spine, paw contact and tail | Validate with species-specific side and front takes |
| Fantasy | Identify a source chain per limb, label inferred attachment and set its rest pose | Inspect limb intersections from opposite sides |
| Plant or flower | Anchor root and stem, assign secondary branches, petioles and petals | Check wind propagation from root to tip |
| Rocket and fire | Separate rigid hull, gimbal, hot core, expanding plume and debris | Check nozzle anchoring, brightness and delayed particles |

Plant, fantasy and plume rows are design templates. Only supported body observations can be measured by the detectors. Hands in close-up require photographed detail. Never infer vein patterns or exact hidden anatomy from a pose. These measurements do not support truthfulness judgments.

Body motion references follow [OpenStax](https://openstax.org/books/anatomy-and-physiology-2e/pages/9-5-types-of-body-movements). Face paths use [MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) and a [review of smile anatomy](https://pmc.ncbi.nlm.nih.gov/articles/PMC4439690/). See Apple Vision for [body](https://developer.apple.com/documentation/vision/body-landmarks), [hands](https://developer.apple.com/documentation/vision/vndetecthumanhandposerequest) and [animal observations](https://developer.apple.com/documentation/vision/vndetectanimalbodyposerequest).
