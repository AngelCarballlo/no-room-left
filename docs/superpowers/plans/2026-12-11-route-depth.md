# Route Depth Implementation Plan

**Goal:** make the same carriage a more deliberate packing puzzle, with three authored lines and mastery based on planning instead of rushing.

**Architecture:** keep the deterministic route model separate from world presentation. The Godot scene reads the model's exit predictions and keeps the original meshes and weather. Persistence upgrades the old local record to per-line records without losing the current round.

**Stack:** Godot 4.7 / GDScript, versioned local JSON, existing Blender/glTF carriage, no new dependencies.

## Work and checks

- [x] Write failing tests for three different schedules, station-specific door permissions, non-mutating exit previews, move accounting and legacy save restoration.
- [x] Extend the rules with authored lines, side permissions, breadth-first path previews, skipped-rider counts and completion medals. Keep door announcements visible before a move.
- [x] Verify deterministic full-run manifests for every line, with all riders delivered; compare route states while sun, rain and snow change.
- [x] Make a rail-map selector, live/next exit preview, several reversible placements, and a terminal ticket. Keep touch, 3D pin symbols, and reduced motion.
- [x] Migrate local checkpoints and personal records without clearing the existing line; test save restart, late/corrupt formats, and per-line record independence.
- [x] Drive the actual projected board with Godot under a graphics display. Inspect a narrow window, a blocked transfer, weather, the terminal and the route selector.
- [x] Replace the public gallery and GIF with runtime captures. Document desktop verification, lack of signing or ads, and the practical iPhone build path.

Do not change scoring via weather; do not time the player. Keep rules, fixtures and the image provenance in the repository; leave credentials and editor caches out.
