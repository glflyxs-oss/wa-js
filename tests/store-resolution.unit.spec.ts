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

function loadSource(
  file: string,
  dependencies: Record<string, unknown>
): Record<string, any> {
  const exports = {};
  const source = readFileSync(
    path.join(__dirname, '../src/whatsapp', file),
    'utf8'
  );
  runInNewContext(
    transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      console: { error: () => {} },
      require(name: string) {
        if (name in dependencies) return dependencies[name];
        throw new Error('Unexpected dependency: ' + name);
      },
    }
  );
  return exports;
}

test('skips a store scan until the collection constructor is available', () => {
  class MsgCollection {}
  const nativeStore = new MsgCollection();
  const modules = {
    wrong: { default: {} },
    correct: { MsgCollection: nativeStore },
  };
  let collectionAvailable = false;
  let collectionReads = 0;
  let scans = 0;
  const exportModule = loadSource('exportModule.ts', {
    debug: () => () => {},
    '../chat/functions/setChatList': {},
    '../gtag': { trackException: () => {} },
    '../loader/blacklist': { IGNORE_FAIL_MODULES: new Set() },
    '../util': {},
    '../loader': {
      searchId(condition: (module: unknown, id: string) => boolean) {
        scans++;
        return (
          Object.entries(modules).find(([id, module]) =>
            condition(module, id)
          )?.[0] ?? null
        );
      },
      loadModule(id: keyof typeof modules) {
        return modules[id];
      },
    },
  });
  const stores = loadSource('stores.ts', {
    './exportModule': exportModule,
    './collections': {
      get MsgCollection() {
        collectionReads++;
        return collectionAvailable ? MsgCollection : undefined;
      },
    },
  });

  expect(stores.MsgStore).toBeUndefined();
  expect(collectionReads).toBe(1);
  expect(scans).toBe(0);

  collectionAvailable = true;
  expect(stores.MsgStore).toBe(nativeStore);
  expect(stores.MsgStore).toBe(nativeStore);
  expect(scans).toBe(1);
});
