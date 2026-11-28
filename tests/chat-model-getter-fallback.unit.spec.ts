/*!
 * Copyright 2021 WPPConnect Team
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
import { readFileSync } from 'fs';
import * as path from 'path';
import { ModuleKind, transpileModule } from 'typescript';
import { runInNewContext } from 'vm';

function load(relative: string, dependencies: Record<string, unknown>) {
  const exports: Record<string, any> = {};
  const source = readFileSync(
    path.resolve(__dirname, '../src', relative),
    'utf8'
  );
  runInNewContext(
    transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      setTimeout: (fn: () => void) => fn(),
      require(id: string) {
        if (id in dependencies) return dependencies[id];
        throw new Error('Unexpected dependency: ' + id);
      },
    }
  );
  return exports;
}

function patch(
  model: { prototype: object },
  native: Record<string, unknown> = {}
) {
  const modules: Record<string, Record<string, unknown>> = { native };
  const registered: Array<() => void> = [];
  const loader = {
    isMetaLoginPage: () => false,
    onFullReady: (fn: () => void) => registered.push(fn),
    searchId: (predicate: (m: Record<string, unknown>) => boolean) =>
      Object.keys(modules).find((id) => predicate(modules[id])),
    loadModule: (id: string) => modules[id],
    injectFallbackModule: (id: string, fallback: Record<string, unknown>) => {
      modules['fallback_' + id] = fallback;
    },
  };
  const binding = load('whatsapp/exportModule.ts', {
    debug: () => () => {},
    '../loader': loader,
    '../loader/blacklist': { IGNORE_FAIL_MODULES: new Set() },
    '../gtag': { trackException: () => {} },
    '../util': {},
    '../chat/functions/setChatList': {},
  });
  const functions = load('whatsapp/functions/getShouldAppearInList.ts', {
    '../../loader': loader,
    '../exportModule': binding,
  });
  load('chat/patch.ts', {
    '../loader': loader,
    '../eventEmitter': { internalEv: { once: () => {} } },
    '../whatsapp': { ChatModel: model, functions },
    '../whatsapp/functions': functions,
    '../whatsapp/exportModule': { ...binding, wrapModuleFunction: () => {} },
    '../whatsapp/legacyLidMigration': { guardLegacyLidMigration: () => {} },
    './functions/forceMediaUploadMainThread': {},
  });
  for (const run of registered) run();
  return functions;
}

const fields = [
  ['shouldAppearInList', 'getShouldAppearInList'],
  ['previewMessage', 'getPreviewMessage'],
  ['showChangeNumberNotification', 'getShowChangeNumberNotification'],
  ['hasUnread', 'getHasUnread'],
] as const;

test('legacy fallback getters retain missing and instance-owned chat values', () => {
  class Chat {}
  const functions = patch(Chat);
  const chat = new Chat() as Record<string, unknown>;
  for (const [property, name] of fields) {
    expect(chat[property]).toBeUndefined();
    expect(functions[name](chat)).toBeUndefined();
    const value = property === 'previewMessage' ? ['hello'] : false;
    chat[property] = value;
    expect(functions[name](chat)).toBe(value);
  }
});

test('native helpers still back shims and inherited native properties are preserved', () => {
  const previews = ['native'];
  let reads = 0;
  class NativeBase {
    get previewMessage() {
      reads++;
      return previews;
    }
  }
  class Chat extends NativeBase {}
  const native = Object.fromEntries(
    [...fields.map(([, name]) => name), 'getShouldShowUnreadDivider'].map(
      (name) => [name, (chat: unknown) => chat instanceof Chat]
    )
  );
  patch(Chat, native);
  expect(reads).toBe(0);
  const chat = new Chat() as Chat & Record<string, unknown>;
  expect(chat.previewMessage).toBe(previews);
  expect(reads).toBe(1);
  for (const [property] of fields) {
    if (property !== 'previewMessage') expect(chat[property]).toBe(true);
  }
});
