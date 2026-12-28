import { kind, type Component } from '@duyojs/duyo';

/** Rows and buttons that know what they stand for (`data`), for a handler that serves several of them. */
for (const name of ['Item', 'Button', 'RoundButton', 'HeaderButton', 'Checkbox', 'Switch'] as const) kind({ name: `Kit.${name}`, kind: `rhea.${name}`, published: { data: null } });

export const dataOf = <T>(sender: Component): T => sender['data'] as T;
