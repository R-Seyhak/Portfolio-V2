import { useMemo, useReducer } from 'react';
import { CATEGORIES, categoryOf } from './toolkit.data';
import type { CategoryId } from './toolkit.data';

/** Everything the section can be in the middle of, in one place. */
export interface ToolkitState {
  /** The open row, which is also the object the stage is heading for. */
  category: CategoryId;
  /** The chosen technology. It stays until another is chosen, or it is pressed again. */
  tool: string | null;
  /** The technology under the pointer or the keyboard's focus, for as long as it is there. */
  hover: string | null;
  /** The object on the stage. It trails `category` while the two change places. */
  shown: CategoryId;
  /** Whether that object has arrived, and its callout can point at it. */
  settled: boolean;
  /** Which application the phone shows. */
  preview: number;
}

type Action =
  | { type: 'open'; category: CategoryId }
  | { type: 'pick'; tool: string; keep?: boolean }
  | { type: 'hover'; tool: string | null }
  | { type: 'clear' }
  | { type: 'stage'; shown: CategoryId; settled: boolean }
  | { type: 'preview'; index: number };

const INITIAL: ToolkitState = {
  category: CATEGORIES[0].id,
  tool: null,
  hover: null,
  shown: CATEGORIES[0].id,
  settled: false,
  preview: 0,
};

function reduce(state: ToolkitState, action: Action): ToolkitState {
  switch (action.type) {
    case 'open':
      // Pressing the open row again goes back to the whole category.
      return { ...state, category: action.category, tool: null, hover: null };
    case 'pick': {
      const category = categoryOf(action.tool);
      if (!category) return state;
      const again = !action.keep && state.tool === action.tool;
      return { ...state, category, tool: again ? null : action.tool, hover: category === state.category ? state.hover : null };
    }
    case 'hover':
      return state.hover === action.tool ? state : { ...state, hover: action.tool };
    case 'clear':
      return state.tool === null ? state : { ...state, tool: null };
    case 'stage':
      return state.shown === action.shown && state.settled === action.settled
        ? state
        : { ...state, shown: action.shown, settled: action.settled };
    case 'preview':
      return { ...state, preview: action.index };
  }
}

export function useToolkit() {
  const [state, dispatch] = useReducer(reduce, INITIAL);
  const actions = useMemo(
    () => ({
      open: (category: CategoryId) => dispatch({ type: 'open', category }),
      /** `keep` chooses it even if it is chosen already, for links from elsewhere on the page. */
      pick: (tool: string, keep?: boolean) => dispatch({ type: 'pick', tool, keep }),
      hover: (tool: string | null) => dispatch({ type: 'hover', tool }),
      clear: () => dispatch({ type: 'clear' }),
      stage: (shown: CategoryId, settled: boolean) => dispatch({ type: 'stage', shown, settled }),
      preview: (index: number) => dispatch({ type: 'preview', index }),
    }),
    [],
  );
  return [state, actions] as const;
}

export type ToolkitActions = ReturnType<typeof useToolkit>[1];
