---
name: line-rich-menu
description: Design and publish a rich menu for a LINE Official Account. Use when asked to create, redesign or switch a rich menu. Covers the available sizes and layouts, how to draw the menu image and convert it to PNG, and how to create the menu, set it as default and confirm who sees it.
---

# LINE rich menu

A rich menu is the tappable image shown at the bottom of a LINE chat. You make
it from one image plus a list of tappable areas. This server does not draw the
image for you: you prepare the image, then pass it to
`create_rich_menu_from_image`.

If the user only needs a plain menu with text labels, `create_rich_menu` is
quicker: it renders a simple template image from 1 to 6 actions. Note that it
sets the menu as default for every user immediately.

## Steps

1. Decide the size and the layout (see below). Write down the pixel bounds of
   every button before drawing anything.
2. Draw the image as SVG using exactly those bounds, then convert it to PNG.
3. Show the PNG to the user and wait for approval.
4. Call `create_rich_menu_from_image` with the PNG path, the size and the
   areas. This only creates the menu. Nobody sees it yet.
5. Ask the user before showing it to everyone, then call
   `set_rich_menu_default` with the returned `richMenuId`.
6. Call `get_rich_menu_assignment` to confirm which menu is shown.

Use the same numbers for the drawing and for `areas`. If they differ, the
picture and the tappable regions will not line up.

## Image requirements

| Item | Requirement |
|---|---|
| Format | PNG or JPEG |
| Width | 800 to 2500 px |
| Height | 250 px or more |
| Aspect ratio (width / height) | 1.45 or more |
| File size | 1 MB or less |
| Pixel size | Exactly the `size` you pass to `create_rich_menu_from_image` |

Common sizes are **2500x1686** (tall) and **2500x843** (short).

The image of an existing rich menu cannot be replaced. To change the picture,
create a new rich menu and delete the old one with `delete_rich_menu`.

## Layouts

Any layout works as long as each area fits inside the image (up to 20 areas).
These six are a good starting point. The bounds are for 2500x1686, written as
`x, y, width, height`.

### 1 button

```
+-----------+
|     1     |
+-----------+
```

| # | Bounds |
|---|---|
| 1 | 0, 0, 2500, 1686 |

### 2 buttons

```
+-----+-----+
|  1  |  2  |
+-----+-----+
```

| # | Bounds |
|---|---|
| 1 | 0, 0, 1250, 1686 |
| 2 | 1250, 0, 1250, 1686 |

### 3 buttons

```
+-------+---+
|       | 2 |
|   1   +---+
|       | 3 |
+-------+---+
```

| # | Bounds |
|---|---|
| 1 | 0, 0, 1667, 1686 |
| 2 | 1667, 0, 833, 843 |
| 3 | 1667, 843, 833, 843 |

### 4 buttons

```
+-----+-----+
|  1  |  2  |
+-----+-----+
|  3  |  4  |
+-----+-----+
```

| # | Bounds |
|---|---|
| 1 | 0, 0, 1250, 843 |
| 2 | 1250, 0, 1250, 843 |
| 3 | 0, 843, 1250, 843 |
| 4 | 1250, 843, 1250, 843 |

### 5 buttons

```
+-------+---+
|   1   | 2 |
+---+---+---+
| 3 | 4 | 5 |
+---+---+---+
```

| # | Bounds |
|---|---|
| 1 | 0, 0, 1667, 843 |
| 2 | 1667, 0, 833, 843 |
| 3 | 0, 843, 833, 843 |
| 4 | 833, 843, 834, 843 |
| 5 | 1667, 843, 833, 843 |

### 6 buttons

```
+---+---+---+
| 1 | 2 | 3 |
+---+---+---+
| 4 | 5 | 6 |
+---+---+---+
```

| # | Bounds |
|---|---|
| 1 | 0, 0, 833, 843 |
| 2 | 833, 0, 834, 843 |
| 3 | 1667, 0, 833, 843 |
| 4 | 0, 843, 833, 843 |
| 5 | 833, 843, 834, 843 |
| 6 | 1667, 843, 833, 843 |

