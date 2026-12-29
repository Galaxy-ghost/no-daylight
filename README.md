<p align="center">
  <a href="https://galaxy-ghost.github.io/no-daylight/">
    <img src="docs/no-daylight.webp" alt="An embroidered moth looks solid on screen. On T-shirt cloth its parts pull away from each other and window light comes through 8 gaps. After mending, the gaps are closed." width="100%">
  </a>
</p>

<h1 align="center">See where your embroidery will gap, before you sew it</h1>

<p align="center">
  <a href="https://galaxy-ghost.github.io/no-daylight/"><b>Open No Daylight</b></a> · <a href="README.zh-CN.md">中文</a>
</p>

Embroidery stitches pull on the cloth. Two shapes that touch on your screen can end up apart on a T-shirt, and the shirt shows between them. You usually find out after the machine has sewn the whole design.

No Daylight opens the file you would send to your machine. It works out how the cloth will pull, and lights every place where bare cloth will show. One button moves the stitches that close those gaps. You save a new machine file and sew that one.

No Daylight is free. It runs in your browser, and your files stay on your computer.

## How to use it

1. Open a DST, PES, EXP or JEF file, or start with the moth on the page.
2. Choose your cloth. You can pick cotton twill, T-shirt jersey, sweatshirt fleece, or a stretchy knit on tear-away stabiliser.
3. Pull the thread at the bottom from "on screen" to "on cloth". Light comes through where the design will gap.
4. Press "Mend it", then "Save the file". Your original file does not change.

"Go down into it" puts you between the threads at a gap, so you can see its two edges and the light behind them.

## What it does to the moth

| Cloth | Gaps before | Gaps after | Stitches moved |
| --- | --- | --- | --- |
| Cotton twill | 0 | 0 | 0 |
| T-shirt jersey | 8 | 0 | 1,206 |
| Sweatshirt fleece | 8 | 0 | 1,514 |
| Stretchy knit, tear-away | 18 | 3 | 1,926 |

The moth has 9,484 stitches. No stitch moved more than 0.64 mm. A gap counts when it is at least 0.2 mm wide.

## What it does to other people's files

We drew the moth, so it is an easy test. We also tested 37 designs from public GitHub repositories. The engine was not tuned on them. They have 2,287 to 26,803 stitches.

| Cloth | Designs with gaps | Gaps before | Gaps after | Bare cloth closed |
| --- | --- | --- | --- | --- |
| T-shirt jersey | 30 | 218 | 97 | 64% |
| Sweatshirt fleece | 31 | 384 | 120 | 73% |

On T-shirt jersey, 8 designs ended with no gaps, and 5 did not change. No design got worse.

No Daylight makes rows run further under the border next to them, by 0.8 mm at most. It moves a border by 0.5 mm at most. If a design has no gaps, it leaves every stitch alone. When moving stitches cannot close a gap, it tells you how many are left and suggests a cut-away stabiliser.

## How far to trust it

The prediction is a calculation, and so are the numbers above. Nobody has checked them against sewn cloth yet. The four cloths use the [pull compensation ranges that Stitch Tuner publishes](https://stitchtuner.com/digitizing/pull-compensation). Your thread, tension, hoop and stabiliser will differ.

You can match it to your machine. Press "Match my machine", save the seven patches, and sew them on your cloth. Hold them up to a window and choose the first patch that lets no light through. No Daylight then uses your cloth's own pull.

Sew a test piece before you sew an order.

## What it does not do

- It does not turn a picture into stitches.
- It does not fix puckering, thread breaks, or designs with too many stitches.
- It finds gaps between two shapes. It ignores open spaces that the design already has on screen.
- It needs memory for large designs. A 300 x 200 mm design with 45,000 stitches takes about 800 MB and 15 seconds on a laptop. A phone may not manage it.
- It reads machine files. It does not read EMB, ART or other files that belong to one digitising program.

## Run it on your computer

You need Node.js 22.18 or later.

```sh
git clone https://github.com/Galaxy-ghost/no-daylight.git
cd no-daylight
npm install
npm run dev
```

| Folder | Content |
| --- | --- |
| `src/formats` | Reads and writes DST, PES, EXP and JEF |
| `src/cloth` | Works out the pull, finds the gaps, and moves the stitches |
| `src/stage` | Draws the cloth, the thread and the light in WebGL2 |
| `src/app` | The page |

## Contribute

A photo of real cloth helps most. If you sew a design and the gaps are not where No Daylight put them, [open an issue](https://github.com/Galaxy-ghost/no-daylight/issues/new) with the file, the cloth, the stabiliser and a photo against a window.

Before you send a pull request, run `npm run lint` and `npm run build`.

## Licence

The code is under the [MIT licence](LICENSE). The file formats follow [pyembroidery](https://github.com/EmbroidePy/pyembroidery) (MIT), which is also the source of the thread colour charts. The sewn letters trace [Jost](https://github.com/indestructible-type/Jost) and [Noto Sans CJK](https://github.com/notofonts/noto-cjk), both under the SIL Open Font License.
