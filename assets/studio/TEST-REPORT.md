# Studio test report

24 December 2026, after the greeting update. Tested on the production build (`next build`), served locally with gzip, in headless Google Chrome on an Apple M5 Mac.

## Greeting

`greeting/before-after.webp` shows the same moment of the wave before and after. `greeting/` also has nine stages at each of five window sizes, and a video at 1440×900.

Before the update the body already faced the camera, to within 0.4°. The rest did not:

- The camera is about 28° above the avatar's head, but the head was only tipped up 9.7°.
- The head and eyes kept following the pointer during the wave.
- The palm pointed about 20° downwards.
- The wave started as soon as the last step ended.

Angles are measured from the camera in every drawn frame, from the start of eye contact to the end of the look after the wave.

| | Before | After |
| --- | --- | --- |
| Eyes, pointer in the top left corner | 53° off, 59° at worst | under 0.1° |
| Eyes, no pointer | 21° off, 26° at worst | under 0.1° |
| Head | 44° at worst | 9° at worst |
| Open palm while the hand is up | about 50° off | 11° off, 33° at worst while it arrives |
| Hand starts to move | 0.2 s after the last step | 0.5 s after eye contact begins |
| Movement of the planted feet | 1.5 mm | 1.6 mm |

"Eyes" means the painted irises, up and down. Sideways they keep the 3.8° outward set they have in the model, because correcting it made the avatar look cross-eyed.

| Stage | Asked for | Measured |
| --- | --- | --- |
| Notice | 0.5–0.8 s | 0.72 s |
| Push back | 0.6–1.0 s | 0.95 s |
| Stand | 0.9–1.4 s | 1.22 s |
| Approach | 1.0–1.5 s | 1.48 s |
| Eye contact | 0.30 s | 0.32 s |
| Wave | 3.2 s | 3.22 s |
| After the wave | 0.5–0.8 s | 0.60 s |
| Pointer tracking comes back | 0.6–1.0 s | 90% after 0.88 s |

All 119 greeting checks passed: 24 at 1920×1080, 1440×900, 1366×768 and 1280×638, and 23 at 390×844, which has no pointer. The pointer was in the top left corner. On a second greeting, with the happy reaction in place of the wave, the eyes stay on the camera too.

If the eyes can't reach the camera, the avatar waits 0.8 s, holds the closest gaze for the same 0.3 s, then waves. The stage gets `data-gaze="missed"`, and a development build logs a warning. This was tested with tighter joint limits and with a missing eye bone.

## Camera

`camera-comparison/comparison.webp` shows every camera, seated and standing. A, B and C share the same room and poses. The last row is the camera in use, together with the new composition.

| | Angle down | Field of view | Gap to the reference | Desk top on screen | Keyboard | Seat | Upright edges lean |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A, previous | 16.3° | 36.7° | 10 px | 1.00 | 1.00 | 1.00 | 6.5° |
| B, raised 8° | 24.3° | 36.7° | 41 px | 1.26 | 1.26 | 1.15 | 10.0° |
| C, raised 12° | 28.3° | 33.0° | 63 px | 1.34 | 1.32 | 1.13 | 10.8° |
| In use | 25.5° | 34.0° | 50 px | 1.26 | 1.25 | 1.11 | 9.7° |

The gap is the average distance between twelve landmarks in the reference picture and in ours, on a 2048×1280 frame. A scores best there because it was calculated from that picture, but it has the flat desk this update set out to fix. In C the standing avatar loses its neck and the pinboard slants more. The camera in use sits between B and C, with a longer lens than B.

## Measured against targets

| | Target | Measured |
| --- | --- | --- |
| Initial studio files | 5–8 MB | 2.7 MB |
| Desktop frame rate, 1440×900 | 60 fps | 60 fps while typing, greeting and standing; slowest frame 16.8 ms |
| Phone frame rate, 390×844 | 30 fps | 60 fps, but on an emulated phone, so this says nothing about a real one |
| Page revealed | none set | 1.3 s from a local server, so without network time |
| Room pixels clipped to white, 1440×900 | none set | 0.03%, from 5.5% before the highlights were softened |

Chrome caps the frame rate at 60 here, so there may be more headroom than these figures show.

| File | Size | Loaded |
| --- | --- | --- |
| `rith-avatar.glb` (unchanged) | 1,413,888 bytes | at first |
| `rith-studio.glb` | 769,508 bytes | at first |
| `rith-studio-animations.glb` | 323,920 bytes | at first |
| `rith-studio-fallback.webp` | 235,766 bytes | at first |
| `screens/`, five project screenshots | about 145 KB | after the page is shown |

The room has 26,790 triangles in 111 draw calls. The live scene adds up to four more: the steam and the shadows under the shoes.

## Browser checks

65 checks in 17 scenarios passed.

| Scenario | Result |
| --- | --- |
| Greeting by itself | Starts 4.0 s after the page is shown, eye contact at 8.3 s, waving at 8.6 s, free to follow the pointer at 12.4 s |
| Early tap, then five more | One greeting, started at once |
| Pressing, scrolling and links during the greeting | Twelve presses change nothing, the page scrolls, links work, and a press during the last look is kept |
| Resting the pointer on the avatar | Glances round after 0.8 s; the greeting still comes at 4 s |
| Scrolling away and back | The four seconds pause and then continue |
| Hidden tab in mid-walk | Waits, then finishes |
| Left alone | Back at the desk after 30 s, asleep 45 s later, wakes on a tap, never waves twice |
| Clicks while standing | Head scratch with "Processing your existence...", then thumbs-up |
| Keyboard | Every control can be reached, shows its hint and works |
| Links on the props | All six land in the right place, including PhumiYerng and FrostGuard |
| Reduced motion | Stays seated and looks round once; no steam, plant movement or desk glances |
| No WebGL, or a missing model | Still picture, with working links |
| Models that never arrive | Still picture after 11.1 s |
| Slow connection (1.6 Mbit/s) | Page shown with the still picture at 12.0 s, 3D takes over on the seated pose at 19.6 s, then the greeting |
| Résumé | Downloads, and the preview draws both pages |
| Trackpad in Work | Steps through all six projects in order |
| Touch | Swiping over the studio scrolls the page and does not count as a tap |
| Rest of the site | Section links, command palette, projects, contact form and all three themes |

`captures/` has one sheet per window size, each with seven states: typing, looking round, standing up, walking, greeting, standing and going back. The sizes are 1920×1080, 1509×736, 1440×900, 1366×768, 1280×638, 768×1024 and 390×844. No clipping, text overlap or cropped avatar was seen in them. The pinboard stays on the same pixels in every state, so the camera does not move between them.

Lint, type check and production build are clean. `/_vercel/insights/script.js` gives a 404 on a local server, because only Vercel serves it.

## Model and motion checks

`build_studio.py` runs these on every build and stops if one fails. The figures are in `build-report.json`.

- The avatar file is byte-for-byte unchanged, and its 54 bones keep their names, hierarchy and rest pose.
- 20 joins between clips: at most 2.86° and 0 mm apart, chair included.
- Planted feet slide 5.0 mm at most in one frame.
- Deepest contact is 13 mm, where sitting down presses into the seat cushion. On a hard surface it is 10 mm, where the sweater meets the backrest.
- On foot, from 0.2 s after leaving the seat, the avatar touches no furniture.

## Not tested

- Real phones and tablets.
- Safari and Firefox.
- Sending a message through the contact form, because it would send a real email.
