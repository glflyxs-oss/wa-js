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

import { internalEv } from '../../eventEmitter';
import * as loader from '../../loader';
import { Cmd } from '../../whatsapp';
import { isAuthenticated } from '..';

loader.onInjected(register);

function register() {
  let isAuth: boolean;
  const notifyAuthenticated = () => {
    internalEv.emit('conn.authenticated');
    loader.setLoggedIn();
  };
  try {
    isAuth = isAuthenticated();
  } catch (error) {
    // 登录页可能尚未发布认证模块，由真正的主界面事件唤醒会话模块。
    if (loader.isMetaLoginPage()) {
      internalEv.once('conn.main_loaded', notifyAuthenticated);
      return;
    }
    // Unknown state outside the login page: preserve the compatibility fallback.
    loader.setLoggedIn();
    throw error;
  }

  // On the QR screen only the basic modules load; the logged-in ones wait
  // until the QR code is scanned
  if (isAuth) {
    loader.setLoggedIn();
  }

  const trigger = async () => {
    if (!isAuth) {
      notifyAuthenticated();
      isAuth = false;
    }
  };

  if (Cmd.isMainLoaded) {
    trigger();
  } else {
    Cmd.on('main_loaded', trigger);
  }

  Cmd.on('logout', () => {
    isAuth = false;
  });
}
