export const PORTFOLIO = {
  person: {
    name: "Rith Seyhak",
    initials: "RS",
    title: "Software Engineer",
    location: "Phnom Penh, Cambodia",
    email: "seyhakrithwk@gmail.com",
    github: "https://github.com/R-Seyhak",
    linkedin: "https://www.linkedin.com/in/seyhak-rith-wk",
    bio_short: "Aspiring software engineer building clean, modern web & mobile applications.",
    bio_long:
      "Currently pursuing a degree in Computer Science at the Cambodia Academy of Digital Technology. I spend my time learning new technologies and working on side projects — turning ideas into reality through code, and always looking for opportunities to grow.",
    interests: [
      "Full-Stack Web Development",
      "Mobile Development",
      "UI / UX Design",
      "Problem Solving",
    ],
  },

  // One PDF serves the header's preview and its download.
  resume: {
    href: "/files/resume.pdf",
    filename: "CV-Rith-Seyhak.pdf",
  },

  navLinks: [
    { label: "Home", id: "home" },
    { label: "About", id: "about" },
    { label: "Skills", id: "skills" },
    { label: "Work", id: "projects" },
    { label: "Path", id: "experience" },
    { label: "Contact", id: "contact" },
  ],

  skills: [
    { name: "HTML", cat: "frontend", years: 4, level: 0.9 },
    { name: "CSS", cat: "frontend", years: 4, level: 0.88 },
    { name: "JavaScript", cat: "frontend", years: 3, level: 0.85 },
    { name: "TypeScript", cat: "frontend", years: 2, level: 0.78 },
    { name: "React", cat: "frontend", years: 2, level: 0.82 },
    { name: "Angular", cat: "frontend", years: 1, level: 0.72 },
    { name: "Next.js", cat: "frontend", years: 1, level: 0.75 },
    { name: "Tailwind CSS", cat: "frontend", years: 2, level: 0.88 },
    { name: "Dart", cat: "mobile", years: 1, level: 0.7 },
    { name: "Flutter", cat: "mobile", years: 1, level: 0.75 },
    { name: "Node.js", cat: "backend", years: 2, level: 0.78 },
    { name: "Express", cat: "backend", years: 2, level: 0.76 },
    { name: "NestJS", cat: "backend", years: 1, level: 0.72 },
    { name: "Python", cat: "backend", years: 3, level: 0.7 },
    { name: "Java", cat: "backend", years: 2, level: 0.68 },
    { name: "C++", cat: "backend", years: 2, level: 0.62 },
    { name: "C", cat: "backend", years: 2, level: 0.6 },
    { name: "MongoDB", cat: "data", years: 2, level: 0.78 },
    { name: "PostgreSQL", cat: "data", years: 1, level: 0.72 },
    { name: "MySQL", cat: "data", years: 2, level: 0.72 },
    { name: "Unity", cat: "tools", years: 1, level: 0.6 },
    { name: "C#", cat: "tools", years: 1, level: 0.65 },
    { name: "Git", cat: "tools", years: 3, level: 0.85 },
    { name: "Docker", cat: "tools", years: 1, level: 0.55 },
    { name: "Firebase", cat: "tools", years: 2, level: 0.7 },
    { name: "Cloudflare", cat: "tools", years: 1, level: 0.55 },
    { name: "Vercel", cat: "tools", years: 2, level: 0.78 },
    { name: "Postman", cat: "tools", years: 2, level: 0.72 },
    { name: "Figma", cat: "tools", years: 2, level: 0.68 },
  ],

  categories: [
    { id: "all", label: "Everything" },
    { id: "frontend", label: "Frontend" },
    { id: "mobile", label: "Mobile" },
    { id: "backend", label: "Backend" },
    { id: "data", label: "Data" },
    { id: "tools", label: "Tools" },
  ],

  projects: [
    // roles: your part in each project, shown under the title and in the
    // showcase. One or more, e.g. ["Frontend Developer", "UI Designer"].
    // contribution: one sentence on what you personally did.
    // team: who it was built with.
    //
    // imageSize: the image's real [width, height], so its space is reserved while it loads.
    //
    // Optional, shown in the showcase only when present:
    //   images: ["/photos/a.png", "/photos/b.png"]   gallery (defaults to image)
    //   live: "https://…"                            live demo link
    //   implementation: ["…"]                        notable technical details
    //   challenges: ["…"]                            problems you solved
    //
    // Cover images, gallery images and project facts from chanraksa.com (team
    // projects built at CamCyber Digital Tech Team). No public link, so no "See project".
    {
      id: "mlmupc-hrm",
      title: "MLMUPC Human Resource Management System",
      year: "2026",
      roles: ["Full-Stack Developer"],
      summary:
        "A ministry-wide HR platform for the Ministry of Land Management, Urban Planning and Construction, taking civil-servant administration fully digital for nearly 3,000 officers.",
      features: [
        "Attendance with QR check-in and check-out",
        "Leave and request workflows",
        "Digital civil-servant records",
        "Web and mobile apps",
      ],
      contribution: "Worked full-stack on the system, delivering web, mobile and API work.",
      team: "CamCyber Digital Tech Team",
      tech: ["Angular", "NestJS", "Flutter", "PostgreSQL", "Redis", "Socket.IO", "Docker"],
      image: "/photos/mlmupc-hrm.jpg",
      imageSize: [1600, 1000],
      images: [
        "/photos/mlmupc-hrm.jpg",
        "/photos/mlmupc-hrm/1.jpg",
        "/photos/mlmupc-hrm/2.jpg",
        "/photos/mlmupc-hrm/3.jpg",
        "/photos/mlmupc-hrm/4.jpg",
        "/photos/mlmupc-hrm/5.jpg",
      ],
      hue: 220,
      tag: "HR · Government",
    },
    {
      id: "nis-hrm",
      title: "NIS Human Resource Management System",
      year: "2026",
      roles: ["Full-Stack Developer"],
      summary:
        "A government HR platform for the National Institute of Statistics, Ministry of Planning, with on-site face-scanner check-ins connected to the cloud for 500+ officers.",
      features: [
        "Attendance, leave and personnel records",
        "Face-scanner terminals paired with the cloud",
        "Real-time check-ins",
        "Web, mobile and scanner terminals",
      ],
      contribution: "Worked full-stack on the system, delivering web, mobile and API work.",
      team: "CamCyber Digital Tech Team",
      tech: ["Angular", "NestJS", "Flutter", "PostgreSQL", "Socket.IO", "Python", "Raspberry Pi"],
      image: "/photos/nis-hrm.jpg",
      imageSize: [1600, 1000],
      images: [
        "/photos/nis-hrm.jpg",
        "/photos/nis-hrm/store-1.jpg",
        "/photos/nis-hrm/store-2.jpg",
        "/photos/nis-hrm/store-3.jpg",
        "/photos/nis-hrm/2.jpg",
        "/photos/nis-hrm/3.jpg",
      ],
      hue: 265,
      tag: "HR · Government",
    },
    {
      id: "phumiyerng",
      title: "PhumiYerng",
      year: "2026",
      roles: ["Full-Stack Developer"],
      summary:
        "A community tourism and marketplace app for rural Cambodia, bringing 19 communities of LASED III, the World Bank-backed government land programme, onto one platform.",
      features: [
        "Community trips and homestays",
        "Farm-fresh products marketplace",
        "Every community on one platform",
        "Mobile and web",
      ],
      team: "CamCyber Digital Tech Team",
      tech: ["Flutter", "Angular", "NestJS", "PostgreSQL", "Redis", "Firebase", "Socket.IO"],
      image: "/photos/phumiyerng.jpg",
      imageSize: [1600, 1000],
      images: [
        "/photos/phumiyerng.jpg",
        "/photos/phumiyerng/km-1.jpg",
        "/photos/phumiyerng/km-2.jpg",
        "/photos/phumiyerng/km-3.jpg",
      ],
      hue: 145,
      tag: "Tourism · Marketplace",
    },
    {
      id: "modula-pos",
      title: "Modula POS",
      roles: ["Full-Stack Developer"],
      year: "2025",
      summary:
        "A pay-as-you-go point-of-sale platform with a distinctly modern UI and streamlined checkout flow.",
      detail:
        "Built to help small retailers run their shop without committing to heavy software contracts. Priced per transaction, not per seat.",
      contribution: "Led the frontend design system and built the checkout and inventory flows end-to-end.",
      features: [
        "Pay-as-you-go pricing model",
        "Intuitive sales and checkout flow",
        "Inventory and product management",
        "Unique, modern UI design",
      ],
      tech: ["Flutter", "TypeScript", "Express", "PostgreSQL"],
      href: "https://github.com/Zorng/ModulaFrontend.git",
      image: "/photos/modulapos.png",
      imageSize: [1919, 909],
      hue: 40,
      tag: "POS · SaaS",
      icon: "cart",
    },
    {
      id: "melodia",
      title: "Melodia",
      roles: ["Full-Stack Developer"],
      year: "2024",
      summary:
        "A Spotify-style dashboard clone with full playback, playlists, and a responsive player.",
      detail:
        "A MERN rebuild of Spotify's core listening experience.",
      contribution: "Built it end-to-end, with persistent playback across routes, playlist CRUD, and a mini-player that follows you around the app.",
      features: [
        "Music playback with player controls",
        "Playlist creation and management",
        "Spotify-like dashboard UI",
        "Full MERN stack implementation",
      ],
      tech: ["MongoDB", "Express", "React", "Node.js"],
      href: "https://github.com/R-Seyhak/Melodia-Spotify-clone-.git",
      image: "/photos/spotify-clone.png",
      imageSize: [1771, 887],
      hue: 250,
      tag: "Music · Web",
      icon: "music",
    },
    {
      id: "frostguard",
      title: "FrostGuard",
      roles: ["Gameplay Developer"],
      year: "2024",
      summary:
        "A 3D strategic tower defense game with wave-based enemies and upgradable towers.",
      detail:
        "Built in Unity.",
      contribution: "Designed the wave balancing curve and the tower upgrade tree; wrote the AI pathfinding and the economy loop.",
      features: [
        "3D strategic tower placement and upgrades",
        "Wave-based enemy system",
        "Immersive 3D environments",
        "Built with Unity and C#",
      ],
      tech: ["Unity", "C#"],
      href: "https://github.com/Ra-Fat/Frost-Guard.git",
      image: "/photos/Frostguard.png",
      imageSize: [1785, 844],
      hue: 200,
      tag: "Game · 3D",
      icon: "shield",
    },
  ],

  experience: [
    {
      id: "camcyber",
      type: "work",
      role: "Full-Stack Developer Intern",
      org: "CamCyber Digital Tech Team",
      location: "Phnom Penh, Cambodia",
      duration: "May 2026 — Present",
      year_start: 2026,
      year_end: 2026,
      description:
        "A startup building national-scale platforms for government ministries, from HR systems serving thousands of civil servants to nurse licensing and a World Bank-backed tourism app.",
      highlights: [
        "Full-stack on the HR projects, delivering web, mobile and API work",
        "MLMUPC and NIS HR systems and PhumiYerng, featured under Work",
      ],
    },
    {
      id: "cadt",
      type: "education",
      role: "B.Sc. Computer Science — Software Engineering",
      org: "Cambodia Academy of Digital Technology",
      location: "Phnom Penh, Cambodia",
      duration: "2023 — Present",
      year_start: 2023,
      year_end: 2026,
      description:
        "Studying Software Engineering with a strong focus on modern software development, cloud technologies, and data science.",
      highlights: [
        "Coursework: Web, Mobile, Cloud Computing, Data Science fundamentals",
        "Completed Capstone project",
      ],
    },
    {
      id: "stem-festival",
      type: "volunteer",
      role: "Transportation Assistance",
      org: "Annual STEM Festival",
      location: "Phnom Penh, Cambodia",
      duration: "2025",
      year_start: 2025,
      year_end: 2025,
      description:
        "Volunteered at the Annual STEM Festival, helping coordinate and support the logistics of the event.",
      highlights: ["Issued a certificate of appreciation"],
      certificate: true,
    },
  ],
};
