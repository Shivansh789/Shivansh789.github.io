# shivansh789.github.io

Personal site of Shivansh Shrish Tripathi, AI Engineer. The page is a neural network you scroll through and click.

- **3D network** (three.js): scrolling is a forward pass through a stack of transformer-style blocks. Neurons are hexagonal cells that light up near the cursor, connections are shimmering S-curves, each layer sits in a hexagonal frame, a "residual stream" spine runs through every block with packets flowing along it, and faint skip arcs jump over a layer like residual connections.
- **Explore the network**: what I do, what I build and what I use, as three layers of connected neurons. Click one and the signal travels along its connections, the neurons it reaches fire wave by wave, and the content it leads to opens below with links to hop onward.
- **Fire the network**: pick a question and watch specific neurons fire layer by layer, with the camera pulled back to show the whole network side-on. The first question plays once when the section comes into view. The signal ends at one output neuron: the project that answers the question.

Works with the keyboard, has a light and dark theme, respects `prefers-reduced-motion`, and loads nothing from third parties.

**Performance:** nodes are drawn as one shader-driven point cloud, and the page switches itself to a lite mode (lower resolution, no blur or glow, no anti-aliasing) on computers without a GPU or when the frame rate stays low. The ⚡ button in the top bar toggles it by hand, and `?quality=lite` or `?quality=full` forces a mode. The page itself costs about 0.1 ms of CPU per frame (add `?perf` to the address to log it), so the frame rate is set by the screen's refresh rate and the graphics hardware, not by the page. Rendering resolution is capped at 1.5x so high-density 120 Hz screens stay fast.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # static site in dist/
```

## Layout

| Path | What it holds |
|------|---------------|
| `src/content.js` | All text on the page: areas, projects, technologies, and the questions with their signal paths. Edit this to change what it says. |
| `src/ui/mapgraph.js` | The connection map as data, and how a signal spreads from a clicked neuron. No DOM, so it is unit-tested. |
| `src/ui/map.js` | The map: boxes, connecting lines, travelling signals, and the content panel. |
| `src/ui/lab.js` | The "Fire the network" panel. |
| `src/scene/graph.js` | The 3D network's wiring and signal-path tracing. No 3D library, so it is unit-tested. |
| `src/scene/network3d.js` | The three.js scene: camera travel, the side-on overview, firing, and the quality levels. |
| `tests/` | Signal paths (every lit neuron is connected from input to output) and map propagation (areas fire projects then technologies, technologies fire back the other way). |

## Deploy

Pushing to `main` builds the site and publishes it to GitHub Pages (see `.github/workflows/deploy.yml`).
In the repository settings, set Pages to use "GitHub Actions" as its source.
