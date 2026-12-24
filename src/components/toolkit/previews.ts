import { PORTFOLIO } from '../../data.js';

/**
 * Whole application screens, cut from the pictures each project already shows. The Blender
 * build makes them (tools/blender/toolkit/phone.py). Both projects list Flutter.
 */
const SCREENS = [
  { file: 'phumiyerng-home', project: 'phumiyerng', screen: 'Home' },
  { file: 'phumiyerng-trips', project: 'phumiyerng', screen: 'Trips' },
  { file: 'phumiyerng-product', project: 'phumiyerng', screen: 'Farm products' },
  { file: 'nis-hrm-services', project: 'nis-hrm', screen: 'Officer services' },
  { file: 'nis-hrm-reports', project: 'nis-hrm', screen: 'Attendance report' },
] as const;

export const PREVIEWS = SCREENS.map(({ file, project, screen }) => ({
  src: `/toolkit/previews/${file}.webp`,
  project,
  screen,
  title: PORTFOLIO.projects.find(({ id }) => id === project)?.title.replace(' Human Resource Management System', ' HRM') ?? '',
}));
