# Toolkit test report

25 December 2026. Tested on the production build (`next build`), served locally with gzip, in headless Google Chrome on an Apple M5 Mac.

`captures/` has each category at rest and with a technology chosen at 1440×900, a sheet of all five for each window size, and the sepia and dark themes.

## Contents

The brief expects 29 technologies: Frontend 8, Backend 7, Mobile 2, Data 3, Tools 9. The repository has the same 29, with no discrepancy. The counts on the page are computed from the data.

14 technologies are listed in at least one project and link to it, 25 links in all. The other 15 show their note and no project list: HTML, CSS, JavaScript, Next.js, Tailwind CSS, Java, C++, C, Dart, MySQL, Git, Cloudflare, Vercel, Postman and Figma.

## Layout

All five categories were checked at 1920×1080, 1440×900, 1366×768, 1280×720, 1280×638, 768×1024 and 390×844.

| Check | Result |
| --- | --- |
| One row open, with the right count, names and logos | 35 of 35 views |
| No sideways overflow, and the callout stays inside its area | 35 of 35 |
| The page keeps its height when rows open, from 900 px up | 5 of 5 sizes |
| Whole directory fits under the header | Yes, down to 1280×638, where it is 558 px high |
| Type | Category names 32–38 px, numbers 13, counts 15, technologies and notes 16 |
| Shadows end before the edge of the 3D view | 30 of 30 views (not measured at 1280×720) |

## Behaviour

75 checks passed, with no console errors apart from the one React logs when a model is made to fail on purpose.

| Area | What was checked |
| --- | --- |
| Hover and selection | Hover is temporary, selection stays. Pressing a chosen technology again, pressing its row or Escape clears it |
| Objects | All 7 server labels, 3 discs and 9 keys select their technology when pressed. The phone changes screen only when asked |
| Callout | Moving between parts on the server rack, database, keyboard and the list, its words never move while they can be seen. The old ones fade where they are, and the new ones are complete 0.5–0.6 s after the pointer arrives |
| Rapid switching | Five sequences, 0 to 450 ms apart. The last choice always arrives, with its own list and callout |
| Toolkit to Projects | 25 of 25 links open a project that lists the technology, at 1440×900 and 390×844 |
| Projects to toolkit | 25 of 25 tags open the right category and technology, in view and focused, at both sizes. So do 12 tags in the project dialog |
| Keyboard | Arrows, Home, End, Enter, Space, Tab order and visible focus |
| Scrolling | The wheel scrolls the page over an object. The trackpad steps through the project timeline as it did before |
| Reduced motion | A fade of about 0.3 s, with no turning, leaning or running animations |
| No WebGL, or a lost graphics context | A picture of each object. The phone's screens can still be browsed, and links work |
| One model fails to load | Only that category shows its picture. The others stay 3D |
| No JavaScript | All 29 names and the first picture show |

Another 58 checks from the studio work passed too. They cover the greeting, links, touch, scrolling, résumé preview and download, sections and contact form. After the last changes to the toolkit's styles and framing, 23 of them were run again.

## Timing

| | Brief | Measured |
| --- | --- | --- |
| Old object leaves | 250–350 ms | 297–322 ms |
| New object arrives | 400–600 ms | Set to 480 ms. In full view 692–697 ms after the press |
| Directory opens | 300–450 ms | 341–362 ms |
| Delay between names | 35–60 ms | 41–48 ms |
| Lean under the pointer | About 6° and 4° | Set to 6° and 4° |

The object's own action, such as modules sliding in, carries on after it arrives. The callout appears 1.3–1.6 s after the press.

## Performance

| | Target | Measured |
| --- | --- | --- |
| 1440×900, double density | 60 fps | 60 fps. Slowest frame 33 ms, during a switch |
| 1920×1080, double density | 60 fps | 60 fps. Slowest frame 34 ms, during a switch |
| 390×844, triple density, processor slowed 4× | 30 fps | 60 fps |
| Drawing while the section is off screen | None | None |
| Largest model | 1 MB | 140 KB (monitor) |
| All five models | 5 MB | 531 KB |
| First-load JavaScript | | 158 KB, the same as before |

Nothing in the toolkit loads until the section is about 700 px away. The monitor loads first, then the others one at a time.

| Model | Size | Triangles |
| --- | --- | --- |
| `monitor.glb` | 140 KB | 2,058 |
| `server-rack.glb` | 125 KB | 10,276 |
| `smartphone.glb` | 87 KB | 1,900 |
| `database-stack.glb` | 81 KB | 9,566 |
| `mechanical-keyboard.glb` | 98 KB | 4,950 |

## Not tested

- Real phones and tablets. The phone figures come from an emulated screen on a fast graphics chip, so they say little about an older phone's graphics.
- Safari and Firefox.
- Screen readers. Names, roles and states are in place, but nobody has listened to them.
- A physical trackpad. Its gestures were simulated with wheel events.
