# A Frame is won back from a window of any size

_Amends ADR 0016, which made the window 960x572 on every PC. Tried on the live game on 2026-12-30 on a display at 150 %: the picture stood in a window of 960x588 pixel for pixel, and five panels were opened by image and click, in several rounds, none missed. A game started after the scaling was changed did the same, in one round. **Not yet run at 125, 175 or 200 %, nor on the PC where the helper failed.**_

The game draws its picture at 960x540 below its own title bar. Windows' display scaling makes that title bar taller: 48 pixels at 150 %. In a window of 960x572 the picture then gets less than 540 rows, so the game shrinks it, to 934x525 there, and puts artwork at both sides. A player's screenshot fits that. There the images of the bar's buttons scored 0.70 to 0.82, under the 0.925 they need, so nothing was found.

1. **A Frame stays 960x572** and means the same as before. Scripts, points, images and glyphs do not change.
2. **At 100 % display scaling nothing changes.** The window is 960x572 and its pixels are the Frame.
3. **On a scaled display the picture is measured, then the window is made to fit it.** The window first gets a scale of about 1.24 (1200x715 at 150 %), where the title bar can be measured. Then it is made 960 wide and 540 plus the bar high. The picture stands in it pixel for pixel and is only cut out. That size is kept once its picture is seen at the same place as the one won back from the larger window; else the larger window is used.
4. **The place of the picture is measured, not assumed.** The page the game runs in counts in units of 1.5 pixels at 150 %, and rounds more than once, so the picture always ends up on whole pixels but not scaled quite alike in both directions: 1188x668 in that larger window. The finder tries the places and sizes near the expected one and takes that at which game pixels explain the window best (`ViewportFinder`). No image is needed for it, so it works on any screen. It is measured once for each window of the game.
5. **In any other window the game's own pixels are won back** (`PictureScaler`). The game scales bilinearly, in steps of 1/256, so each window pixel is a known mix of two game pixels in each direction. Above scale 1 there are more window pixels than game pixels, and least squares gives the game's back, most of them exactly and nearly all to within 1 of 255 levels. What lies within 3 levels of black or white is taken for it.
6. **Points go the other way**: each click, drag and scroll is sent to the window pixel that shows that point of the Frame.
7. **A window that keeps another size is used as it is** from scale 1.1 up. Below that, or when the picture cannot be measured within 3 s, the op is an error, so nothing is clicked at a guess.

## Why

Measured on 9 screens of the live game, each at up to 9 sizes, with the 183 places where one of our images is seen at 960x572.

| Way                                                      | Found at 0.97 | Found at 1.5  | Found at 2.53 | Remarks                                       |
| -------------------------------------------------------- | ------------- | ------------- | ------------- | --------------------------------------------- |
| Images as they are (before)                              | 0 %           | 0 %           | 0 %           |                                               |
| The whole window stretched to 960x572                    | 0 %           | 2 %           | 0 %           | ignores title bar and sides                   |
| SIFT / ORB / AKAZE keypoints                             | 41 / 24 / 0 % | 43 / 17 / 0 % | 42 / 4 / 0 %  | our images are too small for keypoints        |
| pHash, told the right place                              | 92 %          | 94 %          | 94 %          | the rest is taken for another image           |
| Gradients                                                | 1 %           | 12 %          | 26 %          | at the threshold of 0.925                     |
| Picture's place, then plain resampling                   | 12 %          | 100 %         | 100 %         | text cannot be read: 20 to 50 % of pixels off |
| The image drawn at the window's scale, on the raw window | 100 %         | 100 %         | 100 %         | lowest right score 0.953, highest wrong 0.857 |

The last way is as good for images at any scale from 0.5 up, but only for images. Winning the Frame back serves every reader at once:

- From scale 1.25 up, 98.6 to 100 % of all pixels came back to within 1 of 255 levels; animations are part of the rest.
- Of the sightings of all 825 images on three screens, 98.6 % or more of each screen's were the same, and all were at 2.53. The others lie close to the threshold.
- Words read the same. Every run of three or more letters that our fonts read at 960x572 on the 9 screens was read again: 354 of 354 at 1.25, at 1.5 and at 2, and 118 of 118 at 2.53. An earlier sweep found lines that differed, but only in places where no letter stands.
- **Exact colours do not.** At 1.25 about one pixel in six was a level off, 18 % of the pure white ones among them. All 33 checks that read a recorded Minehead game failed on Frames that had been scaled and won back: its numbers ask for V 255, and its icons for colours to within one step of hue. Hashes of the pixels over a brightness, as in Construction, stand at the same risk. That is why the window is made to show the picture pixel for pixel wherever it can.

## Considered Options

- **Numbers in place of the images** (the lowest DCT coefficients of each). Rejected. With half of the numbers kept, 8 to 19 % of the places fell under the threshold; with a quarter, over 90 %. Pixel art has nothing to leave out: all images together are about 650 KB, as much as their bare pixels.
- **Images from the game at full screen.** Not needed: the larger picture is the same 960x540, enlarged.
- **A neural embedding.** Not measured. It needs a model file and a runtime, and answers "alike", where the Scripts must tell AUTO on from AUTO off.
- **Only ever the window that shows the picture pixel for pixel, unmeasured.** At 150 % that would do. At 175 % 960 pixels are no whole number of the page's units, so there the picture may come out a pixel larger (`guess`), and the way back to the larger window is needed.
- **Searching for the whole levels behind the pixels won back.** Built and dropped. At 1.25 it left 12 % a level off instead of 16 %, as several pictures explain the window equally well, and it took over 0.1 s a Frame there and 0.5 s at full screen.
- **A search over many scales.** Not needed, as the scale follows from the window.
- **Weighing a score by the state the game is in.** Not needed for this: right and wrong scores do not overlap.

## Consequences

- On a scaled display the first Frame or input takes about 1.1 s, for the measurement and two changes of size. After that a Frame costs what it did. In the larger window it is about 70 ms instead of about 50.
- Where the picture cannot stand pixel for pixel, a line in the log says so. Images and text are read there; Minehead is not, and other readers of exact colours may fail.
- In a window whose width sets the scale, the picture may be taken to lie a whole game pixel aside. The size the helper sets first is chosen so that this cannot happen.
- If the game ever stops scaling bilinearly, the misfit rises and the op fails with an error that names the size and the display scaling.
