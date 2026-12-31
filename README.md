<p align="center">
  <img src="public/avatar/rith-avatar-preview.webp" alt="The 3D avatar that lives in the portfolio" width="88">
</p>

<h1 align="center">Rith Seyhak</h1>

<p align="center"><em>My 3D twin naps more than I do.</em></p>

<br>

I'm a Computer Science student at the Cambodia Academy of Digital Technology, based in Phnom Penh, Cambodia. I like the space where development and design meet: full-stack web development, mobile apps, UI/UX design, and the problem solving that holds them together.

This repository is my portfolio, the second version of it.

## About this portfolio

It's a personal space more than a résumé. It covers who I am, the tools I work with, the projects I've built, my path through school and work so far, and how to get in touch.

I treated it as a design project as much as a development one. I wanted a site that feels made by a person, not filled into a template.

## Design

The look is minimal and editorial, closer to a well-set printed page than a typical developer site. Warm cream and off-white backgrounds, rounded Fredoka headings over Nunito body text, DM Mono for small tags, one restrained blue accent, and plenty of whitespace. Motion stays quiet: sections reveal and settle, then get out of the way. I aimed for something thoughtful and welcoming, with enough personality to be remembered.

## Things to try

- **Interrupt me at work.** The site opens on a 3D version of me typing at my desk. Tap me, or wait four seconds, and I get up, walk over and wave. After that I react to clicks, turn when you drag me, go back to work when left alone, and eventually nod off at the keyboard. A smaller me waits beside the Work heading.
- **Try the things on the desk.** The left screen, the phone and the controller lead to projects, the code to my technologies, the books to my education and the pinboard to About. The lamp turns the studio to late-night light.
- **Open the toolkit.** The technologies I work with, in a numbered directory beside one 3D object at a time: a monitor for frontend, a server rack for backend, a phone, a database stack and a keyboard. Choose a technology to see what it's for and which projects use it. You can also press the keys, modules and discs themselves.
- **Scroll through the work.** Projects take the stage one at a time on a pinned, scroll-driven scene. Open one for a full-screen view with its gallery, or choose one of its technologies to see it in the toolkit.
- **Press Ctrl / ⌘ + K.** A command palette for jumping between sections, switching between Paper, Sepia and Dark themes, or opening my links.

The layout adapts down to phone size, respects reduced-motion settings, and the 3D scenes fall back gracefully on devices that can't run them.

## Built with

- **Framework:** Next.js 14 (App Router, static export) and React 18
- **Styling:** Tailwind CSS and hand-written CSS
- **3D and animation:** Three.js, React Three Fiber and Drei, with custom scroll and CSS motion. The avatar model was made with Meshy (CC BY 4.0). The studio around it, the avatar's movement in it and the toolkit's objects were built in Blender with Python.
- **Libraries:** EmailJS for the contact form, PDF.js for the résumé preview, React Icons
- **Development tools:** TypeScript, ESLint, PostCSS

The toolkit on the site is a different list: it covers what I use in my own work, from React, Angular and Flutter to NestJS, PostgreSQL and Unity.

## Featured projects

A selection of what I've built, including three platforms from my internship with the CamCyber Digital Tech Team.

- **MLMUPC Human Resource Management System** (2026): a ministry-wide HR platform for the Ministry of Land Management, Urban Planning and Construction, taking civil-servant administration digital for nearly 3,000 officers.
- **NIS Human Resource Management System** (2026): a government HR platform for the National Institute of Statistics, with on-site face-scanner check-ins connected to the cloud for 500+ officers.
- **PhumiYerng** (2026): a community tourism and marketplace app for rural Cambodia, bringing 19 communities of the World Bank-backed LASED III programme onto one platform.
- **[Modula POS](https://github.com/Zorng/ModulaFrontend)** (2025): a pay-as-you-go point-of-sale platform with a modern UI and a streamlined checkout flow.
- **[Melodia](https://github.com/R-Seyhak/Melodia-Spotify-clone-)** (2024): a Spotify-style music dashboard built on the MERN stack, with playback and playlists.
- **[FrostGuard](https://github.com/Ra-Fat/Frost-Guard)** (2024): a 3D tower defense game in Unity, with wave-based enemies and upgradable towers.

The site gives each one a closer look, with screenshots, my role and the features I worked on.

## Run it locally

You'll need Node.js 18.17 or newer.

```bash
git clone https://github.com/R-Seyhak/Portfolio-V2.git
cd Portfolio-V2
npm install
npm run dev
```

Then open [localhost:3000](http://localhost:3000). `npm run build` produces a static site in `out/`.

The contact form sends mail through EmailJS. To try it locally, add your own keys to a `.env.local` file. Everything else works without them.

```dotenv
NEXT_PUBLIC_EMAILJS_SERVICE_ID=...
NEXT_PUBLIC_EMAILJS_TEMPLATE_ID=...
NEXT_PUBLIC_EMAILJS_PUBLIC_KEY=...
```

### Rebuild the studio

The desk, the props and the avatar's motion come from scripts in `tools/blender/`. You only need this to change them, because the exported files are in the repository. It needs Blender 5.3 or newer, and runs from the project root:

```bash
blender --background --python tools/blender/build_studio.py
```

If only the outlines that the labels steer around need an update, `tools/blender/build_layout.py` rewrites them from the saved scene in a few seconds.

Add `-- --motion` to render the motion films too, or `-- --compare-cameras` to only render the cameras in `CAMERA_VARIANTS` side by side.

Sizes, colours and the camera are in `tools/blender/studio/config.py`. Timing, lighting and the greeting (eye contact, joint limits, the wave, expressions) are in `src/components/studio/studio.config.ts`. The labels on the props, with their text, links, anchors and offsets, are in `src/components/studio/annotations.config.ts`. Each build checks its own output and writes the results to `assets/studio/build-report.json`.

### Rebuild the toolkit

The five objects of the toolkit have their own build. It writes the models, the still pictures and the phone's screens to `public/toolkit/`, and the editable scene to `assets/toolkit/developer-toolkit.blend`:

```bash
blender --background --python tools/blender/build_toolkit.py
```

Add `-- --only tools` (or `frontend`, `backend`, `mobile`, `data`) to rebuild a single object, and `--quick` for a rough version.

The logos on the objects are the site's own icons. After changing `src/components/toolkit/toolIcons.jsx` or the list in `src/data.js`, run `node tools/blender/toolkit/draw_logos.mjs` first, which needs Google Chrome. A new backend, data or tools entry also needs a place on its object: `MODULES` in `rack.py`, `LAYERS` in `database.py` or `PLACES` in `keyboard.py`.

Framing is in `src/components/toolkit/toolkit.scene.json`, which the site and Blender both read. Timing, lighting and the callouts' places are in `toolkit.config.ts` beside it, and the words are in `toolkit.data.ts`.

## Say hello

Internships, collaborations, side projects, or just a friendly hello: all welcome. I'm on UTC+7 and usually reply within a day.

- Email: [seyhakrithwk@gmail.com](mailto:seyhakrithwk@gmail.com)
- GitHub: [github.com/R-Seyhak](https://github.com/R-Seyhak)
- LinkedIn: [linkedin.com/in/seyhak-rith-wk](https://www.linkedin.com/in/seyhak-rith-wk)
