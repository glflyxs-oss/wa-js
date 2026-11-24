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

import { config } from './config';
import { internalEv } from './eventEmitter';
import * as loader from './loader';

let pending = false;

loader.onInjected(() => {
  if (!config.deviceName) return;

  // New login documents expose separate browser APIs and may not have
  // the legacy browser object until the main interface loads.
  if (
    loader.isMetaLoginPage() &&
    loader.moduleRequire('WAWebBrowserInfo') &&
    loader.moduleRequire('WAWebBrowserApi')
  ) {
    pending = true;
    internalEv.once('conn.main_loaded', () => setTimeout(prepareDeviceName, 0));
    return;
  }
  applyDeviceName();
});

export function prepareDeviceName(): void {
  if (!pending) return;
  pending = false;
  try {
    applyDeviceName();
  } catch {
    // The optional display name must not prevent a pairing request.
  }
}

function applyDeviceName(): void {
  const module = loader.search(
    (m) => m?.default?.info && m.default.hardRefresh
  );
  if (!module) return;

  const info = module.default.info();
  info.os = config.deviceName;
  info.version = undefined;
  info.name = undefined;
  info.ua = undefined;
  module.default.info = () => info;
}
