# Light, materials, colour

**Polished metal shows what it reflects**: silver, steel and chrome in front of nothing are black. Give them a big bright surface in front and to the side (`"lights":[{"at":[0,2,6],"size":[5,5],"power":5}]`), or use `soft`.

**Light presets**: `studio` (big warm lamp left, cool strip right, rim behind), `dramatic` (dark, two strips), `soft`, `day`, `sunset`, `night`, `dark` (nothing: add your own).

Own light: `{"preset":"dramatic","ambient":{"top":"#222","side":"#111","bottom":"#000"},"ambientPower":1,"lights":[{"at":[-4,5,4],"to":[0,0,0],"size":[3,3],"color":"#fff1de","power":9}],"sun":{"dir":[-0.5,0.7,0.4],"color":"#fff","power":3,"size":1.2}}`. `size` of a lamp is what you see reflected in metal, glass and varnish: big soft panels make things look expensive. `fade` (0 to 1) makes the panel weaker towards its edges: with 0.7 a highlight on metal is a gradient instead of a flat patch. A narrow tall strip draws a clean line along bottles and instruments.

What makes a picture look like a photograph, best effect first:
1. something to reflect (large lamps, not points);
2. soft shadows that touch the object;
3. roughness that is not perfect: `"rough":"0.2+0.1*fbm(x*8,y*8,z*8,3)"`;
4. right exposure: `"exposure":1.2`; nothing burnt except tiny highlights;
5. a rim light from behind to detach the subject;
6. depth of field: `"camera":{...,"aperture":0.06,"focus":6}` (stills only, it is slower);
7. a little `"glow":{"amount":0.25,"from":0.8}`.

**Material presets**: gold, old gold, silver, steel, copper, bronze, iron, chrome, plastic, rubber, vinyl, lacquer, ceramic, marble, wood, leather, velvet, fabric, skin, stone, snow, wax, glass, water, diamond, ruby, emerald, sapphire, neon, clay. Change one: `{"preset":"gold","rough":0.3}`.
Own material: color, rough 0..1, metal 0..1, coat 0..1 (clear varnish), sheen (velvet), soft (light entering the skin), glass true + ior + density, emit, bump (formula, about 0.002 to 0.03).

Metal needs dark surroundings with bright panels; glass needs an edge that is darker or brighter than what is behind; velvet and vinyl need light from the side.

**Colour**: a palette of two neutrals and one accent. Warm light, cool shadow (or the reverse). On black, keep large surfaces under 60% light and leave white for highlights.

**Ground**: a plane alone ends in a hard line. Add `fog` with the colour of the background, or a `sky` (a colour spec where x,y,z is the direction you look at: `{"stops":[[0,"#20242e"],[0.6,"#050608"]],"by":"y"}`).
