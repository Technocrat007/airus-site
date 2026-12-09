/* Смоук-тест фронтенда в jsdom (не входит в поставку) */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const dir = path.join(__dirname, 'frontend');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(dir, 'app.js'), 'utf8');

const dom = new JSDOM(html.replace('<script src="app.js"></script>', ''), {
  url: 'https://ayrus.ru/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
window.matchMedia = window.matchMedia || (() => ({ matches: false }));

let failures = 0;
function check(name, cond) {
  console.log((cond ? 'PASS' : 'FAIL') + ' — ' + name);
  if (!cond) failures++;
}
/** Навигация: смена hash + эмуляция hashchange (jsdom не генерирует событие сам) */
function go(hash) {
  window.location.hash = hash;
  window.dispatchEvent(new window.HashChangeEvent('hashchange'));
}

// старт приложения
window.eval(appJs);
const d = window.document;

check('рендер ленты', d.querySelectorAll('.post-card').length === 3);
check('новые посты сверху', d.querySelector('.post-title').textContent.includes('Вектор'));
check('навигация отрисована', d.querySelectorAll('#sidebarNav .nav-item').length === 6);
check('кнопка Войти в хедере', /Войти/.test(d.querySelector('#headerAuth').textContent));
check('гость не видит кнопок поста', !d.querySelector('.post-actions'));

// тема
const t0 = d.documentElement.getAttribute('data-theme');
d.getElementById('themeToggle').click();
check('переключение темы', d.documentElement.getAttribute('data-theme') !== t0);
check('тема сохранена в localStorage', !!window.localStorage.getItem('ayrus.theme'));
d.getElementById('themeToggle').click();

// маршруты
go('#/about');
check('роут about', /экосистема приложений/.test(d.getElementById('main').textContent));
go('#/contacts');
check('роут contacts', /hello@ayrus\.ru/.test(d.getElementById('main').textContent));
go('#/vector');
check('роут vector (заглушка)', /Скоро/.test(d.getElementById('main').textContent));
go('#/school');
check('роут school', /курсы|Онлайн школа/.test(d.getElementById('main').textContent));

// вход с неверным паролем
go('#/login');
const form = d.getElementById('loginForm');
form.querySelector('[name=user]').value = 'admin';
form.querySelector('[name=pass]').value = 'wrong';
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
check('ошибка при неверном пароле', !d.getElementById('loginError').classList.contains('hidden'));

// корректный вход
form.querySelector('[name=pass]').value = 'admin';
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
check('редирект в админку', window.location.hash === '#/admin');
go('#/admin'); // эмулируем hashchange, который браузер шлёт сам
check('админка доступна', /Элементы интерфейса/.test(d.getElementById('main').textContent));
check('ссылка Выйти в хедере', /Выйти/.test(d.querySelector('#headerAuth').textContent));

// создание поста через модалку
d.getElementById('adminNewPost').click();
const pf = d.getElementById('postForm');
pf.querySelector('[name=title]').value = 'Тестовый пост';
pf.querySelector('[name=body]').value = 'Привет **мир**';
pf.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
check('пост создан', JSON.parse(window.localStorage.getItem('ayrus.posts')).length === 4);

// редактирование поста
go('#/admin');
d.querySelector('[data-edit-post]').click();
d.getElementById('postForm').querySelector('[name=title]').value = 'Отредактированный пост';
d.getElementById('postForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
check('пост отредактирован', JSON.parse(window.localStorage.getItem('ayrus.posts')).some(p => p.title === 'Отредактированный пост'));

// лента: кнопки управления у админа
go('#/');
check('кнопки управления у админа', !!d.querySelector('.post-actions'));
check('форматирование **жирный**', !!d.querySelector('.post-text strong'));

// удаление поста
d.querySelector('[data-action="delete"]').click();
d.getElementById('confirmDel').click();
check('пост удалён', JSON.parse(window.localStorage.getItem('ayrus.posts')).length === 3);

// редактирование элементов интерфейса
go('#/admin');
d.getElementById('uiFeedTitle').value = 'Новости';
d.querySelector('[data-nav-label="0"]').value = 'Вектор 21';
d.querySelector('[data-content="about"]').value = 'Новый текст о проекте';
d.getElementById('uiSave').click();
const ui = JSON.parse(window.localStorage.getItem('ayrus.ui'));
check('элементы интерфейса сохранены',
  ui.feedTitle === 'Новости' && ui.sections[0].label === 'Вектор 21' && ui.content.about === 'Новый текст о проекте');
go('#/');
check('изменения видны в ленте', /Новости/.test(d.getElementById('main').textContent));

// выход
d.getElementById('logoutBtn').click();
check('выход из админки', !d.querySelector('.post-actions') && /Войти/.test(d.querySelector('#headerAuth').textContent));

// гость не попадает в админку
go('#/admin');
check('редирект гостя на login', window.location.hash === '#/login');

console.log(failures ? `\n${failures} FAILURES` : '\nALL TESTS PASSED');
process.exit(failures ? 1 : 0);
