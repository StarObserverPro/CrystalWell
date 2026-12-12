# 水晶之井 · Crystal Well

An eight-layer 3D brick breaker for desktop and landscape touch screens. Guide a circular shield over the well, strike crystals, collect rising spells and free the dragon. The left view is for aiming. The right view shows how far the ball has to travel before it reaches you.

![The dragon waking at the mouth of the well](docs/prism/waking.webp)

## Play

First you see the dragon. The camera pulls back as the crystal layers close over it. Click, tap or press Space, Enter or Esc to skip the opening. A separate input launches the first ball. Restart goes straight to the well.

Move over the well with the mouse, or use the arrow keys / WASD. Click or press **Space** to release the ball. **Esc** or **P** pauses, **R** restarts and **F** toggles the frame meter. On a phone, turn sideways and drag on the lower-right disc. Its center and rim map to the center and travel limit of the shield. Lift to launch a ball that was already held when the drag started.

You have three lives. A cyan pearl signals a new serve. A purple pearl means a bind pickup caught the ball. Both wait for your input. Ordinary shield hits rebound immediately. The ball looks warmer and larger as it approaches the opening.

## Build and run

Use Node.js 22 or 24 with npm. The release is static and needs a WebGL2 browser.

```bash
npm ci
npm run build
python3 -m http.server 8000 -d dist
```

Open [localhost:8000](http://localhost:8000). Deploy the complete `dist` directory together. The entry page, fingerprinted game bundle including Three.js and baked dragon have no external runtime dependencies. Keep `.openai/hosting.json` in the Site source.

Run `npm run offline` to create `artifacts/CrystalWell.html`. This is a separate, self-contained edition you can open directly from disk. For development, serving the repository root also works. The unbundled entry loads Three.js 0.187.0 from jsDelivr.

## v0.7.4 · Catching spells in the main view

A hollow ring marks where a rising pickup will reach the shield. Watch the gap shrink as it rises. The two arcs fill during the last three seconds. When gold brackets appear, hold the shield there until the token reaches it. Losing a life leaves an empty heart socket in the top-left display.

The title jewel flies to the dragon’s brow. A wave travels to the rim, then the crystals close around the eyes. The game prepares the two cameras and first-serve effects during this shot. You can skip it at any point.

[Projection, opening, warm-up and measurements (中文)](docs/CATCH-LIGHT.md)

![The first green token approaching the shield in a single rally](docs/prism/guides.webp)

## v0.7.3 · Light across the crystal field

The two cameras now draw a smooth glass ball with a bright lower crescent. The shield ripples from the point of contact. A band of cool light travels across the well, while a warmer wave spreads through the crystals still connected to each break.

Catch the green arrows to widen the shield or the blue hourglass to slow the ball. Their rings show time remaining. The purple lock has three separate charge marks. A gold gem scores 500 points immediately.

[Before and after, measurements and implementation notes (中文)](docs/TIDAL-LIGHT.md)

![Four pickup types, shield, active effects and controls in a staged gameplay frame](docs/prism/tide.webp)

## v0.7.2 · When the ball reaches the dragon

The dragon opens its eyes as light travels down its forehead. The muzzle tapers more than the brow. A direct hit dips the head, a sideways hit adds a turn, and the eyes briefly narrow. The apparent depth of each crystal changes with the viewing angle. [Profile, impact timing, crystal cuts and verification](docs/DRAGON-RESPONSE.md).

## v0.7.1 · Seeing the dragon and tracking the ball

The gold edge of the shield occludes the ball, while the blue lens lets it show through. Four short arcs mark the hidden contour. A separate hollow landing cue fades as you line up the shield. [Opening, depth checks and controls (中文)](docs/AWAKENING.md) covers the design and verification.

## v0.7 · A seal of cut crystal

Light reaches the dragon as you clear columns of crystal. At the end, the main camera pulls back to follow the body while the second camera stays with the face. This version separates the original contact samples from the display mesh, filters exposed crystals for each camera and shades the cut facets in a single pass.

Read the [illustrated implementation notes and measurements (中文)](docs/PRISM.md) and the [gameplay contract](docs/DESIGN.md). Older revision notes describe their respective releases.

- `src/physics.js` and `src/gameplay.js` handle collisions, score, pickups and serves.
- `src/world.js` composes the field, well, sea, shield and dragon. `src/hud-3d.js` draws the model HUD in the same WebGL context.
- `scripts/bake-dragon.mjs` rebuilds the lightweight display asset with `npm run bake:dragon`. Normal builds use the checked-in result.
- Run `npm run check` and `npm test` for structure and gameplay. See the [browser checks](docs/PRISM.md#复测) for touch controls, screenshots and the offline release. Software rendering cannot predict phone frame rates.

## Assets

The original [Grab3D Chinese Dragon](https://grab3d.com/models/creatures/chinese-dragon/) is licensed CC0-1.0. The [provenance record](assets/dragon/provenance.json) retains the publisher's AI-assisted origin. The repository includes the source GLB, [license](assets/dragon/LICENSE.txt), import procedure and derived `serpent.glb`. A model load failure blocks launch with an error. The title embeds a renamed four-character subset of Noto Serif CJK SC Bold 2.003 ([SIL OFL 1.1](assets/type/OFL.txt)). Other models, symbols and textures are generated in this project. Three.js is MIT-licensed. Both forms of the release include the notices.
