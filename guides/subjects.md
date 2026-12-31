# Recipes, and honest limits

**Bottle, vase, glass, lamp, chess piece**: `lathe`. Draw half the outline, bottom to top, 8 to 14 points. Liquid: a second lathe slightly smaller, inside.
**Ring, crown, clock, wheel**: `torus` + `ring` {count,radius} for repeated parts; `gem` for stones.
**Logo, sign, medal, key**: `extrude` with an SVG path, `bevel` 0.01 to 0.03; two copies at different depth make a relief.
**Letters in 3D**: `text`, or `carve` text into another object.
**Cable, handle, branch, strings, smoke trail**: `tube`; radius per point to make it thinner.
**Turntable, amplifier, guitar body**: boxes with `round`, `extrude` with a smooth polygon, cylinders for knobs in a `repeat`.
**Moon**: sphere; colour `stops` by `fbm(x*1.6,y*1.6,z*1.6,6)`; craters `displace` by `-0.05*smooth(0.42,0.18,dots(x*1.7,y*1.7,z*1.7))+0.02*fbm(x*6,y*6,z*6,4)`, max 0.06; one hard sun from the side.
**Mountains**: `terrain`, height `1.6*ridge(x*0.3+3,z*0.3,0,7)`; snow with a colour that depends on `ny` and `y`; fog for distance.
**Desert**: height `0.3*tri(x*0.4+0.3*noise(x*0.3,z*0.3,0))^2` plus tiny ripples in `bump`.
**Water**: plane or wide box, material water or a dark mirror (`rough` 0.05), `bump` with two `fbm` that move with t in different directions.
**Clouds, sky**: `sky` with `fbm(x*3/(y+0.3),z*3/(y+0.3),t*0.05,6)`.
**Rose**: 24 petals in one `op union`, petal i turned by `i*137.508` degrees around y. Each petal is a `formula`: a curved sheet `abs(length(x,z)-R)-0.011` cut by an oval in (angle, height): `max(sheet*0.62, (length(atan2(x,z)*r/w,(y-yc)/h)-1)*0.1)`, with `R = r*(0.3+0.7*smooth(yc-h,yc,y)) + curl*smooth(yc+h*0.35,yc+h,y)^2 + 0.07*atan2(x,z)`. The last term tucks one edge under the next petal: that is what makes it a rose. Inner petals: small r, no curl; outer: large r, curl 0.3. See `examples/rosa.json`. Other flowers: fewer petals, flatter R.
**Mask, statue, face**: `mirror:"x"`, half a face made of `union` with `smooth` 0.2: hollow ellipsoid cut in front, tubes for nose, brows and lips, ellipsoids for cheeks and chin, eyes subtracted. Metal or marble, never skin. See `examples/maschera.json`.
**Tree**: `tube` branches with `op union smooth`, leaves as many small ellipsoids in rings; better as a silhouette against light.
**Cloth, curtain**: `formula` or `terrain` turned vertical, folds `0.15*sin(x*6+noise(x,y,0)*2)`; velvet and side light.
**Fire, smoke**: suggest it: soft emitters, displaced ellipsoids with fbm, light on what is around.
**Figures**: `op union` with `smooth` 0.15 of ellipsoids and capsules: masks, statues, robots, hooded shapes, hands in simple poses, animals in profile.

**What maths alone does badly**: realistic faces, detailed hands, fur, crowds, photographs of real people or places. Choose a mask, a statue, a silhouette, a shadow, a detail. Say so to the person instead of delivering a bad face.

**Which test proves progress**: a bottle and a gold ring; mountain, moon, fog and lake; a rose opening on velvet; a guitar or a turntable close up; a hand holding a mask in smoke.
