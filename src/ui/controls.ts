import { textbookParadoxRange } from '../sim';
import { int, mins, plain } from './format';
import { LIMITS, optimalToll, roadsOf, type AppState } from './state';

interface FieldBase {
  id: string;
  label: string;
  hint?: (state: AppState) => string;
  disabled?: (state: AppState) => boolean;
}

interface RangeField extends FieldBase {
  type: 'range';
  key: keyof typeof LIMITS;
  step: number;
  format: (value: number, state: AppState) => string;
}

interface SelectField extends FieldBase {
  type: 'select';
  options: Array<[value: string, label: string]>;
  get: (state: AppState) => string;
  set: (state: AppState, value: string) => void;
}

type Field = RangeField | SelectField;

interface Group {
  legend: string;
  note?: string;
  fields: Field[];
}

const minutes = (value: number) => `${plain(value)} min`;
const per100 = (value: number) => (value === 0 ? 'none' : `+${plain(value)} min`);

const GROUPS: Group[] = [
  {
    legend: 'Traffic',
    fields: [
      {
        type: 'range',
        id: 'drivers',
        key: 'drivers',
        label: 'Drivers',
        step: 100,
        format: (v) => int(v),
        hint: (s) => {
          const range = textbookParadoxRange(roadsOf(s));
          if (!range) return '';
          return `On these roads the shortcut hurts between ${int(range.from)} and ${int(range.to)} drivers.`;
        },
      },
    ],
  },
  {
    legend: 'Narrow roads',
    note: 'Start–A and B–End. They slow down as they fill.',
    fields: [
      {
        type: 'range',
        id: 'narrow-per100',
        key: 'narrowPer100',
        label: 'Per 100 drivers',
        step: 0.1,
        format: (v) => `+${plain(v)} min`,
      },
      {
        type: 'range',
        id: 'narrow-free',
        key: 'narrowFree',
        label: 'When empty',
        step: 1,
        format: minutes,
      },
    ],
  },
  {
    legend: 'Wide roads',
    note: 'A–End and Start–B. Long, with room for everyone.',
    fields: [
      {
        type: 'range',
        id: 'wide-free',
        key: 'wideFree',
        label: 'When empty',
        step: 1,
        format: minutes,
      },
      {
        type: 'range',
        id: 'wide-per100',
        key: 'widePer100',
        label: 'Per 100 drivers',
        step: 0.05,
        format: per100,
      },
    ],
  },
  {
    legend: 'Shortcut',
    note: 'A–B, in the second and third network.',
    fields: [
      {
        type: 'range',
        id: 'shortcut-free',
        key: 'shortcutFree',
        label: 'When empty',
        step: 1,
        format: minutes,
      },
      {
        type: 'range',
        id: 'shortcut-per100',
        key: 'shortcutPer100',
        label: 'Per 100 drivers',
        step: 0.05,
        format: per100,
      },
      {
        type: 'range',
        id: 'open-day',
        key: 'openDay',
        label: 'Opens on day',
        step: 1,
        format: (v) => int(v),
      },
      {
        type: 'range',
        id: 'toll',
        key: 'toll',
        label: 'Toll, third network',
        step: 0.5,
        format: (v) => (v === 0 ? 'none' : `${plain(v)} min`),
        hint: (s) => {
          const best = optimalToll(s);
          if (best.toll === 0)
            return 'Worth this many minutes to a driver. No toll would improve on a free shortcut here.';
          return `Worth this many minutes to a driver. Travel time is lowest at ${plain(best.toll, 1)} min (${mins(best.mean)} min per trip).`;
        },
      },
    ],
  },
  {
    legend: 'Drivers’ habits',
    fields: [
      {
        type: 'select',
        id: 'rule',
        label: 'A driver who reconsiders',
        options: [
          ['logit', 'mostly takes yesterday’s fastest route'],
          ['best', 'always takes yesterday’s fastest route'],
        ],
        get: (s) => s.rule,
        set: (s, v) => (s.rule = v === 'best' ? 'best' : 'logit'),
      },
      {
        type: 'range',
        id: 'noise',
        key: 'noise',
        label: 'Noise in the choice',
        step: 0.1,
        format: minutes,
        disabled: (s) => s.rule === 'best',
        hint: (s) =>
          s.rule === 'best'
            ? 'Not used: the fastest route always wins.'
            : 'A route this much slower is picked e ≈ 2.7 times less often.',
      },
      {
        type: 'range',
        id: 'reconsider',
        key: 'reconsider',
        label: 'Reconsider each day',
        step: 1,
        format: (v) => `${int(v)}%`,
      },
      {
        type: 'range',
        id: 'coordinated',
        key: 'coordinated',
        label: 'Coordinated drivers',
        step: 5,
        format: (v) => `${int(v)}%`,
        hint: () => 'They follow an app that counts the delay they cause to others as their own.',
      },
    ],
  },
  {
    legend: 'Run',
    fields: [
      {
        type: 'range',
        id: 'days',
        key: 'days',
        label: 'Days',
        step: 10,
        format: (v) => int(v),
      },
    ],
  },
];

export interface Controls {
  /** Brings every control in line with the state. */
  sync(): void;
}

export function buildControls(
  form: HTMLFormElement,
  getState: () => AppState,
  onChange: () => void,
): Controls {
  const updaters: Array<() => void> = [];

  for (const group of GROUPS) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = group.legend;
    fieldset.append(legend);
    if (group.note) {
      const note = document.createElement('p');
      note.className = 'hint group-note';
      note.textContent = group.note;
      fieldset.append(note);
    }

    for (const field of group.fields) {
      const wrap = document.createElement('div');
      wrap.className = 'field';
      const label = document.createElement('label');
      label.htmlFor = `f-${field.id}`;
      label.textContent = field.label;
      const hint = document.createElement('p');
      hint.className = 'hint';
      const refreshHint = () => {
        hint.textContent = field.hint?.(getState()) ?? '';
        hint.hidden = hint.textContent === '';
      };

      if (field.type === 'range') {
        const numbers = () => getState() as unknown as Record<string, number>;
        const output = document.createElement('output');
        output.htmlFor.add(`f-${field.id}`);
        const input = document.createElement('input');
        input.type = 'range';
        input.id = `f-${field.id}`;
        input.min = String(LIMITS[field.key][0]);
        input.max = String(LIMITS[field.key][1]);
        input.step = String(field.step);
        input.addEventListener('input', () => {
          numbers()[field.key] = Number(input.value);
          onChange();
        });
        wrap.append(label, output, input, hint);
        updaters.push(() => {
          const state = getState();
          const value = numbers()[field.key];
          input.value = String(value);
          input.disabled = field.disabled?.(state) ?? false;
          const text = field.format(value, state);
          output.textContent = text;
          input.setAttribute('aria-valuetext', text);
          refreshHint();
        });
      } else {
        const select = document.createElement('select');
        select.id = `f-${field.id}`;
        for (const [value, text] of field.options) select.add(new Option(text, value));
        select.addEventListener('change', () => {
          field.set(getState(), select.value);
          onChange();
        });
        wrap.classList.add('field-select');
        wrap.append(label, select, hint);
        updaters.push(() => {
          select.value = field.get(getState());
          refreshHint();
        });
      }
      fieldset.append(wrap);
    }
    form.append(fieldset);
  }

  const sync = () => updaters.forEach((update) => update());
  sync();
  return { sync };
}
