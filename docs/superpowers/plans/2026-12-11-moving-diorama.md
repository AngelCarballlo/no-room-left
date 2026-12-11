# Moving Train Diorama Implementation

**Goal:** make the board feel like a little railway, travelling between three recognisable places without hiding a seat, door or blocked exit.

**Scope:** scene structure, original terrain pieces, train body motion, physical gates, passenger locomotion, weather and real-render proof. Leave game rules and controls to the corresponding workstreams. Follow the authoritative station and door inputs already supplied to the scene and keep decisions independent of animation.

- [x] Anchor tracks, platforms and terrain separately from the train, its figures and its overlays. Keep the same current-position projection for touch.
- [x] Model distinct town, waterside market and snowy pass silhouettes in 3D. No photos, unrelated lens glow or decorative UI.
- [x] Use local, reversible visual rolls and physical doors. Future-door previews must not mutate actual-door visuals. Reduced motion keeps the same cues without movement or precipitation.
- [x] Build a passenger gait and several readable human silhouettes. Fine detail supports the silhouette instead of obscuring the destination.
- [x] Verify left and right access, projected taps, arrival and interruption, case/weather changes, a narrow viewport and quiet pixels. Capture native runtime proof.

**Review:** board-first framing, fixed camera, paint-over material choices and props that establish place. Test obstructed route visibility and present no device/export claims unsupported by the desktop renderer.

Native verification: render the gameplay with `tools/diorama_proof.gd -- --scene-test` under a graphical Godot session. Supply `ART_PROOF` for screenshots and `ART_FRAMES=1` for frames during boarding/departure. Model proof: `godot --headless --path . --script tests/diorama_model.gd`.
