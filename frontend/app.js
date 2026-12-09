/* ============================================================
   АйРус — Смарт лайф
   SPA-логика: маршрутизация, лента, авторизация, админка, тема
   Данные хранятся в localStorage (этап MVP). При подключении
   бэкенда функции из блока Store заменяются на fetch-запросы.
   ============================================================ */
'use strict';

/* ---------------- Утилиты ---------------- */
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Экранирование HTML — защита от XSS при вставке пользовательского текста */
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Форматирование текста поста: пустые строки → абзацы, **жирный** → <strong>, перенос строк */
function formatText(raw) {
  const paras = String(raw ?? '').replace(/\r\n/g, '\n').split(/\n{2,}/);
  return paras.map(p => {
    const inline = esc(p.trim())
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
    return `<p>${inline}</p>`;
  }).join('');
}

function fmtDate(iso) {
  try {
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
  } catch { return ''; }
}

/** Разрешённые схемы для URL изображений (валидация входных данных) */
function safeImageUrl(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  try {
    const url = new URL(s, location.origin);
    return ['http:', 'https:', 'data:image/'].some(p => url.protocol.startsWith(p.replace('data:image/', 'data:'))) &&
           (url.protocol === 'http:' || url.protocol === 'https:' || s.startsWith('data:image/')) ? url.href : '';
  } catch { return ''; }
}

/* ---------------- Хранилище (localStorage) ---------------- */
const LS = {
  posts:   'ayrus.posts',
  ui:      'ayrus.ui',
  session: 'ayrus.session',
  theme:   'ayrus.theme',
};

const DEFAULT_UI = {
  feedTitle: 'Лента',
  sections: [
    { id: 'vector',   label: 'Вектор',       icon: 'compass' },
    { id: 'school',   label: 'Онлайн школа', icon: 'school'  },
    { id: 'about',    label: 'О проекте',    icon: 'info'    },
    { id: 'contacts', label: 'Контакты',     icon: 'mail'    },
  ],
  headings: {
    vector:   'Вектор',
    school:   'Онлайн школа',
    about:    'О проекте',
    contacts: 'Контакты',
  },
  content: {
    vector: 'Раздел находится в разработке. «Вектор» — персональный вектор развития: трекер целей, привычек и прогресса на основе научного подхода.\n\nЗдесь появится полноценное приложение экосистемы АйРус.',
    school: 'Раздел находится в разработке. «Онлайн школа» — практические курсы по протоколу «Смарт лайф»: здоровье, счастье, финансы и продуктивность.',
    about: 'АйРус — экосистема приложений и сервисов, объединённых протоколом «Смарт лайф».\n\nМы берём отдельные сферы жизни — здоровье, счастье, финансы — и соединяем их в единую систему, основанную на научных данных и измеримых результатах.\n\nКаждый раздел экосистемы — самостоятельное приложение, но общие данные, единый аккаунт и общий протокол делают их частью целого.',
    contacts: 'Мы открыты к сотрудничеству и обратной связи.\n\nEmail: hello@ayrus.ru\nTelegram: @ayrus_ru\nТелефон: +7 (000) 000-00-00\n\nМосква, Россия',
  },
};

const DEFAULT_POSTS = [
  {
    id: 'p1',
    title: 'Мы запускаем экосистему АйРус',
    body: 'Привет! Это первая запись в ленте АйРус.\n\nНаша цель — **протокол «Смарт лайф»** который объединяет здоровье, счастье и финансы в единую систему. Никакой эзотерики — только научный подход, измеримые метрики и понятные инструменты.\n\nСкоро расскажем про первый раздел — «Вектор».',
    date: '2026-12-05T09:00:00Z',
    image: '',
  },
  {
    id: 'p2',
    title: 'Что такое «Смарт лайф»',
    body: '«Смарт лайф» — это протокол управления качеством жизни. Как BLE или Wi-Fi задают стандарт обмена данными между устройствами, так и наш протокол задаёт стандарт обмена данными между сферами вашей жизни.\n\n**Три принципа:**\n1. Измеряемость — всё, что можно улучшить, нужно измерять.\n2. Научная база — только методы с доказанной эффективностью.\n3. Системность — здоровье, финансы и счастье связаны сильнее, чем кажется.',
    date: '2026-12-08T12:30:00Z',
    image: '',
  },
  {
    id: 'p3',
    title: 'Как будет устроен «Вектор»',
    body: '«Вектор» — ваш личный навигатор по целям. Вы задаете направление, приложение помогает держать курс.\n\nВ первом релизе: трекинг привычек, недельные срезы прогресса и рекомендации на основе ваших данных.\n\nПодписывайтесь на ленту, чтобы не пропустить открытие раздела.',
    date: '2026-12-09T18:00:00Z',
    image: '',
  },
];

