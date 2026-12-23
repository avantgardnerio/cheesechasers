# Cheese Chasers

A tiny pixel-art downhill race inspired by the Cooper's Hill cheese roll. It's plain HTML and `<canvas>`, with no build step or dependencies.

## Play

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server
```

| Action | Keyboard | Touch |
| --- | --- | --- |
| Run harder | → / D | hold the right third |
| Dig in heels | ← / A | hold the left third |
| Jump | ↑ / W / Space | tap the middle |
| Start / restart | Enter / Space | tap |

- Run faster than the safe speed and you lean forward until you faceplant and tumble.
- Brake too hard or crawl on a steep bit and you topple backward.
- Tumbling makes you drop the cheese.
- If a rival grabs the cheese, you lose.
- Reach the finish holding the cheese to eat it and win the trophy.

## Host on GitHub Pages

Push this folder to a repo, then go to **Settings → Pages → Deploy from a branch** and choose `main` / root.

## Tuning

The constants at the top of `game.js` control the speeds, balance limits and hill length. The rivals' `target` and `caution` values in `RIVAL_DEFS` set the difficulty.
