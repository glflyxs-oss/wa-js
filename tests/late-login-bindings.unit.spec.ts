/*!
 * Copyright 2026 WPPConnect Team
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { expect, test } from '@playwright/test';
import { EventEmitter2 } from 'eventemitter2';
import { readFileSync } from 'fs';
import * as path from 'path';
import { ModuleKind, transpileModule } from 'typescript';
import { runInNewContext } from 'vm';

function loadForkSource(
  file: string,
  dependencies: Record<string, unknown>,
  scheduled: Array<() => void>
) {
  const exports = {};
  const source = readFileSync(path.join(__dirname, '../src', file), 'utf8');
  runInNewContext(
    transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      queueMicrotask,
      setTimeout: (callback: () => void) => scheduled.push(callback),
      require(name: string) {
        if (name in dependencies) return dependencies[name];
        throw new Error('Unexpected dependency: ' + name);
      },
    }
  );
  return exports;
}

function fixture() {
  const ev = new EventEmitter2();
  const injected: Array<() => void> = [];
  const fullReady: Array<() => void> = [];
  const loggedIn: Array<() => void> = [];
  const scheduled: Array<() => void> = [];
  const loader = {
    onInjected: (callback: () => void) => injected.push(callback),
    onFullReady: (callback: () => void) => fullReady.push(callback),
    onLoggedIn: (callback: () => void) => loggedIn.push(callback),
  };
  return {
    ev,
    loader,
    injected,
    fullReady,
    loggedIn,
    scheduled,
    flush: () => scheduled.splice(0).forEach((callback) => callback()),
  };
}

test('a late Socket forwards authorization after logout without duplicate listeners', async () => {
  const h = fixture();
  let authenticated = true;
  let socket: (EventEmitter2 & { state: string; logout(): void }) | undefined =
    undefined;
  const cmd = new EventEmitter2();
  const whatsapp = {
    Cmd: cmd,
    get Socket() {
      return socket;
    },
  };
  const dependencies = {
    '../../eventEmitter': { internalEv: h.ev },
    '../../loader': h.loader,
    '../../whatsapp': whatsapp,
    '../../whatsapp/enums/SOCKET_STATE': {
      SOCKET_STATE: { UNPAIRED: 'unpaired', UNPAIRED_IDLE: 'idle' },
    },
    '..': { isAuthenticated: () => authenticated },
  };
  loadForkSource(
    'conn/events/registerSocketEvents.ts',
    dependencies,
    h.scheduled
  );
  loadForkSource(
    'conn/events/registerLogoutEvent.ts',
    dependencies,
    h.scheduled
  );
  const api = loadForkSource(
    'conn/functions/logout.ts',
    dependencies,
    h.scheduled
  ) as { logout(): Promise<boolean> };
  expect(() => h.injected.forEach((callback) => callback())).not.toThrow();
  socket = Object.assign(new EventEmitter2(), {
    state: 'connected',
    logout: () =>
      queueMicrotask(() => {
        authenticated = false;
        cmd.emit('logout');
        socket!.state = 'idle';
        socket!.emit('change:state');
      }),
  });
  h.ev.emit('conn.main_loaded');
  h.flush();
  h.ev.emit('conn.main_loaded');
  h.flush();
  const events: string[] = [];
  h.ev.on('conn.logout', () => events.push('logout'));
  h.ev.on('conn.require_auth', () => events.push('auth'));
  expect(await api.logout()).toBe(true);
  expect(events).toEqual(['logout', 'auth']);
  expect(socket.listenerCount('change:state')).toBe(1);
});

test('late MsgStore binds messages, revocations, and receipts once', async () => {
  const h = fixture();
  let store:
    | (EventEmitter2 & {
        processMultipleMessages: (...args: any[]) => Promise<unknown>;
      })
    | undefined = undefined;
  const wa = {
    get MsgStore() {
      return store;
    },
    MsgModel: class {},
    MsgKey: class {
      constructor(readonly data: unknown) {}
    },
    UserPrefs: {
      getMaybeMePnUser: () => undefined,
      getMaybeMeLidUser: () => undefined,
    },
  };
  const nativeReceipt = () => 'native receipt';
  const wrappers: Array<
    (fn: typeof nativeReceipt, receipt: unknown) => unknown
  > = [];
  for (const file of [
    'registerNewMessageEvent',
    'registerRevokeMessageEvent',
    'registerAckMessageEvent',
  ]) {
    loadForkSource(
      'chat/events/' + file + '.ts',
      {
        '../../eventEmitter': { internalEv: h.ev },
        '../../loader': h.loader,
        '../../whatsapp': wa,
        '../../whatsapp/exportModule': {
          wrapModuleFunction: (
            _original: unknown,
            wrapper: (typeof wrappers)[number]
          ) => wrappers.push(wrapper),
        },
        '../../whatsapp/functions': {
          handleChatSimpleReceipt: nativeReceipt,
          handleGroupSimpleReceipt: nativeReceipt,
          handleStatusSimpleReceipt: nativeReceipt,
        },
        '../functions/getQuotedMsgKey': {},
      },
      h.scheduled
    );
  }
  expect(() => h.injected.forEach((callback) => callback())).not.toThrow();
  expect(() => h.fullReady.forEach((callback) => callback())).not.toThrow();
  expect(h.loggedIn).toHaveLength(2);
  expect(() => h.loggedIn.forEach((callback) => callback())).not.toThrow();
  store = Object.assign(new EventEmitter2(), {
    async processMultipleMessages(this: unknown) {
      expect(this).toBe(store);
      return 'native store';
    },
  });
  h.ev.emit('conn.main_loaded');
  h.flush();
  h.ev.emit('conn.main_loaded');
  h.flush();
  h.fullReady.forEach((callback) => callback());
  expect(store.listenerCount('add')).toBe(1);
  expect(store.listenerCount('change:ack')).toBe(1);
  expect(wrappers).toHaveLength(3);

  let messages = 0;
  let revocations = 0;
  const acks: number[] = [];
  h.ev.on('chat.new_message', () => messages++);
  h.ev.on('chat.msg_revoke', () => revocations++);
  h.ev.on('chat.msg_ack_change', ({ ack }) => acks.push(ack));
  store.emit('add', { isNewMsg: true, type: 'chat' });
  store.emit('change:ack', { ack: 1, id: 'test', to: 'recipient' });
  expect(
    wrappers[0](nativeReceipt, {
      ack: 2,
      from: 'recipient',
      externalIds: ['test'],
    })
  ).toBe('native receipt');
  expect(
    await store.processMultipleMessages('recipient', [
      { isNewMsg: true, type: 'protocol', subtype: 'revoke' },
    ])
  ).toBe('native store');
  expect(messages).toBe(1);
  expect(revocations).toBe(1);
  expect(acks).toEqual([1, 2]);
});

test('defers the device name lookup on a modern login page until needed', () => {
  const h = fixture();
  let searches = 0;
  const info = { os: 'original' };
  const loader = {
    ...h.loader,
    isMetaLoginPage: () => true,
    moduleRequire: () => ({}),
    search() {
      searches++;
      return { default: { info: () => info, hardRefresh: () => {} } };
    },
  };
  const api = loadForkSource(
    'deviceName.ts',
    {
      './config': { config: { deviceName: 'Android' } },
      './eventEmitter': { internalEv: h.ev },
      './loader': loader,
    },
    h.scheduled
  ) as { prepareDeviceName(): void };
  h.injected.forEach((callback) => callback());
  expect(searches).toBe(0);
  api.prepareDeviceName();
  expect(info.os).toBe('Android');
  h.ev.emit('conn.main_loaded');
  h.flush();
  expect(searches).toBe(1);
});

test('a failed optional device info lookup does not fail pairing preparation', () => {
  const h = fixture();
  const loader = {
    ...h.loader,
    isMetaLoginPage: () => true,
    moduleRequire: () => ({}),
    search() {
      throw new Error('fixture lookup failure');
    },
  };
  const api = loadForkSource(
    'deviceName.ts',
    {
      './config': { config: { deviceName: 'Android' } },
      './eventEmitter': { internalEv: h.ev },
      './loader': loader,
    },
    h.scheduled
  ) as { prepareDeviceName(): void };
  h.injected.forEach((callback) => callback());
  expect(api.prepareDeviceName).not.toThrow();
});