For another size, scale the bounds and round them so that neighbouring areas
share an edge and the last column and row end at the image edge. For 2500x843,
use a single row or halve the heights above.

## Drawing the image

- Set the SVG `width`, `height` and `viewBox` to the rich menu size, e.g.
  `width="2500" height="1686" viewBox="0 0 2500 1686"`.
- Start with a full-size background `<rect>`. A transparent background turns
  black or white depending on the device.
- Draw one group per button inside its bounds. Leave a margin of about 20 px so
  that neighbouring buttons do not touch.
- Use large text: about 100 px or more on a 2500 px wide image. The menu is
  shown at phone width, so small text becomes unreadable.
- For Japanese text, list several fonts, e.g.
  `font-family="'Hiragino Sans','Noto Sans JP','Yu Gothic',sans-serif"`.
- Do not use external images, web fonts, `<foreignObject>` or filters. Many
  converters ignore them.
- Keep the labels short. The `label` of each action is read by screen readers,
  so set it to the same words as the picture.

## Converting SVG to PNG

Use any converter that is already installed. Do not install anything without
asking the user.

| Tool | Command |
|---|---|
| macOS (built in) | `sips -s format png menu.svg --out menu.png` |
| librsvg | `rsvg-convert -o menu.png menu.svg` |
| resvg | `resvg menu.svg menu.png` |
| Inkscape | `inkscape menu.svg --export-type=png --export-filename=menu.png` |

After converting, check that the PNG has the intended pixel size and is 1 MB or
less, then look at it before showing it to the user. Flat colors and simple
shapes keep a 2500x1686 PNG at a few hundred KB. If it is over 1 MB, simplify
the drawing or export as JPEG.

## Switching between menus (tabs)

Two or more rich menus can act as tabs: tapping an area switches the user to
another menu. The switch refers to the target by its **alias**, not by its
`richMenuId`.

1. Draw one image per tab. Each image shows all tabs, with its own tab drawn
   as selected.
2. Create each menu with `create_rich_menu_from_image`. For the area of another
   tab, use a `richmenuswitch` action:

   ```json
   {
     "bounds": { "x": 1250, "y": 0, "width": 1250, "height": 300 },
     "action": {
       "type": "richmenuswitch",
       "label": "Tab B",
       "richMenuAliasId": "menu-tab-b",
       "data": "switched-to-tab-b"
     }
   }
   ```

3. Give every menu its alias with `set_rich_menu_alias`
   (`menu-tab-a` -> menu A, `menu-tab-b` -> menu B). The alias in a
   `richmenuswitch` action must exist when the user taps it.
4. Ask the user, then set the first tab as default with
   `set_rich_menu_default`.

To change the picture of one tab, create a new rich menu and call
`set_rich_menu_alias` again with the same alias and the new `richMenuId`. The
other tabs keep working without any change. Then delete the old menu.
`get_rich_menu_alias_list` shows where every alias points.

## Calling `create_rich_menu_from_image`

```json
{
  "imagePath": "/absolute/path/to/menu.png",
  "chatBarText": "Menu",
  "size": { "width": 2500, "height": 1686 },
  "areas": [
    {
      "bounds": { "x": 0, "y": 0, "width": 1250, "height": 1686 },
      "action": { "type": "uri", "label": "News", "uri": "https://example.com/news" }
    },
    {
      "bounds": { "x": 1250, "y": 0, "width": 1250, "height": 1686 },
      "action": { "type": "message", "label": "Opening hours", "text": "Opening hours" }
    }
  ]
}
```

- `imagePath` must be an absolute path that this server can read.
- The image is checked before anything is sent to LINE. If it is rejected, the
  message lists every problem; fix them all and call the tool again.
- The result contains `richMenuId`. Keep it for the next steps.

## Showing the menu to users

- `set_rich_menu_default` changes the menu for **every** user who has no menu
  of their own. Always ask the user before calling it.
- A rich menu linked to an individual user takes priority over the default.
  `get_rich_menu_assignment` shows the default menu, the menu linked to a user,
  and which of them that user sees.
- `cancel_rich_menu_default` removes the default. `get_rich_menu_list` lists
  every menu, and `delete_rich_menu` removes the ones no longer needed.
