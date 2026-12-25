# Samatar Studios · the gallery

A gallery you walk through: a street at night, a red foyer, three rooms (portraits, brands, travel).
It is a plain website. No build step: put the files on any host and open `index.html`.

## The files

| File | What it is |
| --- | --- |
| `index.html` | The page, its words, buttons and styles |
| `pictures.js` | The list of photographs, their names and order, and the four in the street windows |
| `photos/` | The photographs. `p01.jpg` for the wall, `p01-s.jpg` for phones, `p01-l.jpg` for the close view |
| `world.js` | The building: walls, doors, frames, lamps, materials, and what hangs where |
| `gallery.js` | Draws the building and moves you through it |
| `letters.js` | The outlines of the names, as solid letters |
| `light/` | The light in every place, worked out beforehand |
| `tex/` | Brick, oak, paving, plaster and stone |
| `_bake/` | The tools that make `light/`, `tex/` and `letters.js`. Not needed on the web host |

## Changing pictures

- **Swap a photograph for another of the same shape:** replace the file in `photos/`. Nothing else to do.
- **Change a name or the order:** edit `pictures.js`. If shapes move (a wide picture where an upright one hung), make the light again.
- **Add or remove pictures:** edit `pictures.js`, then make the light again, because every frame throws a shadow.

## Making the light again

Needs a Mac with Apple's command line tools, Python 3 and Google Chrome open for remote control on port 9631, with this folder
served at `http://127.0.0.1:8931/new/` (see the top of `_bake/bake.py`).

    python3 _bake/bake.py                      all four places
    python3 _bake/bake.py travel --spp 36      one place, a quick rough version

## Good to know

- Hidden from search engines (`noindex` in `index.html`, `robots.txt`). Remove both when it goes live for real.
- Works with mouse, touch and keyboard. Without WebGL it shows the photographs on a normal page.
- People who ask their device for less motion get short fades in place of the walks.
- A slow computer gets a slightly softer picture so that movement stays smooth.
- `index.html?site` inside a frame tells the page around it which room is open.
- Links: `#foyer`, `#portraits`, `#brands`, `#travel` open that place directly, `#contact` opens the contact card.
- The travel photographs are screen captures of about 900 x 1,350 pixels. With the originals: save each as `t01.jpg` (1,600 px),
  `t01-s.jpg` (900 px) and `t01-l.jpg` (2,000 px), and add `travel\/t\d\d` to the `big()` line in `pictures.js`.
