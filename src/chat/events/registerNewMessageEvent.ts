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
import { ChatStore, MsgModel, MsgStore } from '../../whatsapp';
import { getQuotedMsgObj } from '../../whatsapp/functions';
import { getQuotedMsgKey } from '../functions/getQuotedMsgKey';

let registered = false;

loader.onInjected(() => register());
internalEv.once('conn.main_loaded', () => {
  if (!registered) setTimeout(register, 0);
});

function register() {
  if (registered) return;
  const store = MsgStore;
  if (!store) return;
  registered = true;
  store.on('add', (msg: MsgModel) => {
    if (msg.isNewMsg) {
      queueMicrotask(async () => {
        msg = await addAttributesMsg(msg);
        if (msg.type === 'ciphertext') {
          msg.once('change:type', () => {
            queueMicrotask(() => {
              internalEv.emit('chat.new_message', msg);
            });
          });
        }

        internalEv.emit('chat.new_message', msg);
      });
    }
  });

  const prototype = MsgModel?.prototype;
  if (!prototype) return;

  if (typeof prototype.chat === 'undefined') {
    Object.defineProperty(prototype, 'chat', {
      get: function () {
        return ChatStore.get(this.id?.fromMe ? this.to : this.from);
      },
      configurable: true,
    });
  }

  if (typeof prototype.isGroupMsg === 'undefined') {
    Object.defineProperty(prototype, 'isGroupMsg', {
      get: function () {
        return this?.chat?.id?.isGroup();
      },
      configurable: true,
    });
  }

  if (typeof prototype.quotedMsgId === 'undefined') {
    Object.defineProperty(prototype, 'quotedMsgId', {
      get: function () {
        const quotedMsgId = getQuotedMsgKey(this);

        return quotedMsgId;
      },
      configurable: true,
    });
  }
}

async function addAttributesMsg(msg: any): Promise<MsgModel> {
  /**
   * @todo, remove this
   */
  if (!(typeof msg.quotedStanzaID === 'undefined')) {
    const quotedMsg = getQuotedMsgObj(msg);
    if (!quotedMsg) return msg;
    Object.defineProperties(msg, {
      _quotedMsgObj: {
        value: quotedMsg,
        writable: false,
      },
      // Fixed quotedMsgId when receive messages from @lid
      quotedMsgId: {
        value: quotedMsg.id,
        writable: false,
      },
    });
  }
  return msg;
}
