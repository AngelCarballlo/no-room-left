# Atelier

All six models, portraits, synthetic sound effects and the menu score were made for this project. They use fictional aliases and no photographs or third-party game assets. The two provisional characters allow six distinct picks.

- Each GLB contains one vertex-painted, skinned draw, no texture requests, and fifteen named clips. Rodel has a nine-joint rig with a separate curling shell; the other rigs have seven joints. These are stylized first-pass rigs rather than production-quality facial animation.
- Models face +Z in the game and stand on y=0. Create an instance with `createHeroArt(scene,id)`, parent its root to the backed entity, and drive `play(clip)` only on state changes or new events. The map layer owns combat telegraphs and collision; the art particles are ornamental and respect reduced motion. Dispose the returned actor on removal.
- Unlock Web Audio from a user gesture with `unlockArtAudio()`. `playCue(hero,action,volume)` is silent until that happens. The score is a separate optional menu loop; never autoplay it on page load. Cosmetic audio is not a gameplay clock.
- `python3 apps/client/src/art/build_models.py` regenerates the GLBs using only the standard library. The menu loop is regenerated with `python3 apps/client/src/art/build_music.py` (NumPy and FFmpeg). Neither command is required to build the client.
- `node --test apps/client/src/art/assets.test.mjs` checks asset budgets, buffer bounds, rig and clip counts, timelines, portraits and Ogg. Browser integration must additionally load and play each clip and dispose actors; a passing asset test does not establish frame rate, subjective audio quality or online gameplay.
