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
import { Socket } from '../../whatsapp';
import { SOCKET_STATE } from '../../whatsapp/enums/SOCKET_STATE';
import { isAuthenticated } from '..';

let registered = false;

loader.onInjected(registerSocketEvents);
internalEv.once('conn.main_loaded', () => {
  if (!registered) setTimeout(registerSocketEvents, 0);
});

function registerSocketEvents() {
  if (registered) return;
  const socket = Socket;
  if (!socket) return;
  registered = true;

  let fired = false;
  const reportAuthRequired = async () => {
    if (isAuthenticated()) {
      fired = false;
    } else if (
      !fired &&
      (socket.state === SOCKET_STATE.UNPAIRED ||
        socket.state === SOCKET_STATE.UNPAIRED_IDLE)
    ) {
      fired = true;
      internalEv.emit('conn.require_auth');
    }
  };
  const reportIdle = async () => {
    if (socket.state === SOCKET_STATE.UNPAIRED_IDLE) {
      internalEv.emit('conn.qrcode_idle');
    }
  };
  const report = () => {
    void reportIdle();
    void reportAuthRequired();
  };
  socket.on('change:state', report);
  report();
}
