# Atelier

All six models, portraits, synthetic sound effects and the menu score were made for this project. They use fictional aliases and no photographs or third-party game assets. The two provisional characters allow six distinct picks.

- Each GLB contains one vertex-painted, skinned draw, no texture requests, and fifteen named clips. Rodel has a nine-joint rig with a separate curling shell; Colmillo has an articulated eighth jaw joint; the other rigs have seven joints. These are stylized first-pass rigs rather than production-quality facial animation.
- Models face +Z in the game and stand on y=0. Create an instance with `createHeroArt(scene,id)`, parent its root to the backed entity, and drive `play(clip)` only on state changes or new events. The map layer owns combat telegraphs and collision; the art particles are ornamental and respect reduced motion. Dispose the returned actor on removal.
- Unlock Web Audio from a user gesture with `unlockArtAudio()`. `playCue(hero,action,volume)` is silent until that happens. The score is a separate optional menu loop; never autoplay it on page load. Cosmetic audio is not a gameplay clock.
- `python3 apps/client/src/art/build_models.py` regenerates the GLBs using only the standard library. The menu loop is regenerated with `python3 apps/client/src/art/build_music.py` (NumPy and FFmpeg). Neither command is required to build the client.
- `node --test apps/client/src/art/assets.test.mjs` checks asset budgets, buffer bounds, rig and clip counts, timelines, portraits and Ogg. Browser integration must additionally load and play each clip and dispose actors; a passing asset test does not establish frame rate, subjective audio quality or online gameplay.

## Battle marks

From the same match camera: twin tusk curves signal Colmillo's bite during its existing channel; the jaw opens, holds and releases. Actual HP loss or a reported projectile impact gets a separate short stamped mark. No wind-up, stun, range or damage was added. Rodel keeps the closed shell through the existing charge; a reported collision or wave releases it. The shell's high-contrast rivets and paneled face read while it spins.

Ranged cues use dart (Zarza), shard (Fragua) and bolt silhouettes, with a short direction trace at most 3.35 visual units. They do not predict trajectories, detection or hits. Aimed movement, bites and charge do not throw a fake projectile. Under reduced motion the same cues remain as static stamps. At most 32 marks remain live; their materials are reused and cleaned up with the scene.

## Audible combat

Rodel, Colmillo, Zarza and Fragua have different primary cast signatures. Impacts, rolling collisions/waves and orbital interceptions use separate cues from the existing team-filtered snapshot. A confirmed loss of the local player's HP has its own thump. An anonymous projectile impact is not attributed to a shooter. The mix cannot reveal units or actions that were not already sent to that player. Spectator playback is silent and muting the player also cuts the current effects.

## Victory act

The six victory gestures are rendered from the existing game GLBs, using one short pose sequence per character. The local winner's result card fetches one ~70–95 KB animated WebP and plays it once. Reduced motion selects the final still. No canvas is created; defeats and the separate spectator result keep their existing art. See the two commands in `make_result_gestures.py` to regenerate the art.

The original 12.72-second menu loop is unchanged. The separate menu controls remember their own volume and mute, never start before a gesture, and pause on entering a match, the spectator screen, the result, or leaving the page.
