# shivansh789.github.io

Personal site of Shivansh Shrish Tripathi, AI Engineer. The page is a neural network you scroll through.

- **3D network** (three.js): each section is a layer, scrolling is a forward pass, and nodes near the cursor light up.
- **Ask the network**: pick a question and watch specific neurons fire layer by layer, with the camera pulled back to show the whole network side-on. The signal ends at one output neuron: the project that answers the question. Clicking a card elsewhere fires a short cascade through the layers in view.
- **Project neurons**: click a project to open it.
- **Attention map**: hover a technology or a project to follow its connections.
- **Training playground**: a small neural network written from scratch (hand-coded backpropagation and Adam) that trains live in the browser. Pick a dataset, change the architecture, and click the plot to add points.

Works with the keyboard, has a light and dark theme, respects `prefers-reduced-motion`, and loads nothing from third parties.

**Performance:** nodes are drawn as one shader-driven point cloud, and the page switches itself to a lite mode (lower resolution, no blur or glow, no anti-aliasing) on computers without a GPU or when the frame rate stays low. The ⚡ button in the top bar toggles it by hand, and `?quality=lite` or `?quality=full` forces a mode.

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
| `src/content.js` | All text on the page, including the questions and their signal paths. Edit this to change what it says. |
| `src/neural/mlp.js` | The network: forward pass, backpropagation, Adam. No dependencies. |
| `src/neural/data.js` | 2-D datasets and input features. |
| `src/scene/graph.js` | The network's wiring and signal-path tracing. No 3D library, so it is unit-tested. |
| `src/scene/network3d.js` | The three.js scene: camera travel, the side-on overview, and firing. |
| `src/ui/` | Ask-the-network panel, playground, attention map, project cards. |
| `tests/` | Gradient checks against numerical derivatives, XOR, circle and spiral learning, determinism, and signal paths (every lit neuron is connected from input to output). |

## Deploy

Pushing to `main` builds the site and publishes it to GitHub Pages (see `.github/workflows/deploy.yml`).
In the repository settings, set Pages to use "GitHub Actions" as its source.
