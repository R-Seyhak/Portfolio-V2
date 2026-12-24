import {
  SiHtml5, SiCss, SiJavascript, SiTypescript, SiReact,
  SiTailwindcss, SiDart, SiFlutter, SiNodedotjs, SiExpress, SiPython,
  SiMongodb, SiPostgresql, SiMysql, SiUnity, SiGit,
  SiDocker, SiFirebase, SiCloudflare, SiPostman, SiFigma,
  SiCplusplus, SiVercel, SiAngular, SiNestjs,
} from 'react-icons/si';
import { FaJava } from 'react-icons/fa';

const local = (src) => <img src={src} alt="" width={44} height={44} style={{ objectFit: 'contain' }} />;

/**
 * Every technology's logo, by its name in data.js. The 3D objects carry the same logos:
 * after changing one, run tools/blender/toolkit/draw_logos.mjs and rebuild the models.
 */
export const TOOL_ICONS = {
  'HTML':         <SiHtml5       size={44} color="#E44D26" />,
  'CSS':          <SiCss         size={44} color="#1572B6" />,
  'JavaScript':   <SiJavascript  size={44} color="#F7DF1E" />,
  'TypeScript':   <SiTypescript  size={44} color="#3178C6" />,
  'React':        <SiReact       size={44} color="#61DAFB" />,
  'Angular':      <SiAngular     size={44} color="#DD0031" />,
  'NestJS':       <SiNestjs      size={44} color="#E0234E" />,
  'Next.js':      local('/icons/next.svg'),
  'Tailwind CSS': <SiTailwindcss size={44} color="#06B6D4" />,
  'Dart':         <SiDart        size={44} color="#0175C2" />,
  'Flutter':      <SiFlutter     size={44} color="#02569B" />,
  'Node.js':      <SiNodedotjs   size={44} color="#339933" />,
  'Express':      <SiExpress     size={44} color="var(--c-ink)" />,
  'Python':       <SiPython      size={44} color="#3776AB" />,
  'Java':         <FaJava        size={44} color="#007396" />,
  'C++':          <SiCplusplus   size={44} color="#00599C" />,
  'C':            local('/icons/c-program-icon.svg'),
  'MongoDB':      <SiMongodb     size={44} color="#47A248" />,
  'PostgreSQL':   <SiPostgresql  size={44} color="#4169E1" />,
  'MySQL':        <SiMysql       size={44} color="#4479A1" />,
  'Unity':        <SiUnity       size={44} color="var(--c-ink)" />,
  'C#':           local('/icons/csharp.svg'),
  'Git':          <SiGit         size={44} color="#F05032" />,
  'Docker':       <SiDocker      size={44} color="#2496ED" />,
  'Firebase':     <SiFirebase    size={44} color="#FFCA28" />,
  'Cloudflare':   <SiCloudflare  size={44} color="#F38020" />,
  'Vercel':       <SiVercel      size={44} color="var(--c-ink)" />,
  'Postman':      <SiPostman     size={44} color="#FF6C37" />,
  'Figma':        <SiFigma       size={44} color="#F24E1E" />,
};
