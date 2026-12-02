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

type Runtime = () => void;
type Chunk = [number[], object, (runtime: Runtime) => void];
interface Host {
  webpackChunkwhatsapp_web_client?: Chunk[];
  require?: () => object;
  __d?: () => void;
}

const code = transpileModule(
  readFileSync(path.join(__dirname, '../src/loader/index.ts'), 'utf8'),
  { compilerOptions: { module: ModuleKind.CommonJS } }
).outputText;

function inject(host: Host, page: Record<string, unknown> = {}) {
  const loader = {} as {
    injectLoader(): void;
    loaderType: string;
    moduleRequire?: Runtime;
    isInjected: boolean;
    isMetaLoginPage(): boolean;
    setLoggedIn(): void;
  };
  const microtasks: (() => void)[] = [];
  const injectedEvents: string[] = [];
  runInNewContext(code, {
    exports: loader,
    ...page,
    self: host,
    window: host,
    queueMicrotask: (fn: () => void) => microtasks.push(fn),
    setInterval: () => 0,
    setTimeout: () => 0,
    clearInterval: () => {},
    require(name: string) {
      switch (name) {
        case 'debug':
          return () => () => {};
        case '../eventEmitter':
          return {
            internalEv: {
              once() {},
              emit() {},
              waitFor: () => new Promise(() => {}),
              emitAsync: async (name: string) => injectedEvents.push(name),
            },
          };
        case './blacklist':
        case './lazyModules':
          return {};
        default:
          throw new Error('Unexpected dependency: ' + name);
      }
    },
  });
  loader.injectLoader();
  return { loader, microtasks, injectedEvents };
}

test('only a rendered native pairing QR marks the logged-out root', () => {
  const location = { origin: 'https://web.whatsapp.com', pathname: '/' };
  let canvas: { width: number; height: number } | null = null;
  const document = {
    querySelector: (selector: string) =>
      selector === '[data-ref] canvas, canvas[data-ref]' ? canvas : null,
  };
  const { loader } = inject(
    { __d: () => {}, require: () => ({ modulesMap: {} }) },
    { location, document }
  );
  expect(loader.isMetaLoginPage()).toBe(false);
  canvas = { width: 192, height: 0 };
  expect(loader.isMetaLoginPage()).toBe(false);
  canvas.height = 192;
  expect(loader.isMetaLoginPage()).toBe(true);
  location.origin = 'https://example.invalid';
  expect(loader.isMetaLoginPage()).toBe(false);
  location.origin = 'https://web.whatsapp.com';
  location.pathname = '/login';
  expect(loader.isMetaLoginPage()).toBe(true);
  loader.setLoggedIn();
  expect(loader.isMetaLoginPage()).toBe(false);
});

test('cold Webpack publishes the queue the host later consumes', () => {
  const host: Host = {};
  const { loader, microtasks, injectedEvents } = inject(host);
  const queue = host.webpackChunkwhatsapp_web_client;
  expect(Array.isArray(queue)).toBe(true);
  const descriptor = Object.getOwnPropertyDescriptor(
    host,
    'webpackChunkwhatsapp_web_client'
  );
  expect(descriptor?.writable).toBe(true);
  expect(descriptor?.configurable).toBe(true);
  const runtime = () => {};
  queue![0][2](runtime);
  // Meta initialization can arrive before the deferred Webpack work runs.
  host.require = () => ({ modulesMap: {} });
  host.__d = () => {};
  microtasks.forEach((fn) => fn());
  expect(loader.loaderType).toBe('webpack');
  expect(loader.moduleRequire).toBe(runtime);
  expect(injectedEvents).toEqual(['loader.injected']);
});

test('a queued Webpack callback leaves an already selected Meta loader intact', () => {
  const queue: Chunk[] = [];
  const host: Host = {};
  Object.defineProperty(host, 'webpackChunkwhatsapp_web_client', {
    value: queue,
    writable: false,
  });
  const { loader, microtasks, injectedEvents } = inject(host);
  expect(host.webpackChunkwhatsapp_web_client).toBe(queue);
  host.require = () => ({ modulesMap: {} });
  host.__d = () => {};
  expect(loader.loaderType).toBe('meta');
  const metaRuntime = loader.moduleRequire;
  queue[0][2](() => {});
  microtasks.forEach((fn) => fn());
  expect(loader.loaderType).toBe('meta');
  expect(loader.moduleRequire).toBe(metaRuntime);
  expect(injectedEvents).toEqual([]);
});

test('an existing Meta loader takes precedence over buffered Webpack chunks', () => {
  const queue: Chunk[] = [[[1], {}, () => {}]];
  const host: Host = {
    __d: () => {},
    require: () => ({ modulesMap: {} }),
    webpackChunkwhatsapp_web_client: queue,
  };
  const { loader } = inject(host);
  expect(loader.loaderType).toBe('meta');
  expect(queue).toHaveLength(1);
});