const clone = (v) => JSON.parse(JSON.stringify(v));

const Store = {
  load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return clone(fallback);
      const val = JSON.parse(raw);
      // поверхностное слияние с дефолтом на случай обновления структуры
      return (val && typeof val === 'object' && !Array.isArray(val))
        ? Object.assign(clone(fallback), val)
        : val;
    } catch { return clone(fallback); }
  },
  save(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
};

let posts = Store.load(LS.posts, DEFAULT_POSTS);
let ui    = Store.load(LS.ui, DEFAULT_UI);

/* ---------------- Авторизация (MVP, клиентская) ----------------
   ВНИМАНИЕ: на этапе 2 заменить на серверную проверку (JWT/cookies).
   Пароль admin по умолчанию меняется в настройках админки.         */
const CREDENTIALS_KEY = 'ayrus.creds';

function getCreds() {
  let c = null;
  try { c = JSON.parse(localStorage.getItem(CREDENTIALS_KEY) || 'null'); } catch {}
  if (!c || !c.user || !c.hash) {
    c = { user: 'admin', hash: hash('admin') }; // демо-доступ: admin / admin
    localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(c));
  }
  return c;
}

/** Простой необратимый хэш (djb2 + salt) — имитация; на проде — bcrypt/argon2 на сервере */
function hash(str) {
  let h = 5381;
  const salted = 'ayrus::' + str;
  for (let i = 0; i < salted.length; i++) h = ((h << 5) + h ^ salted.charCodeAt(i)) >>> 0;
  return 'h' + h.toString(36);
}

function isLoggedIn() {
  const s = Store.load(LS.session, null);
  return !!(s && s.user && s.exp && s.exp > Date.now());
}

function login(user, pass) {
  const c = getCreds();
  if (user.trim() === c.user && hash(pass) === c.hash) {
    Store.save(LS.session, { user: c.user, exp: Date.now() + 7 * 24 * 3600 * 1000 });
    return true;
  }
  return false;
}

function logout() {
  localStorage.removeItem(LS.session);
}

/* ---------------- Тема ---------------- */
const ICON_SUN = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const ICON_MOON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

