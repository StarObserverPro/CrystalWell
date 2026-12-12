# Crystal Well gameplay contract (v0.7.4)

See the [pickup and warm-up notes](CATCH-LIGHT.md), [flight, shield and group lighting notes](TIDAL-LIGHT.md), [profile and impact notes](DRAGON-RESPONSE.md), [opening and occlusion notes](AWAKENING.md) and the [v0.7 rendering baseline](PRISM.md). The v0.6 face placement and 30° nose-down ear-axis rotation form the bind pose. The current profile adjustment applies once on load to both the drawing mesh and the source contact samples. Rendering uses a lighter, separately baked mesh. The ten-part crystal rim and broad ocean remain visual scenery. The collision disk still ends at the well wall.

## Player-facing experience

On first launch in landscape, a separate orthographic camera frames the existing dragon beside the title 水晶之井. The eyes open under a passing light and a cut jewel turns above the title. The dragon raises its head as the jewel lands on the moving brow. The light spreads to the rim and the layers close inwards, leaving the eyes visible until near the end. The simulation clock stays still. A press or tap skips the shot and leaves the ball held. Reduced motion uses a short, still view. A restart bypasses this sequence.

The renderer draws button faces, digits, life crystals, progress indicators, spell emblems and the portrait prompt. Solid inlays sit above shaded panels. Transparent DOM controls supply accessibility and input, with touch targets at least 44 CSS pixels across.

Desktop and phone landscape only. The primary orthographic camera is tilted 20° from vertical and rotates once in 240 seconds. The secondary perspective camera stays orthogonal and updates at 18 Hz desktop / 14 Hz touch. A translucent disc over the lower right maps touch positions to the shield plane using the primary camera’s screen axes. The secondary camera provides the depth view. Mouse input uses the main view directly.

## Space and collisions

The well radius is 9.72. A 20×20 grid clipped to radius 9.1 holds eight crystal layers with 1,892 occupied cells. The front (-Y) has a connected notch across several layers. The lowest layer has a recess over the moving dragon's brow.

The circular shield is at Z=10.55, 6.07 units above the highest crystal face. It has a base radius of 1.32 and moves in XY. Upward balls that contact it rebound downward. Missing the opening costs one of three lives. Well-wall and floor bounces are safe. The original 15.55-unit face width across the 19.44-unit opening remains a framing reference. The face tapers locally along the eye axis. A 30 Hz height field built from 3,359 tagged samples handles contact, with the same time-based rotation and weighted downward offset used by the visible brow.

The incoming normal velocity sets recoil strength. The head dips over 115 ms and counterturns slightly before returning to the idle motion within 880 ms. Impacts less than 90 ms apart share the existing flinch. A sea hit bypasses this response. A dragon hit keeps the ordinary reflection and speed rules. The changed contour and pose can affect subsequent trajectories.

Local fracture, periodic resonance and a small final collapse remove crystals. Victory requires zero crystals, followed by the full dragon's rise. The restart model waits until the reveal animation has been shown.

## Controls and state feedback

Pointer movement / touch drag moves the shield; click-release, touch-release or Space launches a held ball. Esc toggles pause without key-repeat toggles; P is compatible, R restarts, arrows/WASD move. Losing focus pauses.

Ordinary shield contact is an immediate rebound with shield compression, a wave from the contact point and downward particles. A miss destroys the ball and leaves the shield empty for about 0.85 seconds before a cyan pearl appears. Bind magic alone causes a catch, shown by a purple ball beacon above the shield, charge gems and a pulsing launch symbol. Cyan is a fresh serve; the physical ball is hidden while held so there is only one ball indicator. The raised beacon, cradle and other shield fittings respect solid occluders in both views. Both held states wait for explicit input; neither silently auto-launches.

In the main view, a shaded sphere shows the ball at its actual flight position through the crystal. It grows and shifts from blue-violet at the dragon through green at the top of the seal to orange-red at the opening. Size and color follow the height below the shield throughout the camera orbit. The shader computes coverage and front depth per pixel. The sphere uses the fixed gameplay collision radius with a separate visual scale. Particles fade where they cross the projected silhouette. Metal and the dragon can occlude the ball. Interrupted arcs indicate hidden contour pixels. Thin glass remains visible over the ball. The landing brackets disappear when the shield is aligned or a wall bounce intervenes.

## Score and pickups

Each actually removed crystal scores 10 points, with a hit-chain multiplier up to ×4. Automatic resonance and tail collapse score at base rate. Clear bonus: 1,000 plus 500 per remaining life, once only. Restart clears score/effects and restores exactly three lives.

Each of the three life slots keeps its position. A lost heart dims to an empty socket after a short fracture flash. Reduced motion removes the flash and decorative drift from the hearts, ball, shield and pickup guides.

The rising glass tokens have four different outlines and share their symbols and colours with the status display. Catch them with the shield at the opening. A missed token costs no life.

In the main camera the hollow target is at (pickup X, pickup Y, 10.55). A tether shows the projected vertical gap. Two arcs fill in the final three seconds of ascent at 1.65 units per second. A gold pair of brackets uses the same overlap rule as collection, XY distance ≤ current shield radius + 0.45 × token radius. It signals current alignment only. The token still needs to cross the plane while aligned. Slow affects the ball alone. Collected or passed tokens lose the target immediately.

| Token | Effect | Status display |
| --- | --- | --- |
| Green arrows | Shield radius ×1.5 for 18 seconds | Remaining time |
| Blue hourglass | Speed ×0.72 for 14 seconds | Remaining time |
| Violet lock | Two capture charges, capped at three | Three separate segments |
| Gold jewel | 500 points | Immediate score increase |

The three spells each give 100 points on pickup. Timers run only while the ball flies. Losing the ball clears active spells.

## Rendering contract

After the first portrait the renderer submits material groups in short idle turns, including the offscreen side target. The reduced-motion portrait stays still. Skipping never waits on the preheat queue. Only later play effects may continue to warm while the ball is held.

The main canvas respects device density up to 1.6 on desktop and 1.65 on touch, with area budgets of 2.8 and 1.5 million pixels. The cached side target fits within 530 by 860 pixels. There are 448 reusable particle slots. F toggles the frame meter. The meter samples actual presentation timestamps.

Each camera filters and sorts exposed bricks independently. Breaking a brick invalidates both lists and the 20 by 20 coverage texture, which drives the soft shadow on the dragon. The single-pass facet shader approximates internal reflections. The two cameras sample a shared light field in world space. Each new fracture updates a bounded distance field for the two most recent impacts. Warm light travels across shared faces and stops at gaps. Reduced motion freezes the broad light pattern and suppresses travelling impact waves. A shared periodic texture supplies ocean slopes, cloud detail and moving light. The 3D HUD and both cameras use the same renderer.

During play, camera projection and depth cues belong to the gameplay contract. Once play begins, only victory allows the cameras to leave their orbit to show the whole dragon and its face. Reset must restore framing, shadow coverage and input. The visible dragon is a simplification. The raw contact samples are verified against the source sculpt before applying the shared profile and pose.

Earlier [v0.6](V06-MATTE-SEA-PERFORMANCE.md), [v0.3](V03-GAMEPLAY-AND-ART.md) and [v0.2](VISUAL-REVISION.md) notes are historical.
