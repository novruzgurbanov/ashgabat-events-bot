export type Lang = 'ru' | 'tk' | 'en';
export const isLang = (v: unknown): v is Lang => v === 'ru' || v === 'tk' || v === 'en';
export function langFromCode(code?: string): Lang {
  const c = code?.toLowerCase();
  return c?.startsWith('tk') ? 'tk' : c?.startsWith('en') ? 'en' : 'ru';
}
export const STRINGS = {
  ru: {
    welcome: '<b>Афиша Ашхабада</b>\n\nВыберите период или категорию. Бот показывает события с сайта ashgabatevents.com.',
    when: { today: 'Сегодня', tomorrow: 'Завтра', weekend: 'Выходные', week: 'Эта неделя', nextweek: 'Следующая неделя' },
    categories: '🗂 Категории', language: '🌐 Язык', pickLanguage: 'Выберите язык:',
    languageNames: { ru: 'Русский', tk: 'Türkmençe', en: 'English' },
    subscribe: '🔔 Подписаться на подборку', unsubscribe: '🔕 Отписаться от подборки',
    menu: '🏠 Меню', prev: '◀️ Назад', next: 'Далее ▶️', details: 'Подробнее на сайте', allEvents: 'Все события на сайте',
    priceUnknown: 'Цена не указана', started: '▶️ Уже идёт', found: 'Найдено', page: 'стр.', more: '…и ещё {n} — на сайте',
    empty: 'Пока ничего не нашлось. Попробуйте другой период или категорию.',
    stale: '⚠ Данные могли устареть: сайт сейчас недоступен.', error: 'Не удалось получить данные с сайта. Попробуйте чуть позже.',
    noCategories: 'Пока нет событий, по которым можно выбрать категорию.', pickCategory: 'Выберите категорию:', category: 'Категория',
    digestTitle: '☀️ Сегодня в Ашхабаде', subscribedToast: 'Вы подписались на ежедневную подборку 🔔', unsubscribedToast: 'Вы отписались от подборки 🔕',
    unsubscribed: 'Вы отписались от ежедневной подборки. Вернуться можно через /start.', notSubscribed: 'Вы и не были подписаны на ежедневную подборку.',
    privateOnly: 'Доступно только в личном чате', badRequest: 'Неверный запрос', commands: { start: 'Открыть меню', stop: 'Отписаться от подборки' },
  },
  tk: {
    welcome: '<b>Aşgabadyň afişasy</b>\n\nWagty ýa-da kategoriýany saýlaň. Bot ashgabatevents.com saýtyndaky çäreleri görkezýär.',
    when: { today: 'Şu gün', tomorrow: 'Ertir', weekend: 'Dynç günleri', week: 'Şu hepde', nextweek: 'Indiki hepde' },
    categories: '🗂 Kategoriýalar', language: '🌐 Dil', pickLanguage: 'Dili saýlaň:',
    languageNames: { ru: 'Русский', tk: 'Türkmençe', en: 'English' },
    subscribe: '🔔 Gündelik sanawa ýazyl', unsubscribe: '🔕 Sanawdan çyk',
    menu: '🏠 Menýu', prev: '◀️ Yza', next: 'Öňe ▶️', details: 'Saýtda giňişleýin', allEvents: 'Ähli çäreler saýtda',
    priceUnknown: 'Bahasy görkezilmedi', started: '▶️ Eýýäm başlandy', found: 'Tapyldy', page: 'sah.', more: '…ýene {n} çäre saýtda',
    empty: 'Häzirlikçe hiç zat tapylmady. Başga wagty ýa-da kategoriýany synap görüň.',
    stale: '⚠ Maglumatlar köne bolup biler: saýt häzir elýeterli däl.', error: 'Saýtdan maglumat alyp bolmady. Biraz soňrak synanyşyň.',
    noCategories: 'Häzirlikçe kategoriýa boýunça saýlap boljak çäre ýok.', pickCategory: 'Kategoriýany saýlaň:', category: 'Kategoriýa',
    digestTitle: '☀️ Şu gün Aşgabatda', subscribedToast: 'Gündelik sanawa ýazyldyňyz 🔔', unsubscribedToast: 'Sanawdan çykdyňyz 🔕',
    unsubscribed: 'Gündelik sanawdan çykdyňyz. /start arkaly yzyna dolanyp bilersiňiz.', notSubscribed: 'Siz gündelik sanawa ýazylmandyňyz.',
    privateOnly: 'Diňe şahsy çatda elýeterli', badRequest: 'Nädogry haýyş', commands: { start: 'Menýuny aç', stop: 'Sanawdan çyk' },
  },
  en: {
    welcome: '<b>Ashgabat events</b>\n\nPick a period or a category. The bot shows events from ashgabatevents.com.',
    when: { today: 'Today', tomorrow: 'Tomorrow', weekend: 'Weekend', week: 'This week', nextweek: 'Next week' },
    categories: '🗂 Categories', language: '🌐 Language', pickLanguage: 'Choose a language:',
    languageNames: { ru: 'Русский', tk: 'Türkmençe', en: 'English' },
    subscribe: '🔔 Subscribe to daily digest', unsubscribe: '🔕 Unsubscribe from digest',
    menu: '🏠 Menu', prev: '◀️ Back', next: 'Next ▶️', details: 'Details on the site', allEvents: 'All events on the site',
    priceUnknown: 'Price not listed', started: '▶️ Already started', found: 'Found', page: 'p.', more: '…and {n} more on the site',
    empty: 'Nothing found yet. Try another period or category.', stale: '⚠ This may be out of date: the site is unavailable right now.',
    error: "Couldn't get data from the site. Please try again later.", noCategories: 'There are no events to pick a category from yet.',
    pickCategory: 'Pick a category:', category: 'Category', digestTitle: '☀️ Today in Ashgabat',
    subscribedToast: "You're subscribed to the daily digest 🔔", unsubscribedToast: "You've unsubscribed 🔕",
    unsubscribed: "You've unsubscribed from the daily digest. Use /start to come back.", notSubscribed: "You weren't subscribed to the daily digest.",
    privateOnly: 'Only available in a private chat', badRequest: 'Invalid request', commands: { start: 'Open the menu', stop: 'Unsubscribe from the digest' },
  },
} as const;
