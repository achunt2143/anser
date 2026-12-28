import { open, settle, tap, text } from '#kit/test/open.js';
import { rheaPhonePack } from '@duyojs/rhea/phone';
import { pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';

import '../views/App.js';

let phone: PretendPhone;
beforeEach(() => {
  phone = pretendPhone();
});
const start = async () => {
  open({ kind: 'Emergency.App' }, rheaPhonePack);
  await settle(60);
};

describe('Emergency call', () => {
  test('calls an emergency number, and says when it is none', async () => {
    await start();
    expect(screen.queryByRole('button', { name: /ICE Contacts/ })).toBe(null);
    for (const key of '1129') await tap(key);
    phone.answerCall = () => Object.assign(new Error(), { name: 'BadNumberError' });
    await tap('Call');
    await settle(20);
    expect(screen.getByRole('dialog', { name: 'Emergency calls only' }).textContent).toContain('1129 is not an emergency number.');
    await tap('OK');
    await tap('Delete');
    expect(text('.rhea-dialled')).toBe('112');
    phone.answerCall = () => new EventTarget();
    await tap('Call');
    await settle(20);
    expect(phone.dialled).toEqual(['1129', '112']);
    expect(text('.rhea-dialled')).toBe('');
  });

  test('offers the people for an emergency', async () => {
    phone.contacts.set('7', { id: '7', givenName: ['Ada'], name: ['Ada'], tel: [{ type: ['mobile'], value: '+1 555 01' }] } as never);
    phone.stores.set('ice_contacts', new Map([['ICE_CONTACTS', ['7', 'gone']]]));
    await start();
    await act(async () => void fireEvent.click(screen.getAllByText('ICE Contacts')[0]!));
    await settle(30);
    await tap('Ada, Mobile, +1 555 01');
    await settle(20);
    expect(phone.dialled).toEqual(['+155501']);
  });
});