function prefersDarkTheme() {
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch { return false; }
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(LS.theme, theme);
  const btn = $('#themeToggle');
  if (btn) {
    btn.innerHTML = theme === 'dark' ? ICON_SUN : ICON_MOON;
    btn.setAttribute('aria-label', theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
  }
  const meta = $('meta[name="color-scheme"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? 'dark light' : 'light dark');
}

function initTheme() {
  const saved = localStorage.getItem(LS.theme);
  applyTheme(saved || (prefersDarkTheme() ? 'dark' : 'light'));
}

/* ---------------- Иконки ---------------- */
const ICONS = {
  home:    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>',
  compass: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/></svg>',
  school:  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 2 9l10 5 10-5z"/><path d="M6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5"/></svg>',
  info:    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.6v.1"/></svg>',
  mail:    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  lock:    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  gear:    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/></svg>',
  edit:    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/></svg>',
  trash:   '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
  plus:    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
};

/* ---------------- Маршрутизация (hash-based) ----------------
   #/            — лента (главная)
   #/vector      — Вектор
   #/school      — Онлайн школа
   #/about       — О проекте
   #/contacts    — Контакты
   #/login       — Вход
   #/admin       — Админка
   При деплое на сервер правила nginx/Apache перезапишут пути
   /vector, /school и т.д. на index.html — структура сохранится. */
const ROUTES = ['feed', 'vector', 'school', 'about', 'contacts', 'login', 'admin'];

function currentRoute() {
  const h = (location.hash || '#/').replace(/^#\/?/, '').split('?')[0];
  return ROUTES.includes(h || 'feed') ? (h || 'feed') : 'feed';
}

/* ---------------- Рендер: навигация ---------------- */
function navItemHTML(routeId, label, icon, withAuth) {
  const active = routeId === state.route;
  return `<li><a class="nav-item${active ? ' active' : ''}" href="#/${routeId === 'feed' ? '' : routeId}"
    ${active ? 'aria-current="page"' : ''}>
    <span class="nav-icon">${ICONS[icon] || ''}</span><span>${esc(label)}</span></a></li>`;
}

function renderNav() {
  const items = [{ id: 'feed', label: 'Главная', icon: 'home' }]
    .concat(ui.sections.map(s => ({ id: s.id, label: s.label, icon: s.icon })));

  $('#sidebarNav ul').innerHTML = items.map(i => navItemHTML(i.id, i.label, i.icon)).join('') +
    (isLoggedIn()
      ? navItemHTML('admin', 'Админка', 'gear')
      : navItemHTML('login', 'Авторизация', 'lock'));

  const mItems = [{ id: 'feed', label: 'Лента', icon: 'home' }]
    .concat(ui.sections.slice(0, 3).map(s => ({ id: s.id, label: s.label, icon: s.icon })))
    .concat(isLoggedIn()
      ? [{ id: 'admin', label: 'Админка', icon: 'gear' }]
      : [{ id: 'login', label: 'Вход', icon: 'lock' }]);

  $('#mobileNav').innerHTML = mItems.map(i => {
    const active = i.id === state.route;
    return `<a class="mnav-item${active ? ' active' : ''}" href="#/${i.id === 'feed' ? '' : i.id}"
      aria-label="${esc(i.label)}" ${active ? 'aria-current="page"' : ''}>
      ${ICONS[i.icon] || ''}<span>${esc(i.label)}</span></a>`;
  }).join('');
}

function renderHeaderAuth() {
  const box = $('#headerAuth');
  box.innerHTML = isLoggedIn()
    ? `<a class="btn btn-primary" href="#/admin">Админка</a>
       <button class="btn btn-ghost" id="logoutBtn">Выйти</button>`
    : `<a class="btn btn-primary" href="#/login">Войти</a>`;
  const lb = $('#logoutBtn');
  if (lb) lb.addEventListener('click', () => { logout(); navigate(); });
}

/* ---------------- Рендер: лента ---------------- */
function postCardHTML(p) {
  const img = safeImageUrl(p.image);
  return `<article class="card post-card" data-id="${esc(p.id)}">
    <div class="post-body">
      <h2 class="post-title">${esc(p.title)}</h2>
      <div class="post-text">${formatText(p.body)}</div>
      ${img ? `<img class="post-image" src="${esc(img)}" alt="Иллюстрация к посту «${esc(p.title)}»" loading="lazy">` : ''}
      <time class="post-date" datetime="${esc(p.date)}">${fmtDate(p.date)}</time>
    </div>
    ${state.admin ? `<div class="post-actions">
      <button class="icon-btn" data-action="edit" title="Редактировать пост" aria-label="Редактировать пост">${ICONS.edit}</button>
      <button class="icon-btn danger" data-action="delete" title="Удалить пост" aria-label="Удалить пост">${ICONS.trash}</button>
    </div>` : ''}
  </article>`;
}

function viewFeed() {
  const sorted = [...posts].sort((a, b) => new Date(b.date) - new Date(a.date));
  const list = sorted.length
    ? sorted.map(postCardHTML).join('')
    : `<div class="card empty-state">Пока нет публикаций. Загляните позже!</div>`;
  return `
    <div class="feed-head">
      <h1 class="page-title">${esc(ui.feedTitle)}</h1>
      ${state.admin ? `<button class="btn btn-primary" id="newPostBtn">${ICONS.plus} Новый пост</button>` : ''}
    </div>
    <div class="feed-list">${list}</div>`;
}

/* ---------------- Рендер: статические разделы ---------------- */
function viewSection(id) {
  const heading = ui.headings[id] ?? id;
  const text = ui.content[id] ?? '';
  if (id === 'vector' || id === 'school') {
    return `
      <h1 class="page-title">${esc(heading)}</h1>
      <div class="card section-card">
        <div class="stub-badge">Скоро</div>
        <div class="post-text">${formatText(text)}</div>
      </div>`;
  }
  return `
    <h1 class="page-title">${esc(heading)}</h1>
    <div class="card section-card">
      <div class="post-text">${formatText(text)}</div>
    </div>`;
}

/* ---------------- Рендер: вход ---------------- */
function viewLogin() {
  if (isLoggedIn()) {
    return `<h1 class="page-title">Вы уже вошли</h1>
      <div class="card section-card"><div class="post-text">Сессия администратора активна.<br>
      Перейдите в <a href="#/admin">админку</a> или <button class="btn btn-ghost" id="logoutBtn2">выйти</button>.</div></div>`;
  }
  return `
    <h1 class="page-title">Вход для администратора</h1>
    <form class="card auth-card" id="loginForm" novalidate>
      <label class="field"><span>Логин</span>
        <input name="user" autocomplete="username" required maxlength="64"></label>
      <label class="field"><span>Пароль</span>
        <input name="pass" type="password" autocomplete="current-password" required maxlength="128"></label>
      <p class="error hidden" id="loginError" role="alert">Неверный логин или пароль.</p>
      <button class="btn btn-primary btn-block" type="submit">Войти</button>
      <p class="hint">Регистрация отключена. Доступ только для администраторов.</p>
    </form>`;
}

/* ---------------- Рендер: админка ---------------- */
function viewAdmin() {
  if (!isLoggedIn()) { location.hash = '#/login'; return ''; }
  const sorted = [...posts].sort((a, b) => new Date(b.date) - new Date(a.date));
  const rows = sorted.map(p => `
    <tr>
      <td class="td-title">${esc(p.title)}</td>
      <td class="td-date">${fmtDate(p.date)}</td>
      <td class="td-actions">
        <button class="icon-btn" data-edit-post="${esc(p.id)}" aria-label="Редактировать: ${esc(p.title)}">${ICONS.edit}</button>
        <button class="icon-btn danger" data-del-post="${esc(p.id)}" aria-label="Удалить: ${esc(p.title)}">${ICONS.trash}</button>
      </td>
    </tr>`).join('');

  const secRows = ui.sections.map((s, i) => `
    <div class="ui-row">
      <input class="inp" data-nav-label="${i}" value="${esc(s.label)}" maxlength="40" aria-label="Название раздела">
      <input class="inp" data-heading="${s.id}" value="${esc(ui.headings[s.id] ?? '')}" maxlength="80" aria-label="Заголовок страницы «${esc(s.label)}»">
    </div>`).join('');

  const contentRows = ['vector', 'school', 'about', 'contacts'].map(id => `
    <label class="field"><span>Текст страницы «${esc(ui.headings[id] ?? id)}»</span>
      <textarea class="inp" data-content="${id}" rows="4">${esc(ui.content[id] ?? '')}</textarea></label>`).join('');

  const creds = getCreds();

  return `
    <h1 class="page-title">Админка</h1>

    <section class="card admin-block">
      <div class="block-head">
        <h2>Посты</h2>
        <button class="btn btn-primary" id="adminNewPost">${ICONS.plus} Новый пост</button>
      </div>
      <table class="posts-table">
        <thead><tr><th>Заголовок</th><th>Дата</th><th></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="3" class="td-empty">Нет постов</td></tr>'}</tbody>
      </table>
    </section>

    <section class="card admin-block">
      <h2>Элементы интерфейса</h2>
      <label class="field"><span>Заголовок ленты</span>
        <input class="inp" id="uiFeedTitle" value="${esc(ui.feedTitle)}" maxlength="60"></label>
      <p class="hint">Названия разделов в навигации и заголовки страниц:</p>
      ${secRows}
      ${contentRows}
      <button class="btn btn-primary" id="uiSave">Сохранить интерфейс</button>
      <span class="save-ok hidden" id="uiSaved">Сохранено ✓</span>
    </section>

    <section class="card admin-block">
      <h2>Настройки доступа</h2>
      <label class="field"><span>Логин администратора</span>
        <input class="inp" id="credUser" value="${esc(creds.user)}" maxlength="64" autocomplete="off"></label>
      <label class="field"><span>Новый пароль (оставьте пустым, чтобы не менять)</span>
        <input class="inp" id="credPass" type="password" maxlength="128" autocomplete="new-password"></label>
      <button class="btn btn-secondary" id="credSave">Сохранить доступ</button>
      <span class="save-ok hidden" id="credSaved">Сохранено ✓</span>
      <p class="hint">⚠ На этапе MVP проверка выполняется на клиенте. Перед публичным запуском необходима серверная авторизация (JWT/cookies).</p>
    </section>`;
}

/* ---------------- Модальные окна ---------------- */
function openModal(html) {
  const m = $('#modalRoot');
  m.innerHTML = html;
  m.classList.add('active');
  document.body.classList.add('no-scroll');
  const first = m.querySelector('input, textarea, button');
  if (first) first.focus();
}

function closeModal() {
  const m = $('#modalRoot');
  m.innerHTML = '';
  m.classList.remove('active');
  document.body.classList.remove('no-scroll');
}

function postModalHTML(post) {
  const p = post || {};
  return `<div class="modal-overlay" id="modalOverlay">
    <div class="modal" role="dialog" aria-modal="true" aria-label="${post ? 'Редактировать пост' : 'Новый пост'}">
      <h3>${post ? 'Редактировать пост' : 'Новый пост'}</h3>
      <form id="postForm">
        <label class="field"><span>Заголовок *</span>
          <input class="inp" name="title" required maxlength="160" value="${esc(p.title || '')}"></label>
        <label class="field"><span>Текст поста * (**жирный**, пустая строка = новый абзац)</span>
          <textarea class="inp" name="body" rows="7" required>${esc(p.body || '')}</textarea></label>
        <label class="field"><span>Дата публикации</span>
          <input class="inp" name="date" type="datetime-local" value="${p.date ? toLocalInput(p.date) : toLocalInput(new Date().toISOString())}"></label>
        <label class="field"><span>URL изображения (опционально)</span>
          <input class="inp" name="image" type="url" placeholder="https://…" value="${esc(p.image || '')}"></label>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="modalCancel">Отмена</button>
          <button type="submit" class="btn btn-primary">Сохранить</button>
        </div>
      </form>
    </div>
  </div>`;
}

function toLocalInput(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
}

function confirmDeleteHTML(post) {
  return `<div class="modal-overlay" id="modalOverlay">
    <div class="modal" role="alertdialog" aria-modal="true" aria-label="Удаление поста">
      <h3>Удалить пост?</h3>
      <p>«${esc(post.title)}» будет удалён безвозвратно.</p>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="modalCancel">Отмена</button>
        <button type="button" class="btn btn-danger" id="confirmDel">Удалить</button>
      </div>
    </div>
  </div>`;
}

/* ---------------- Действия с постами ---------------- */
function savePostFromForm(form, existingId) {
  const fd = new FormData(form);
  const title = String(fd.get('title') || '').trim();
  const body  = String(fd.get('body') || '').trim();
  if (!title || !body) return false;
  const dateRaw = String(fd.get('date') || '');
  const date = dateRaw ? new Date(dateRaw).toISOString() : new Date().toISOString();
  const image = safeImageUrl(String(fd.get('image') || ''));

  if (existingId) {
    const p = posts.find(x => x.id === existingId);
    if (p) Object.assign(p, { title, body, date, image });
  } else {
    posts.push({ id: 'p' + Date.now().toString(36), title, body, date, image });
  }
  Store.save(LS.posts, posts);
  return true;
}

function deletePost(id) {
  posts = posts.filter(p => p.id !== id);
  Store.save(LS.posts, posts);
}

/* ---------------- Состояние и рендер приложения ---------------- */
const state = {
  get route()  { return currentRoute(); },
  get admin()  { return isLoggedIn(); },
};

function pageMeta(route) {
  const titles = {
    feed: 'АйРус — Смарт лайф', vector: 'Вектор — АйРус', school: 'Онлайн школа — АйРус',
    about: 'О проекте — АйРус', contacts: 'Контакты — АйРус',
    login: 'Вход — АйРус', admin: 'Админка — АйРус',
  };
  document.title = titles[route] || titles.feed;
}

function render() {
  const route = state.route;
  const main = $('#main');
  switch (route) {
    case 'vector': case 'school': case 'about': case 'contacts':
      main.innerHTML = viewSection(route); break;
    case 'login':   main.innerHTML = viewLogin(); bindLogin(); break;
    case 'admin':   main.innerHTML = viewAdmin(); bindAdmin(); break;
    default:        main.innerHTML = viewFeed(); bindFeed();
  }
  renderNav();
  renderHeaderAuth();
  pageMeta(route);
  main.scrollIntoView ? window.scrollTo(0, 0) : null;
}

function navigate() { closeModal(); render(); }

/* ---------------- Привязка событий ---------------- */
function bindFeed() {
  const nb = $('#newPostBtn');
  if (nb) nb.addEventListener('click', () => openPostModal(null));

  $$('.post-card [data-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const card = btn.closest('.post-card');
      const post = posts.find(p => p.id === card.dataset.id);
      if (!post) return;
      if (btn.dataset.action === 'edit') openPostModal(post);
      else openDeleteModal(post);
    });
  });
}

