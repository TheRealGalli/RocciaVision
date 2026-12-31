# Lettering for a videoclip

Use the `lettering` tool for an editable title or a short graphic. Choose the frame size of the video. The tool draws on a transparent canvas inside an existing project. It needs no image generator or network access.

## Local type

Use two layers to put a shadow behind a title. The last layer is on top.

```json
{
  "project":"my-film",
  "name":"opening",
  "size":[1080,1350],
  "separate":true,
  "layers":[
    {"text":"ORBITA","font":"anton","px":248,"tracking":6,"x":0.508,"y":0.51,"color":"#243245","opacity":0.85},
    {"text":"ORBITA","font":"anton","px":248,"tracking":6,"x":0.5,"y":0.5,"color":"#F9EFDA"},
    {"text":"ATTO I","font":"manrope","px":42,"tracking":12,"y":0.65,"color":"#A8C4CD"}
  ]
}
```

- Pick a new name. The tool saves `assets/opening.lettering.png` and an editable `assets/opening.lettering.json` recipe. To revise it, send the recipe's size, layers and optional atlas again under another name. Existing assets stay intact.
- Use 1 to 12 layers. The size defaults to 1080 × 1350, up to 8,388,608 pixels. Each layer accepts 512 characters and up to 12 lines separated by `\n`.
- `x` and `y` run from 0 to 1 from the top left. The default anchor is the centre of the frame. `align` can be `left`, `center` or `right`. The vertical anchor is the middle of the block. `angle` turns clockwise in degrees.
- `px` is the nominal type or cell height in pixels. `tracking` adds space in pixels between letters. A block shrinks proportionally to fit `width` (default 0.9 of the image) and the frame height before rotation. Check the edges after translating or turning a block. The reply includes the fitted size.
- `color` takes #RRGGBB. `opacity` runs from just above 0 to 1. Fonts include `anton`, `manrope`, `mono` and installed system families. Prefer the bundled fonts for identical results on another machine.

## Reusable glyph sheet

A person or an authorised external generator can make the sheet. Use an existing local sheet when one is available. If no generator is available, use local type directly. Request generation only when the person wants it.

For a new sheet draw one character per equal cell in a rectangular grid. Keep the baseline consistent, leave an empty margin around each character and omit grid lines, labels and decorations between cells. Check every glyph visually, especially accented characters. Import the PNG, JPEG or WebP with `asset`.

```json
{
  "project":"my-film",
  "name":"wave",
  "atlas":{"file":"assets/wave-grid.png","glyphs":"ONDA","columns":2,"rows":2,"mode":"alpha"},
  "layers":[
    {"text":"ONDA","font":"atlas","fallback":"manrope","px":210,"color":"#FFE0A6"},
    {"text":"02","font":"mono","px":48,"y":0.67}
  ]
}
```

This example expects O and N in the first row, D and A in the second. List unique Unicode code points in row order, up to 1024. Use precomposed accented letters. Spaces advance one cell. Rows may be omitted when there are no extra blank rows. Grid dimensions must divide the image exactly.

| Mode | Sheet | Result |
| --- | --- | --- |
| `alpha` | Transparent background | Colours the alpha mask with the layer ink |
| `light` | White shapes on black | Uses brightness for opacity |
| `dark` | Black shapes on white | Uses inverse brightness for opacity |
| `color` | Finished coloured artwork | Keeps the original pixels, including any background |

If a grid is supplied, layers use it unless a local font is named. Reuse it with `"atlas":{"from":"assets/wave.lettering.json"}` in the same project. Keep the original sheet in place. Missing and blank cells use the fallback font, by default Anton. A layer requesting `"font":"atlas"` without a grid also uses that fallback. Check `warnings` in the reply. A missing file, malformed grid or incompatible background requires correction.

## Place it in the video

Merge the returned `use.pictures` and `use.over` with the video. Set the exact interval on the same timeline as the acts.

```json
{
  "pictures":{"lettering":{"image":"assets/opening.lettering.png"}},
  "over":[{"picture":"lettering","from":2,"to":4.5}]
}
```

With `separate:true`, the reply also lists one full-frame PNG per layer in `files`, numbered from 1. To stagger the entrance of the shadow, title and subtitle, use these files instead of the combined PNG and assign each a distinct picture name and interval. The engine allows up to four simultaneous overlays and twelve pictures. Check the timing with `sheet` and inspect the final spelling with `look`.
