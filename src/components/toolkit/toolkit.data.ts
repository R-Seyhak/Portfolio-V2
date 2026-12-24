import { PORTFOLIO } from '../../data.js';

export type CategoryId = 'frontend' | 'backend' | 'mobile' | 'data' | 'tools';

export interface ProjectLink {
  id: string;
  title: string;
}

export interface Tool {
  name: string;
  about: string;
  callout: string;
  projects: ProjectLink[];
}

export interface Category {
  id: CategoryId;
  label: string;
  about: string;
  callout: string;
  tools: Tool[];
}

/** The order of the directory. Names and assignments come from data.js. */
const ORDER: CategoryId[] = ['frontend', 'backend', 'mobile', 'data', 'tools'];

const CATEGORY_COPY: Record<CategoryId, { about: string; callout: string }> = {
  frontend: { about: 'The part of an application people see and use.', callout: 'This page, as it comes together' },
  backend: { about: 'The services and APIs that do the work behind it.', callout: 'A request goes in, an answer comes back' },
  mobile: { about: 'Applications made for the phone in your hand.', callout: 'Screens from my projects' },
  data: { about: 'Where an application keeps what it knows.', callout: 'Every layer is its own database' },
  tools: { about: 'What I use to design, build, test and ship.', callout: 'Go on, press a key' },
};

// `about` says what each tool is for, and `callout` is the few words beside the 3D object.
// Project names come from data.js, so nothing here claims experience the portfolio doesn't state.
const TOOL_COPY: Record<string, { about: string; callout: string }> = {
  HTML: { about: 'The semantic structure underneath every page.', callout: 'The real structure of this page' },
  CSS: { about: 'Layout, typography and motion in the browser.', callout: 'The type and colours you see here' },
  JavaScript: { about: 'The language behind interactive behaviour on the web.', callout: 'Press it, and it answers' },
  TypeScript: { about: 'Adds types to JavaScript so larger codebases stay dependable.', callout: 'From the code behind this list' },
  React: { about: 'Used for building interactive and responsive user interfaces.', callout: 'One page, many components' },
  Angular: { about: 'A structured TypeScript framework for large web applications.', callout: 'In {n} of my projects' },
  'Next.js': { about: 'A React framework for routing and production builds, and what this site runs on.', callout: 'What this site runs on' },
  'Tailwind CSS': { about: 'Utility classes for composing interfaces quickly.', callout: 'The classes on this very heading' },
  'Node.js': { about: 'JavaScript on the server, for APIs and backend services.', callout: 'JavaScript, on the server' },
  Express: { about: 'A minimal Node.js framework for building APIs.', callout: 'APIs, kept minimal' },
  NestJS: { about: 'A structured Node.js framework for modular backend services.', callout: 'Services, neatly in modules' },
  PostgreSQL: { about: 'A relational database for dependable, structured data.', callout: 'Rows I can depend on' },
  MongoDB: { about: 'A document database for flexible data models.', callout: 'Documents, shaped to fit' },
  MySQL: { about: 'A widely used relational database.', callout: 'Tables, the familiar way' },
  Flutter: { about: 'One codebase for polished mobile applications.', callout: 'One codebase, one polished app' },
  Dart: { about: 'The language Flutter apps are written in.', callout: 'What Flutter apps are written in' },
  Firebase: { about: 'Managed backend services for mobile and web apps.', callout: 'A backend, already managed' },
  Unity: { about: 'A game engine for building interactive 3D worlds.', callout: 'Where FrostGuard was built' },
  'C#': { about: 'The language behind gameplay scripting in Unity.', callout: 'The rules of the game' },
  C: { about: 'A low-level language close to the hardware.', callout: 'Close to the hardware' },
  'C++': { about: 'A systems language with close control over performance.', callout: 'Close control over speed' },
  Java: { about: 'A strongly typed, object-oriented language.', callout: 'Everything has a type' },
  Python: { about: 'A general-purpose language for scripting and services.', callout: 'Scripts and services' },
  Git: { about: 'Version control for tracking and sharing code.', callout: 'Every change, kept' },
  Vercel: { about: 'A platform for deploying web apps.', callout: 'From a push to a live page' },
  Postman: { about: 'Testing and exploring APIs during development.', callout: 'APIs, tried out by hand' },
  Docker: { about: 'Packages services into portable containers.', callout: 'Services, packed to travel' },
  Cloudflare: { about: 'DNS, edge delivery and security for the web.', callout: 'DNS, edge and security' },
  Figma: { about: 'Designing and prototyping interfaces before they are built.', callout: 'Drawn before it is built' },
};

/** "MLMUPC Human Resource Management System" is too long to sit in a sentence. */
const shortTitle = (title: string) => title.replace(' Human Resource Management System', ' HRM');

/** Only projects that list the technology themselves, newest first as in the timeline. */
const projectsUsing = (name: string): ProjectLink[] =>
  PORTFOLIO.projects
    .filter((project) => (project.tech as string[]).includes(name))
    .map((project) => ({ id: project.id, title: shortTitle(project.title) }));

const NUMBERS = ['none', 'one', 'two', 'three', 'four', 'five', 'six'];

function describe(name: string): Tool {
  const { about, callout } = TOOL_COPY[name] ?? { about: '', callout: '' };
  const projects = projectsUsing(name);
  return { name, about, callout: callout.replace('{n}', NUMBERS[projects.length] ?? 'several'), projects };
}

export const CATEGORIES: Category[] = ORDER.map((id) => ({
  id,
  label: PORTFOLIO.categories.find((category) => category.id === id)?.label ?? id,
  ...CATEGORY_COPY[id],
  tools: PORTFOLIO.skills.filter((skill) => skill.cat === id).map((skill) => describe(skill.name)),
}));

const HOME = new Map(CATEGORIES.flatMap((category) => category.tools.map((tool) => [tool.name, category.id] as const)));

/** The category that lists a technology, or undefined when the toolkit doesn't have it. */
export const categoryOf = (tool: string) => HOME.get(tool);

export const findTool = (name: string | null) =>
  name ? CATEGORIES.flatMap((category) => category.tools).find((tool) => tool.name === name) ?? null : null;
