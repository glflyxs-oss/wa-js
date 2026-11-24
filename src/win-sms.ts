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

import './config';
import './deviceName';
import './gtag';
import './chat/events/registerAckMessageEvent';
import './chat/events/registerNewMessageEvent';
import './chat/events/registerRevokeMessageEvent';
import './chat/patch';
import './contact/patch';

import { delete as deleteChat } from './chat/functions/delete';
import { get } from './chat/functions/get';
import { getMessageACK } from './chat/functions/getMessageACK';
import { getMessageById } from './chat/functions/getMessageById';
import { getMessages } from './chat/functions/getMessages';
import {
  cancelLinkDeviceCode,
  getAuthCode,
  getMyUserId,
  getStreamData,
  isAuthenticated,
  isMainReady,
  isOnline,
  logout,
  needsUpdate,
  refreshLinkDeviceCode,
  refreshQR,
  startLinkDeviceCodeForPhoneNumber,
} from './conn';
import { getPnLidEntry } from './contact/functions/getPnLidEntry';
import { queryExists } from './contact/functions/queryExists';
import * as loader from './loader';
import { genLinkDeviceCodeForPhoneNumber } from './whatsapp/functions/genLinkDeviceCodeForPhoneNumber';
import { initializeAltDeviceLinking } from './whatsapp/functions/initializeAltDeviceLinking';
import { Conn } from './whatsapp/misc/Conn';
import { LinkDeviceEvents } from './whatsapp/misc/LinkDeviceEvents';

export { off, on } from './eventEmitter';
export { isFullReady, isInjected, isReady } from './loader';
export { loader };

export const conn = {
  cancelLinkDeviceCode,
  getAuthCode,
  getMyUserId,
  getStreamData,
  isAuthenticated,
  isMainReady,
  isOnline,
  logout,
  needsUpdate,
  refreshLinkDeviceCode,
  refreshQR,
  startLinkDeviceCodeForPhoneNumber,
};

export const chat = {
  delete: deleteChat,
  get,
  getMessageACK,
  getMessageById,
  getMessages,
};

export const contact = { getPnLidEntry, queryExists };

// These bindings resolve against WhatsApp's module graph on first use.
export const whatsapp = {
  get Conn() {
    return Conn;
  },
  get LinkDeviceEvents() {
    return LinkDeviceEvents;
  },
  functions: {
    get genLinkDeviceCodeForPhoneNumber() {
      return genLinkDeviceCodeForPhoneNumber;
    },
    get initializeAltDeviceLinking() {
      return initializeAltDeviceLinking;
    },
  },
};

loader.injectLoader();
