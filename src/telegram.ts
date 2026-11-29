import { isRecord } from './models';
import type { Markup } from './keyboards';
import type { Lang } from './i18n';
export class TelegramError extends Error {
  constructor(readonly code: number, readonly description: string, readonly retryAfter?: number) { super(description); this.name = 'TelegramError'; }
}
export function logTelegramError(context: string, error: unknown): void {
  if (error instanceof TelegramError) console.warn(context, error.code, error.description);
  // Telegram fetch failures are wrapped above, so other errors (D1, config, feed) never carry the token.
  else console.warn(context, error instanceof Error ? error.message : '');
}
export interface WebhookInfo { url: string; pending_update_count: number; last_error_message?: string; last_error_date?: number }
export class TelegramClient {
  constructor(private readonly token: string, private readonly apiBase = 'https://api.telegram.org', private readonly fetcher: typeof fetch = globalThis.fetch) {}
  async callApi<T = unknown>(method: string, payload: unknown): Promise<T> {
    let res: Response, raw: unknown;
    try {
      res = await this.fetcher(`${this.apiBase}/bot${this.token}/${method}`, {
        method: 'POST', redirect: 'manual', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload), signal: AbortSignal.timeout(10_000),
      });
      raw = await res.json();
    } catch { throw new TelegramError(0, 'Telegram request failed'); }
    if (!isRecord(raw)) throw new TelegramError(res.status, 'Invalid Telegram response');
    if (raw.ok !== true || !res.ok) {
      let description = typeof raw.description === 'string' ? raw.description.replaceAll(this.token, '[redacted]').replace(/https?:\/\/\S+/g,'[url]') : 'Telegram API failed';
      if (isRecord(payload) && typeof payload.secret_token === 'string') description = description.replaceAll(payload.secret_token,'[redacted]');
      const retry = isRecord(raw.parameters) && typeof raw.parameters.retry_after === 'number' ? raw.parameters.retry_after : undefined;
      throw new TelegramError(typeof raw.error_code === 'number' ? raw.error_code : res.status, description, retry);
    }
    return raw.result as T;
  }
  sendMessage(chatId: number | string, text: string, replyMarkup?: Markup): Promise<unknown> {
    return this.callApi('sendMessage',{chat_id:chatId,text,parse_mode:'HTML',link_preview_options:{is_disabled:true},reply_markup:replyMarkup});
  }
  editMessageText(chatId: number, messageId: number, text: string, replyMarkup?: Markup): Promise<unknown> {
    return this.callApi('editMessageText',{chat_id:chatId,message_id:messageId,text,parse_mode:'HTML',link_preview_options:{is_disabled:true},reply_markup:replyMarkup});
  }
  answerCallbackQuery(id: string, text?: string, showAlert?: boolean): Promise<unknown> {
    return this.callApi('answerCallbackQuery',{callback_query_id:id,text,show_alert:showAlert});
  }
  getWebhookInfo(): Promise<WebhookInfo> { return this.callApi('getWebhookInfo',{}); }
  setWebhook(payload: {url:string;secret_token:string;allowed_updates:string[];max_connections:number}): Promise<unknown> { return this.callApi('setWebhook',payload); }
  setMyCommands(commands: {command:string;description:string}[], languageCode?: Lang): Promise<unknown> {
    return this.callApi('setMyCommands',{commands,...(languageCode ? {language_code:languageCode} : {})});
  }
}