function openPostModal(post) {
  openModal(postModalHTML(post));
  $('#modalCancel').addEventListener('click', closeModal);
  $('#postForm').addEventListener('submit', e => {
    e.preventDefault();
    if (savePostFromForm(e.target, post ? post.id : null)) { closeModal(); render(); }
  });
}

function openDeleteModal(post) {
  openModal(confirmDeleteHTML(post));
  $('#modalCancel').addEventListener('click', closeModal);
  $('#confirmDel').addEventListener('click', () => { deletePost(post.id); closeModal(); render(); });
}

function bindLogin() {
  const form = $('#loginForm');
  if (form) form.addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(form);
    if (login(String(fd.get('user')), String(fd.get('pass')))) {
      location.hash = '#/admin';
    } else {
      $('#loginError').classList.remove('hidden');
    }
  });
  const lb2 = $('#logoutBtn2');
  if (lb2) lb2.addEventListener('click', () => { logout(); navigate(); });
}

function bindAdmin() {
  $('#adminNewPost')?.addEventListener('click', () => openPostModal(null));

  $$('[data-edit-post]').forEach(b => b.addEventListener('click', () => {
    const p = posts.find(x => x.id === b.dataset.editPost);
    if (p) openPostModal(p);
  }));
  $$('[data-del-post]').forEach(b => b.addEventListener('click', () => {
    const p = posts.find(x => x.id === b.dataset.delPost);
    if (p) openDeleteModal(p);
  }));

  $('#uiSave')?.addEventListener('click', () => {
    ui.feedTitle = $('#uiFeedTitle').value.trim() || ui.feedTitle;
    $$('[data-nav-label]').forEach(inp => { ui.sections[+inp.dataset.navLabel].label = inp.value.trim() || ui.sections[+inp.dataset.navLabel].label; });
    $$('[data-heading]').forEach(inp => { ui.headings[inp.dataset.heading] = inp.value.trim() || ui.headings[inp.dataset.heading]; });
    $$('[data-content]').forEach(ta => { ui.content[ta.dataset.content] = ta.value; });
    Store.save(LS.ui, ui);
    flash('#uiSaved');
    renderNav();
  });

  $('#credSave')?.addEventListener('click', () => {
    const user = $('#credUser').value.trim();
    const pass = $('#credPass').value;
    if (!user) return;
    const c = getCreds();
    c.user = user;
    if (pass) c.hash = hash(pass);
    localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(c));
    flash('#credSaved');
  });
}

function flash(sel) {
  const el = $(sel);
  if (!el) return;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 1800);
}

/* ---------------- Глобальные обработчики ---------------- */
window.addEventListener('hashchange', navigate);

$('#modalRoot').addEventListener('click', e => {
  if (e.target.id === 'modalOverlay') closeModal();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
});

$('#themeToggle').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  applyTheme(cur === 'dark' ? 'light' : 'dark');
});

/* ---------------- Старт ---------------- */
initTheme();
render();
