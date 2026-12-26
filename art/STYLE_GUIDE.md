# How our stickers look, and how to make one

**Every picture is one sticker of a tiny couple: two of the same thing, or two things that belong together, each with a
tiny smiling face, leaning in, with one small red heart between them.**

![Six finished stickers on sky blue](reference.png)

- One thick, even white border around everything, on a flat sky blue background that gets cut away.
- Flat colors, bold dark plum outlines, one simple shadow tone, chunky rounded shapes.
- A face is two dot eyes, a small smile and pink cheeks.
- No people, no arms or legs, no words, no logos.

Colors: raspberry pink `#E5487D`, blush `#FFB8D6`, butter yellow `#FFDF7E`, mint green `#9FE0BE`, sky blue `#7CC8F5`,
grape purple `#6B3F7D`, cream `#FFF6E3`, and dark plum `#4A1D3F` for the outlines.

## Make one in ChatGPT

1. Pick a prompt in [PROMPTS.md](PROMPTS.md). A sheet of four is the fastest.
2. In ChatGPT, attach [reference.png](reference.png), paste the prompt and send it.
3. If something is off, ask for that one change in the same chat: "Same picture, but with both faces fully visible."
4. Download it, name it the way it says above the prompt, like `coffee.png`, and put it in the folder `art/inbox`.
5. On the computer with the project, run `npm run art:import`. It cuts the blue away, puts the sticker in the app and
   tells you when something looks wrong.

A picture with a transparent background works too. To replace a sticker, import a new one with the same name.
`npm run art:status` shows what is still missing.

## Five checks before you keep one

1. **Two faces.** Each of the two has one, nothing covers it, and nothing else has a face.
2. **One border.** Hearts, steam and lights are all inside it. If you got two stickers, ask for "one shared white border".
3. **One small red heart**, between them.
4. **Nothing extra.** No arms, legs, people, words or logos.
5. **Clear when tiny.** Shrink it to the size of a fingernail. If you can't tell what it is, ask for fewer things.
   Telescopes, hikers and busy scenes didn't work. Two simple things did.

## Seasons and looks

For every look but Bubblegum, the same couple gets dressed up. What they wear is in [outfits.json](outfits.json).

1. In ChatGPT, attach the finished sticker, like `public/art/activities/coffee.webp`.
2. Paste the words for the look from the end of [PROMPTS.md](PROMPTS.md).
3. Save it under the same name in the look's folder, like `art/inbox/christmas/coffee.png`, and import it.

The folders are `matcha`, `arcade`, `beach`, `christmas`, `newyear`, `valentines`, `halloween` and `thanksgiving`. An
idea without a picture for the look keeps its everyday one, so you can add them one by one. The two envelopes on the
card, `ask`, matter most: everyone sees those first.

A texted link shows the card in its look too, and a link to the site shows its name with three stickers. Those pictures
are in `public/art/share`. After a new `ask` or `yes`, run `npm run art:share` to make them again. The first time, run
`npm run test:e2e:install` before it: that gets the browser which draws them.

## A whole new look

Say you want a Cowboy look.

1. Add it to `lib/looks.ts`. The note at the top says where its colors go.
2. Copy a line in [outfits.json](outfits.json) and change it: first the look's id, then what the two wear. Every line
   but the last ends with a comma. Keep hats and glasses off the eyes.
   `"cowboy": "Both wear a tiny brown cowboy hat with a pink band. A small cactus stands on the sand beside them.",`
3. Run `npm run art:prompts`. The look is now at the end of [PROMPTS.md](PROMPTS.md), and its folder is
   `art/inbox/cowboy`.
4. Make and import its `ask`, then run `npm run art:share`.

To change how everything is drawn, not only what they wear, change the style sentences in `lib/art-prompts.ts`. Then
make six stickers you love and put them in a new `reference.png` before you make the rest.
