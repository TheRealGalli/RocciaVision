# Matter · points, elasticity and volume

## One field for many points

Each RVP row stores one point of the rest shape. The field solves node displacements at 120 steps per second. The GPU interpolates the 3D lattice deformation onto the points and transforms the normals with the cofactor of the local gradient. Particles never swap identity. For interactions between segments use the [rig fibres](motion-rig.md).

Use `particle_catalog` with `kind:"effect"`. The `elastic` effect spreads the kick impulse outwards. With `vortex` the twist dominates. Values inside `set.elastic` customise the preset. For a controlled test name the effect and choose `direction:"manual"`.

```json
{
  "project":"studio",
  "recipe":{
    "direction":"manual",
    "video":{"size":[480,600],"duration":3,"fps":24,"hold":0,
      "music":{"timing":{"hits":{"kick":[[0.6,1],[1.45,0.8]]}}}},
    "shots":[{
      "source":"assets/corona.rvp","count":65536,
      "camera":"locked","motion":{"distance":1760,"turn":21,"tilt":13},
      "material":"silver","effect":"elastic",
      "set":{"elastic":{"clock":"film","twist":680,"pressure":1250,"push":[450,30,0]}}
    }]
  },
  "side":360,
  "times":[0.52,0.68,0.77,0.96,1.52,2.44]
}
```

This input for `vision_preview` assumes that the crown is in the project. The map with two hits is there to check the response in silence. For a real song use its versioned map and the mix. The [visual_score](visual-score.md) command can take a `shot` prepared this way.

| Field | Use |
|---|---|
| `grid`, `span`, `center` | Side from 4 to 15 nodes, extent from 100 to 3600 units and XYZ centre. Starting values 9, 1050 and [0,0,0]. A normalised model has a longest side of 900 units. |
| `origin`, `radius` | Point of impact and Gaussian radius. The default radius is 0.27 times the side. |
| `mass`, `speed`, `frequency`, `damping` | Relative mass per node, propagation in units per second, return to the pose in Hz and damping in inverse seconds. Starting values 1, up to 680, 1.4 and 3. |
| `pressure`, `twist`, `push` | Radial impulse, twist around Z and XYZ vector. Values from −4000 to 4000, divided by the mass. With unit mass they are velocity increments in units per second. |
| `gravity`, `pin` | XYZ acceleration and edge constraint, one of `none`, `rim`, `left`, `right`, `top`, `bottom`, `front`, `back`. |
| `volume` | From 0 to 1. Two passes on the velocity divergence constraints reduce local compression. The `vortex` effect uses 0.96. |
| `hit`, `impulses` | Event track, `kick` at first, plus up to 512 pairs [seconds, amplitude] with amplitude between −4 and 4. For manual impulses without the kick, name a track that does not exist. |
| `clock` | `shot` restarts the simulation at the beginning of the scene. `film` starts from the beginning of the video. With equal parameters the response continues across shots. The music tracks already account for `music.start`. |

The force between neighbours depends on the difference between their displacements and on the square of the ratio between speed and grid step. The integrator rejects unstable combinations. Lower `speed` or raise `span` if the lattice is too dense. The field extends past its edges by repeating the displacement of the outermost nodes. For exact contact limit the effects to the free parts with `set.firstPart` and `set.lastPart`. The deformation follows the pose of the joints and can move an anchor if you include the constrained part.

The model is linear elastic. Volume correction is approximate and does not simulate free-surface water, collisions between all the points or self-intersection. Use the offline timeline. A jump to a distant time may need to recompute the missing steps. The engine keeps at most 12 snapshots per field and 6 recent fields.

`fieldBytes` is the space reserved on the GPU for the displacements at the two ends of the shutter. A single 9³ layer in one shot uses 23,360 bytes. The `elastic` report shows the largest node displacement and, at the centre of each cell, the minimum and maximum local determinant and the mean absolute error against the rest volume. If `minJacobian` reaches zero or turns negative, reduce the impulse and check the silhouette. Even with positive values, look at the images between samples.

## When the voice holds a note

With `effect:"breath"` the vocal curve produces a continuous push. When the level drops the body carries on by inertia and returns to its rest shape. The preset needs the curve `music.timing.signals.voice` with `fps` and `values`. If the curve is missing, the director warns the model. An audio file alone does not provide this control.

To use a different curve or stack impulses, choose `effect:"elastic"` or `effect:"vortex"`. In this example the voice feeds the deformation, with a sharper twist on the snare hits.

```json
{
  "source":"assets/corona.rvp",
  "effect":"elastic",
  "set":{"elastic":{
    "drive":{"signal":"voice","gain":4},
    "hit":"snare","pressure":550,"twist":310,
    "damping":5,"clock":"film"
  }}
}
```

- `drive.signal` picks an existing curve, for example `voice`, `bass` or `energy`. The engine clamps levels to 0–1 and integrates the piecewise linear curve over each simulation step. After the last sample the push drops to zero.
- `drive.gain` goes from −20 to 20 and is 4 if omitted. It says how many unit impulses per second match the highest level. A negative value reverses the gesture.
- With `drive` the automatic kick is left out. Add `hit:"kick"` to bring it in explicitly. Without `drive` the earlier behaviour stays. Manual impulses still add up.
- Reading takes `music.start` into account. `clock:"shot"` restarts from the rest pose at the current time of the song. `clock:"film"` considers the history of the field from the beginning of the video.
- `timeline[].drives` gives the peak of the signal and the 5% thresholds around it, in seconds of the video. Without `times`, `vision_preview` also looks for the gesture after the peak and for the release. The moment of greatest deformation depends on mass and damping.

## Light storage

| `storage` | Contents | When to use it |
|---|---|---|
| `raw` | RVP1 with 48 bytes per point and a 48-byte header | Older readers |
| `exact` | RVP2, compressed without loss on float32 values | Masters, rigs, supports, paired poses |
| `compact` | RVP2 with 18 bytes per point before compression | Sets and large volumes, when rounding is acceptable |

In RVP2 each block holds up to 4096 points. Positions and normals of the compact version use a fixed grid and an octahedral projection. The largest position error is 0.024 units per point. Colours, light and metalness go to 8 bits. Part IDs stay 24-bit integers. Row order is stable. The integrity check covers the rest of the file too when you read a prefix. Compression reduces the bytes on disk. The GPU still uses 48 bytes per decoded point plus the scene data.

- Use `particle_pack` with `project` and `file` to compare the three sizes without writing. With `name` it creates a new copy in `assets`. The starting value is `exact`. Recompressing a rounded file keeps the values already rounded.
- For paired poses keep the same `count` in all of them. The prefix preserves the identity of the points and can leave out rare parts. On the standard server `vision_lod` can redistribute the samples and keep at least one point per part, but it changes the indices.
- You can also choose `storage` with `asset`, `particles`, `scene_set` and in the build recipes of `studio_take`. For `motion_rig` choose `exact` or `raw`. Always keep the original.
