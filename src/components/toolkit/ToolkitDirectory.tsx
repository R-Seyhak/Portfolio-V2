'use client';

import { memo } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent } from 'react';
import { openProjects } from '../projectLinks';
import { TOOL_ICONS } from './toolIcons.jsx';
import { CATEGORIES } from './toolkit.data';
import type { Category, CategoryId, Tool } from './toolkit.data';
import type { ToolkitActions } from './useToolkit';

const icons = TOOL_ICONS as Record<string, JSX.Element>;
const pad = (value: number) => String(value).padStart(2, '0');

export const rowId = (id: CategoryId) => `toolkit-${id}`;
const panelId = (id: CategoryId) => `toolkit-${id}-tools`;

const ArrowRight = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 12h15M13 6l6 6-6 6" />
  </svg>
);

/** What the chosen technology is for and where it was used, or else what the category is about. */
function Detail({ category, tool }: { category: Category; tool: Tool | null }) {
  return (
    <div className="tk-detail" aria-live="polite">
      <div className="tk-detail-body" key={tool?.name ?? category.id}>
        <p className="tk-about">{tool ? tool.about : category.about}</p>
        {tool && tool.projects.length > 0 && (
          <p className="tk-used">
            <span className="tk-used-label">Used in</span>
            {tool.projects.map((project) => (
              <a key={project.id} className="tk-project" href="#projects" onClick={(event) => openProjects(event, project.id)}>
                {project.title}
                <ArrowRight />
              </a>
            ))}
          </p>
        )}
      </div>
    </div>
  );
}

export const ToolkitPanel = memo(function ToolkitPanel({
  category,
  open,
  tool,
  actions,
}: {
  category: Category;
  open: boolean;
  tool: string | null;
  actions: ToolkitActions;
}) {
  const chosen = category.tools.find((item) => item.name === tool) ?? null;
  const leaveHover = (event: FocusEvent<HTMLUListElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) actions.hover(null);
  };
  return (
    <div className="tk-panel" id={panelId(category.id)} role="region" aria-labelledby={rowId(category.id)} data-open={open || undefined}>
      <div className="tk-panel-inner">
        <div className="tk-panel-room">
          <ul className="tk-tools" onPointerLeave={() => actions.hover(null)} onBlur={leaveHover}>
            {category.tools.map((item, index) => (
              <li key={item.name} style={{ '--i': index } as CSSProperties}>
                <button
                  type="button"
                  className="tk-tool"
                  data-tool={item.name}
                  aria-pressed={item.name === tool}
                  onClick={() => actions.pick(item.name)}
                  onPointerEnter={(event) => event.pointerType === 'mouse' && actions.hover(item.name)}
                  onFocus={(event) => event.currentTarget.matches(':focus-visible') && actions.hover(item.name)}
                >
                  <span className="tk-logo" aria-hidden="true">{icons[item.name]}</span>
                  <span className="tk-tool-name">{item.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <Detail category={category} tool={chosen} />
        </div>
      </div>
    </div>
  );
});

const MOVES: Record<string, (index: number, last: number) => number> = {
  ArrowDown: (index, last) => Math.min(index + 1, last),
  ArrowUp: (index) => Math.max(index - 1, 0),
  Home: () => 0,
  End: (_, last) => last,
};

/** The five numbered rows. `inline` keeps each list inside its own row, for screens with room beside it. */
export const ToolkitRows = memo(function ToolkitRows({
  open,
  tool,
  inline,
  actions,
  onApproach,
}: {
  open: CategoryId;
  tool: string | null;
  inline: boolean;
  actions: ToolkitActions;
  /** The pointer or the focus has reached a row, so its object is likely to be needed next. */
  onApproach: (id: CategoryId) => void;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const move = MOVES[event.key];
    if (!move || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    document.getElementById(rowId(CATEGORIES[move(index, CATEGORIES.length - 1)].id))?.focus();
  };
  return (
    <>
      {CATEGORIES.map((category, index) => {
        const active = category.id === open;
        return (
          <div className="tk-row" key={category.id} data-open={active || undefined} style={{ '--i': index } as CSSProperties}>
            <h3 className="tk-heading">
              <button
                type="button"
                id={rowId(category.id)}
                className="tk-open"
                aria-expanded={active}
                aria-controls={panelId(category.id)}
                onClick={() => actions.open(category.id)}
                onPointerEnter={() => onApproach(category.id)}
                onFocus={() => onApproach(category.id)}
                onKeyDown={(event) => onKeyDown(event, index)}
              >
                <span className="tk-number" aria-hidden="true">{pad(index + 1)}</span>
                <span className="tk-name">{category.label}</span>
                <span className="tk-count">
                  <span aria-hidden="true">{pad(category.tools.length)}</span>
                  <span className="sr-only">{category.tools.length} technologies</span>
                </span>
                <span className="tk-sign" aria-hidden="true" />
              </button>
            </h3>
            {inline && <ToolkitPanel category={category} open={active} tool={active ? tool : null} actions={actions} />}
          </div>
        );
      })}
    </>
  );
});
