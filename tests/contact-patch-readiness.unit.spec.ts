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
import { EventEmitter2 } from 'eventemitter2';
import { readFileSync } from 'fs';
import * as path from 'path';
import { ModuleKind, transpileModule } from 'typescript';
import { runInNewContext } from 'vm';

function contactPatchFixture() {
  class Contact {
    constructor(readonly name: string) {}

    get notifyName() {
      return 'native';
    }
  }

  let contactModel: typeof Contact | undefined;
  let helperReads = 0;
  const events = new EventEmitter2();
  const injected: Array<() => void> = [];
  const scheduled: Array<() => void> = [];
  const source = readFileSync(
    path.join(__dirname, '../src/contact/patch.ts'),
    'utf8'
  );

  runInNewContext(
    transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS },
    }).outputText,
    {
      exports: {},
      setTimeout: (callback: () => void) => scheduled.push(callback),
      require(name: string) {
        if (name === '../eventEmitter') return { internalEv: events };
        if (name === '../loader') {
          return {
            onInjected: (callback: () => void) => injected.push(callback),
          };
        }
        if (name === '../whatsapp') {
          return {
            get ContactModel() {
              return contactModel;
            },
            functions: {
              get getIsMyContact() {
                helperReads++;
                return (contact: Contact) => contact.name === 'test';
              },
              getNotifyName: () => 'fallback',
            },
          };
        }
        throw new Error('Unexpected dependency: ' + name);
      },
    }
  );

  return {
    arrive: () => {
      contactModel = Contact;
    },
    inject: () => injected[0](),
    loadMain: () => events.emit('conn.main_loaded'),
    runScheduled: () => scheduled.splice(0).forEach((callback) => callback()),
    reads: () => helperReads,
    contact: () => new Contact('test') as Contact & { isMyContact?: boolean },
  };
}

test('leaves contact helpers untouched until the missing model is loaded', () => {
  const fixture = contactPatchFixture();
  fixture.inject();
  expect(fixture.reads()).toBe(0);
  expect(fixture.contact().isMyContact).toBeUndefined();

  fixture.arrive();
  fixture.loadMain();
  fixture.runScheduled();
  expect(fixture.contact().isMyContact).toBe(true);
  expect(fixture.contact().notifyName).toBe('native');

  fixture.loadMain();
  fixture.runScheduled();
  expect(fixture.reads()).toBe(1);
});

test('patches before main-loaded when the model is already available', () => {
  const fixture = contactPatchFixture();
  fixture.arrive();
  fixture.inject();
  expect(fixture.contact().isMyContact).toBe(true);

  fixture.loadMain();
  fixture.runScheduled();
  expect(fixture.reads()).toBe(1);
});
