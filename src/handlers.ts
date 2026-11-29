import type { Feed } from './feed';
import { STRINGS, langFromCode } from './i18n';
import { decodeCallback } from './keyboards';
import { isRecord } from './models';
import { menuView, listView, categoriesView, languageView, type View } from './service';
import type { Storage } from './storage';
import { TelegramError, logTelegramError, type TelegramClient } from './telegram';
export interface HandlerDeps {
  tg: Pick<TelegramClient,'sendMessage'|'editMessageText'|'answerCallbackQuery'>;
  feed: Feed; storage: Storage; now: Date;
}
const lastActions = new Map<number,number>();
function messageChat(message: unknown): {id:number;type:string} | null {
  if (!isRecord(message) || !isRecord(message.chat) || !Number.isSafeInteger(message.chat.id) || typeof message.chat.type !== 'string') return null;
  return {id:message.chat.id as number,type:message.chat.type};
}
async function show(message: unknown, view: View, tg: HandlerDeps['tg']): Promise<void> {
  const chat = messageChat(message);
  if (!chat || !isRecord(message)) return;
  if (message.date !== 0 && Number.isSafeInteger(message.message_id)) {
    try { await tg.editMessageText(chat.id,message.message_id as number,view.text,view.markup); return; }
    catch(e) {
      if (e instanceof TelegramError) {
        if (e.code === 429 || /message is not modified/i.test(e.description)) return;
        if (!(e.code === 400 && /(?:message.*(?:can't|cannot|can not) be edited|message.*not found|message_id_invalid)/i.test(e.description))) {
          logTelegramError('Message edit failed',e); return;
        }
      } else { logTelegramError('Message edit failed',e); return; }
    }
  }
  try { await tg.sendMessage(chat.id,view.text,view.markup); }
  catch(e) { if (!(e instanceof TelegramError && e.code === 429)) logTelegramError('Message send failed',e); }
}
export async function handleUpdate(update: unknown, deps: HandlerDeps): Promise<void> {
  if (!isRecord(update)) return;
  const {tg,feed,storage,now} = deps;
  if (isRecord(update.message)) {
    const message = update.message, chat = messageChat(message);
    if (!chat || chat.type !== 'private' || typeof message.text !== 'string') return;
    const subscriber = await storage.getSubscriber(chat.id);
    const code = isRecord(message.from) && typeof message.from.language_code === 'string' ? message.from.language_code : undefined;
    const lang = subscriber?.lang ?? langFromCode(code), s = STRINGS[lang];
    if (/^\/stop(?:@[a-z0-9_]+)?(?:\s|$)/i.test(message.text)) {
      const removed = await storage.unsubscribe(chat.id);
      await tg.sendMessage(chat.id,removed ? s.unsubscribed : s.notSubscribed);
    } else {
      const view = menuView(lang,!!subscriber);
      await tg.sendMessage(chat.id,view.text,view.markup);
    }
    return;
  }
  const call = update.callback_query;
  if (!isRecord(call) || typeof call.id !== 'string') return;
  let answered = false;
  const answer = async (text?: string, alert?: boolean) => { if (!answered) { answered = true; await tg.answerCallbackQuery(call.id as string,text,alert); } };
  try {
    const decoded = decodeCallback(call.data);
    const code = isRecord(call.from) && typeof call.from.language_code === 'string' ? call.from.language_code : undefined;
    if (!decoded) { await answer(STRINGS[langFromCode(code)].badRequest,true); return; }
    const {lang,action} = decoded, s = STRINGS[lang];
    const userId = isRecord(call.from) && Number.isSafeInteger(call.from.id) ? call.from.id as number : null;
    if (userId !== null) {
      const last = lastActions.get(userId);
      if (last !== undefined && now.getTime()-last < 1000) { await answer(); return; }
      if (lastActions.size >= 10000) lastActions.clear();
      lastActions.set(userId,now.getTime());
    }
    const chat = messageChat(call.message);
    if ((action === 's' || action === 'u') && chat?.type !== 'private') { await answer(s.privateOnly,true); return; }
    if (action === 's' || action === 'u') {
      if (action === 's') await storage.subscribe(chat!.id,lang); else await storage.unsubscribe(chat!.id);
      await answer(action === 's' ? s.subscribedToast : s.unsubscribedToast);
      await show(call.message,menuView(lang,action === 's'),tg); return;
    }
    await answer();
    if (!chat) return;
    let view: View;
    if (action === 'l') view = await listView(feed,decoded.scope,decoded.page,lang,now);
    else if (action === 'c') view = await categoriesView(feed,lang);
    else if (action === 'g') view = languageView(lang);
    else {
      const subscriber = await storage.getSubscriber(chat.id);
      if (action === 'L' && subscriber) await storage.setLang(chat.id,lang);
      view = menuView(lang,!!subscriber);
    }
    await show(call.message,view,tg);
  } finally { await answer(); }
}
