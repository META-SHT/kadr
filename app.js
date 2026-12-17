import * as api from './api.js';
import { demoVideos } from './demo.js';

const paths = {
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
  fire: '<path d="M12 22c-4 0-7-3-7-7 0-3 2-5 4-7 0 3 2 4 2 4 3-3 4-7 3-10 5 4 6 8 6 13 0 4-3 7-8 7Z"/><path d="M12 22c-2 0-3-1.6-3-3 0-1.5 1-2.6 3-4 2 1.4 3 2.5 3 4 0 1.4-1 3-3 3Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6l4 2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2"/>',
  play: '<path d="m9 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2"/>',
  like: '<path d="M7 10v10H4V10zM7 19l3 2h7a2 2 0 0 0 2-2l1-6a2 2 0 0 0-2-2h-4V6a2 2 0 0 0-2-2l-5 6"/>',
  dislike: '<path d="M7 14V4H4v10zM7 5l3-2h7a2 2 0 0 1 2 2l1 6a2 2 0 0 1-2 2h-4v5a2 2 0 0 1-2 2l-5-6"/>',
  arrow: '<path d="M4 12h15m-5-5 5 5-5 5"/>',
  back: '<path d="M20 12H5m5-5-5 5 5 5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  shield: '<path d="M12 22s8-3 8-10V5l-8-3-8 3v7c0 7 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
};

const icon = (name, size = 20) => '<svg aria-hidden="true" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths[name] + '</svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const number = new Intl.NumberFormat('ru-RU');
const compact = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const statusName = { published: 'Опубликовано', hidden: 'Скрыто', removed: 'Удалено' };
const demo = new URLSearchParams(location.search).get('demo') === '1';
const main = document.querySelector('#main');
const search = document.querySelector('#search');
const pageSize = 24;
let user;
let admin = false;
let renderId = 0;
let returnAfterLogin = '';
let toastTimer;
let catalogOffset = 0;

const route = () => {
  const [path, query] = (location.hash.slice(1) || '/').split('?');
  return { path, params: new URLSearchParams(query) };
};
const go = href => { if (location.hash === href) render(); else location.hash = href; };
const assetKey = (video, filename) => video.author_id + '/' + video.id + '/' + filename;
const formatDate = value => value ? date.format(new Date(value)) : '';
const avatar = name => '<span class="avatar" aria-hidden="true">' + esc(Array.from(name || 'К')[0].toUpperCase()) + '</span>';
const author = video => video.author_name || video.profiles?.display_name || 'Автор';
const buttonLink = (url, label, name, style = 'secondary') =>
  '<a class="button ' + style + '" href="' + url + '">' + (name ? icon(name, 19) : '') + '<span>' + label + '</span></a>';
const count = (name, value, label) => '<span class="stat" title="' + label + '" aria-label="' + number.format(value) + ' — ' + label + '">' + icon(name, 15) + compact.format(value || 0) + '</span>';

function note(message, error = false) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.classList.toggle('error', error);
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 5400);
}

function showError(error) {
  note(api.messageFor(error), true);
}

function panel(name, title, copy, action = '') {
  return '<section class="empty"><div class="empty-icon">' + icon(name, 26) + '</div><h2>' + title + '</h2><p>' + copy + '</p>' + action + '</section>';
}

function pageHeading(title, copy = '', action = '') {
  return '<div class="page-heading"><div><h1>' + title + '</h1>' + (copy ? '<p>' + copy + '</p>' : '') + '</div>' + action + '</div>';
}

function chrome() {
  const { path, params } = route();
  const links = [['#/', 'home', 'Главная'], ['#/popular', 'fire', 'Популярное'], ['#/latest', 'clock', 'Новое']];
  if (user) links.push(['#/account', 'user', 'Мои видео']);
  if (admin) links.push(['#/admin', 'shield', 'Модерация']);
  document.querySelector('#nav').innerHTML = links.map(([href, symbol, label]) => {
    const active = href.slice(1) === path && !params.has('q');
    return '<a href="' + href + '"' + (active ? ' class="current" aria-current="page"' : '') + '>' + icon(symbol) + '<span>' + label + '</span></a>';
  }).join('');
  document.querySelector('#top-actions').innerHTML = user
    ? buttonLink('#/upload', 'Добавить видео', 'plus', 'primary top-upload') + buttonLink('#/account', 'Кабинет', 'user', 'secondary top-login')
    : buttonLink('#/login', 'Войти', 'user', 'secondary top-login');
  for (const id of ['#demo-mode', '#mobile-demo']) {
    const link = document.querySelector(id);
    link.href = demo ? location.pathname + '#/' : '?demo=1#/';
    link.textContent = demo ? 'Выйти из деморежима' : 'Деморежим';
  }
  search.value = params.get('q') || '';
}

function catalogHero(featured) {
  const title = featured ? 'Там, где<br>начинается тишина' : 'Смотри. Снимай.<br>Делись.';
  return '<section class="hero"><div class="hero-content">' +
    (featured ? '<span class="hero-label">' + icon('play', 16) + ' Видео дня</span>' : '<span class="hero-label">' + icon('play', 16) + ' Видеохостинг Кадр</span>') +
    '<h1>' + title + '</h1><p>' + (featured ? 'Утро в горах глазами Анны Волковой.' : 'Место для историй, которые хочется показать.') + '</p>' +
    (featured ? buttonLink('#/watch/' + featured.id, 'Смотреть', 'play', 'light') : buttonLink(user ? '#/upload' : '#/signup', user ? 'Добавить видео' : 'Создать аккаунт', 'plus', 'light')) +
    '</div></section>';
}

function videoCard(video) {
  return '<article class="card"><a class="card-link" href="#/watch/' + esc(video.id) + '">' +
    '<div class="thumb">' + icon('film', 28) +
    '<img alt="" width="420" height="236"' + (video.cover ? ' src="' + esc(video.cover) + '"' : ' data-cover="' + esc(video.cover_path) + '"') + ' loading="lazy">' +
    '<span class="thumb-play">' + icon('play', 23) + '</span></div><div class="card-info">' +
    avatar(author(video)) + '<div><h3>' + esc(video.title) + '</h3><div class="card-author">' + esc(author(video)) + '</div>' +
    '<div class="card-meta">' + count('eye', video.view_count, 'просмотры') + count('like', video.likes, 'лайки') +
    '<time datetime="' + esc(video.published_at) + '">' + formatDate(video.published_at) + '</time></div></div></div></a></article>';
}

const covers = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    covers.unobserve(target);
    api.signAsset('vh-covers', target.dataset.cover).then(url => { target.src = url; }).catch(() => {});
  }
}, { rootMargin: '250px' });

function loadImages(container) {
  container.querySelectorAll('img[data-cover]').forEach(img => covers.observe(img));
}

function catalogRows(path, term, offset) {
  const order = path === '/popular' ? 'view_count.desc,likes.desc,published_at.desc,id.asc' : 'published_at.desc,id.asc';
  if (demo) {
    const matching = demoVideos.filter(video => video.title.toLowerCase().includes(term.toLowerCase()));
    if (path === '/popular') matching.sort((a, b) => b.view_count - a.view_count);
    return Promise.resolve(matching.slice(offset, offset + pageSize));
  }
  const filters = { select: '*', order, limit: pageSize, offset };
  if (term) filters.title = 'ilike.%' + term.replace(/[\\%_*]/g, '\\$&') + '%';
  return api.rows('video_catalog', filters);
}

async function catalog(path, params, id) {
  const term = (params.get('q') || '').trim().slice(0, 100);
  const isHome = path === '/' && !term;
  const title = term ? 'Результаты поиска' : path === '/popular' ? 'Популярное' : path === '/latest' ? 'Новые видео' : 'Все видео';
  const heading = isHome
    ? '<div class="browse-head"><div><h2>Все видео</h2><p>Свежие публикации авторов Кадра</p></div><a class="text-link" href="#/latest">Сначала новые ' + icon('arrow', 15) + '</a></div>'
    : pageHeading(title, term ? 'По запросу «' + esc(term) + '»' : '');
  main.innerHTML = (isHome ? catalogHero(demo ? demoVideos[0] : null) : '') + heading + '<div id="results"><p class="loading">Загружаем видео…</p></div>';
  catalogOffset = 0;
  const results = document.querySelector('#results');
  let videos;
  try { videos = await catalogRows(path, term, catalogOffset); }
  catch (error) {
    if (id !== renderId) return;
    results.innerHTML = panel('film', 'Каталог не загрузился', esc(api.messageFor(error)), '<button class="button secondary" id="retry">Повторить</button>');
    results.querySelector('#retry').onclick = render;
    return;
  }
  if (id !== renderId) return;
  if (!videos.length) {
    results.innerHTML = term
      ? panel('search', 'Ничего не найдено', 'Попробуй изменить запрос.', buttonLink('#/', 'Очистить поиск'))
      : panel('film', 'Здесь появятся видео', user ? 'Загрузи первый ролик или открой деморежим.' : 'Пока каталог пуст, посмотри ролики в деморежиме.',
        '<div class="empty-actions">' + (user ? buttonLink('#/upload', 'Добавить видео', 'plus', 'primary') : '') + buttonLink('?demo=1#/', 'Открыть демо') + '</div>');
    return;
  }
  results.innerHTML = '<div class="grid">' + videos.map(videoCard).join('') + '</div>' +
    (videos.length === pageSize ? '<div class="more"><button class="button secondary">Показать ещё</button></div>' : '');
  loadImages(results);
  const more = results.querySelector('.more button');
  if (more) more.onclick = async () => {
    more.disabled = true;
    try {
      const next = await catalogRows(path, term, catalogOffset + pageSize);
      if (id !== renderId) return;
      catalogOffset += pageSize;
      results.querySelector('.grid').insertAdjacentHTML('beforeend', next.map(videoCard).join(''));
      loadImages(results);
      if (next.length < pageSize) more.parentElement.remove();
    } catch (error) { showError(error); }
    finally { more.disabled = false; }
  };
}

function requireUser(destination) {
  if (user) return true;
  returnAfterLogin = destination;
  go('#/login');
  note('Войди, чтобы продолжить.');
  return false;
}

async function refreshRole() {
  admin = user ? Boolean(await api.rpc('is_video_admin').catch(() => false)) : false;
}

function authPage(signup) {
  if (demo) {
    main.innerHTML = panel('user', 'Аккаунт Кадра', 'Для регистрации и входа открой сайт с подключением к Supabase.', buttonLink(location.pathname + (signup ? '#/signup' : '#/login'), 'Открыть Кадр', 'arrow', 'primary'));
    return;
  }
  if (user) { go('#/account'); return; }
  const heading = signup ? 'Создать аккаунт' : 'Войти в Кадр';
  const subtitle = signup ? 'Используй почту как логин. Подтверждение по письму не требуется.' : 'Войди, чтобы публиковать видео и оставлять комментарии.';
  const name = signup ? '<label>Имя<input name="name" autocomplete="nickname" minlength="2" maxlength="60" required></label>' : '';
  const passwordAttrs = signup ? 'autocomplete="new-password" minlength="6"' : 'autocomplete="current-password"';
  const switchLink = signup ? '<a href="#/login">Уже есть аккаунт? Войти</a>' : '<a href="#/signup">Создать аккаунт</a>';
  main.innerHTML = '<div class="form-layout"><section class="form-card"><img class="form-mark" src="assets/mark.svg" alt="" width="44" height="44">' +
    '<h1>' + heading + '</h1><p>' + subtitle + '</p><form class="stack" id="auth-form">' + name +
    '<label>Электронная почта<input type="email" name="email" autocomplete="email" required></label>' +
    '<label>Пароль<input type="password" name="password" ' + passwordAttrs + ' required></label>' +
    '<p class="form-message" role="status" hidden></p><button class="button primary" type="submit">' + (signup ? 'Зарегистрироваться' : 'Войти') +
    '</button></form><p class="auth-switch">' + switchLink + '</p></section></div>';
  const form = document.querySelector('#auth-form');
  form.onsubmit = async event => {
    event.preventDefault();
    const data = new FormData(form);
    const submit = form.querySelector('button');
    const message = form.querySelector('.form-message');
    submit.disabled = true;
    message.hidden = true;
    try {
      const email = data.get('email').trim();
      const password = data.get('password');
      if (signup) {
        const name = data.get('name').trim();
        if (name.length < 2) throw new Error('Введи имя длиной хотя бы два символа.');
        user = await api.signUp(email, password, name);
      } else user = await api.signIn(email, password);
      await refreshRole();
      const destination = returnAfterLogin || '#/account';
      returnAfterLogin = '';
      go(destination);
    } catch (error) {
      message.textContent = api.messageFor(error);
      message.classList.add('invalid');
      message.hidden = false;
    } finally { submit.disabled = false; }
  };
}

async function watchPage(videoId, id) {
  main.innerHTML = '<p class="loading">Загружаем видео…</p>';
  let video = demo ? demoVideos.find(item => item.id === videoId) : (await api.rows('video_catalog', { select: '*', id: 'eq.' + videoId, limit: 1 }))[0];
  if (!video && !demo && user) {
    video = (await api.rows('videos', { select: '*,profiles!videos_author_id_fkey(display_name)', id: 'eq.' + videoId, status: 'eq.hidden', limit: 1 }))[0];
    if (video) Object.assign(video, (await api.rpc('video_reaction_counts', { p_video_id: videoId }))[0]);
  }
  if (id !== renderId) return;
  if (!video) {
    main.innerHTML = panel('film', 'Видео недоступно', 'Возможно, оно было скрыто или удалено.', buttonLink('#/', 'На главную', 'back'));
    return;
  }
  const watched = '#/watch/' + esc(videoId);
  main.innerHTML = '<div class="watch"><a class="back-link" href="#/">' + icon('back', 17) + ' В каталог</a>' +
    '<div class="player"><video controls playsinline preload="metadata" aria-label="Видеоплеер"></video></div><p id="player-message" class="form-message" role="status" hidden></p>' +
    '<div class="watch-title"><div><h1>' + esc(video.title) + '</h1><p class="watch-meta">' + count('eye', video.view_count, 'просмотры') + '<time datetime="' +
    esc(video.published_at) + '">' + formatDate(video.published_at) + '</time></p></div>' +
    '<div class="reactions"><button type="button" class="button secondary" data-reaction="1" aria-pressed="false" aria-label="Нравится">' + icon('like', 19) + ' <span>' + number.format(video.likes || 0) +
    '</span></button><button type="button" class="button secondary" data-reaction="-1" aria-pressed="false" aria-label="Не нравится">' + icon('dislike', 19) + ' <span>' + number.format(video.dislikes || 0) + '</span></button></div></div>' +
    '<div class="description"><div class="byline">' + avatar(author(video)) + '<strong>' + esc(author(video)) + '</strong>' +
    (video.status === 'hidden' ? '<span class="badge hidden-state">Скрыто</span>' : '') + '</div>' +
    (video.description ? '<p>' + esc(video.description) + '</p>' : '') + '</div>' +
    '<section class="comments"><h2>Комментарии</h2><div id="comment-form-wrap"></div><div id="comment-list"></div></section></div>';

  const player = main.querySelector('video');
  const playerMessage = main.querySelector('#player-message');
  const reactionButtons = [...main.querySelectorAll('[data-reaction]')];
  let reaction = 0;
  let counted = false;
  const showPlayerError = message => {
    playerMessage.textContent = message;
    playerMessage.classList.add('invalid');
    playerMessage.hidden = false;
  };
  if (demo) {
    player.poster = video.cover;
    player.src = video.clip;
  } else {
    api.signAsset('vh-covers', video.cover_path || assetKey(video, 'cover')).then(url => { player.poster = url; }).catch(() => {});
    api.signAsset('vh-videos', video.video_path || assetKey(video, 'video')).then(url => { player.src = url; }).catch(error => showPlayerError(api.messageFor(error)));
  }
  player.addEventListener('error', () => showPlayerError('Не удалось воспроизвести файл. Попробуй обновить страницу.'));
  player.addEventListener('playing', async () => {
    if (demo || counted || video.status === 'hidden') return;
    counted = true;
    try {
      const views = await api.rpc('record_video_view', { p_video_id: videoId });
      if (id === renderId && views != null) main.querySelector('.watch-meta .stat').outerHTML = count('eye', views, 'просмотры');
    } catch { counted = false; }
  });

  function paintReactions() {
    for (const button of reactionButtons) {
      const liked = Number(button.dataset.reaction) === 1;
      button.setAttribute('aria-pressed', Number(button.dataset.reaction) === reaction ? 'true' : 'false');
      button.querySelector('span').textContent = number.format((liked ? video.likes : video.dislikes) || 0);
    }
  }

  if (user && !demo) {
    api.rows('video_reactions', { select: 'reaction', video_id: 'eq.' + videoId, user_id: 'eq.' + user.id })
      .then(rows => { if (id === renderId) { reaction = rows[0]?.reaction || 0; paintReactions(); } }).catch(() => {});
  }

  for (const button of reactionButtons) {
    button.disabled = video.status === 'hidden';
    button.onclick = async () => {
      if (demo) { note('Оценки доступны на сайте с подключением к Supabase.'); return; }
      if (!requireUser(watched)) return;
      const next = Number(button.dataset.reaction);
      for (const item of reactionButtons) item.disabled = true;
      try {
        if (next === reaction) {
          await api.remove('video_reactions', { video_id: 'eq.' + videoId, user_id: 'eq.' + user.id });
          reaction = 0;
        } else {
          await api.rpc('set_video_reaction', { p_video_id: videoId, p_reaction: next });
          reaction = next;
        }
        const totals = await api.rpc('video_reaction_counts', { p_video_id: videoId });
        Object.assign(video, totals[0]);
        paintReactions();
      } catch (error) { showError(error); }
      finally { for (const item of reactionButtons) item.disabled = false; }
    };
  }

  const commentList = main.querySelector('#comment-list');
  const commentWrap = main.querySelector('#comment-form-wrap');
  const commentPageSize = 30;
  const fetchComments = async (after = null) => {
    const filters = {
      select: 'id,body,created_at,profiles!video_comments_author_id_fkey(display_name)', video_id: 'eq.' + videoId,
      order: 'created_at.desc,id.desc', limit: commentPageSize,
    };
    if (after) filters.or = '(created_at.lt.' + after.created_at + ',and(created_at.eq.' + after.created_at + ',id.lt.' + after.id + '))';
    const rows = demo ? [] : await api.rows('video_comments', filters);
    const markup = rows.map(comment =>
      '<article class="comment">' + avatar(author(comment)) + '<div><strong>' + esc(author(comment)) + '</strong> <time datetime="' + esc(comment.created_at) + '">' +
      formatDate(comment.created_at) + '</time><p>' + esc(comment.body) + '</p></div></article>'
    ).join('');
    if (after) {
      commentList.querySelector('.more')?.remove();
      commentList.insertAdjacentHTML('beforeend', markup);
    } else commentList.innerHTML = markup || '<p class="muted">Комментариев пока нет.</p>';
    if (rows.length === commentPageSize) {
      commentList.insertAdjacentHTML('beforeend', '<div class="more"><button class="button secondary">Ещё комментарии</button></div>');
      const button = commentList.querySelector('.more button');
      button.onclick = async () => {
        button.disabled = true;
        try { await fetchComments(rows.at(-1)); }
        catch (error) { showError(error); }
        finally { button.disabled = false; }
      };
    }
  };
  if (demo) commentWrap.innerHTML = '<p class="muted">В деморежиме комментарии недоступны.</p>';
  else if (video.comments_locked || video.status === 'hidden') commentWrap.innerHTML = '<p class="muted">Новые комментарии для этого видео отключены.</p>';
  else if (!user) {
    commentWrap.innerHTML = '<button type="button" class="button secondary">Войти, чтобы написать</button>';
    commentWrap.querySelector('button').onclick = () => requireUser(watched);
  } else {
    commentWrap.innerHTML = '<form class="stack comment-form"><label>Твой комментарий<textarea name="body" placeholder="Напиши, что думаешь" rows="3" maxlength="2000" required></textarea></label>' +
      '<div><button class="button primary" type="submit">Отправить</button></div></form>';
    const form = commentWrap.querySelector('form');
    form.onsubmit = async event => {
      event.preventDefault();
      const text = form.elements.body.value.trim();
      if (!text) return;
      const submit = form.querySelector('button');
      submit.disabled = true;
      try {
        await api.insert('video_comments', { video_id: videoId, body: text });
        form.reset();
        await fetchComments();
      } catch (error) { showError(error); }
      finally { submit.disabled = false; }
    };
  }
  await fetchComments().catch(error => { commentList.innerHTML = '<p class="muted">' + esc(api.messageFor(error)) + '</p>'; });
}

const videoTypes = { mp4: 'video/mp4', webm: 'video/webm' };
const coverTypes = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

function parseFile(file, types) {
  if (!file?.size) throw new Error('Выбери видео и обложку.');
  if (file.size > 50 * 1024 * 1024) throw new Error('Файл превышает лимит 50 МБ.');
  const type = file.type || types[file.name.toLowerCase().split('.').pop()];
  if (!Object.values(types).includes(type)) throw new Error('Этот формат файла не поддерживается.');
  return type;
}

function uploadPage() {
  if (!requireUser('#/upload')) return;
  main.innerHTML = pageHeading('Добавить видео', 'Подготовь ролик и обложку для каталога.') +
    '<form class="form-card wide stack" id="upload-form"><label>Название<input name="title" maxlength="150" required placeholder="Как называется видео?"></label>' +
    '<label>Описание<textarea name="description" rows="4" maxlength="5000" placeholder="Расскажи о ролике"></textarea></label>' +
    '<div class="file-grid"><label class="file-field">' + icon('upload', 25) + '<strong>Видеофайл</strong><small>MP4 или WebM, до 50 МБ</small>' +
    '<input type="file" name="video" accept="video/mp4,video/webm,.mp4,.webm" required></label><label class="file-field">' + icon('film', 25) +
    '<strong>Обложка</strong><small>JPEG, PNG или WebP, до 50 МБ</small><input type="file" name="cover" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" required></label></div>' +
    '<p class="form-message" role="status" hidden></p><div><button class="button primary" type="submit">' + icon('upload', 19) + ' Опубликовать</button></div></form>';
  const form = main.querySelector('form');
  let draft;
  form.onsubmit = async event => {
    event.preventDefault();
    const values = new FormData(form);
    const video = form.elements.video.files[0];
    const cover = form.elements.cover.files[0];
    const message = form.querySelector('.form-message');
    const submit = form.querySelector('button');
    const say = (text, error = false) => {
      message.hidden = false;
      message.textContent = text;
      message.classList.toggle('invalid', error);
    };
    submit.disabled = true;
    try {
      const title = values.get('title').trim();
      if (!title) throw new Error('Введи название видео.');
      const videoType = parseFile(video, videoTypes);
      const coverType = parseFile(cover, coverTypes);
      if (!draft || draft.video !== video || draft.cover !== cover) {
        draft = { id: crypto.randomUUID(), author_id: user.id, video, cover, uploaded: new Set() };
      }
      for (const [filename, bucket, file, type] of [['video', 'vh-videos', video, videoType], ['cover', 'vh-covers', cover, coverType]]) {
        if (draft.uploaded.has(filename)) continue;
        say(filename === 'video' ? 'Загружаем видео…' : 'Загружаем обложку…');
        await api.uploadAsset(bucket, assetKey(draft, filename), file, type);
        draft.uploaded.add(filename);
      }
      say('Публикуем видео…');
      try {
        await api.insert('videos', { id: draft.id, title, description: values.get('description').trim() });
      } catch (error) {
        if (error.status !== 409 || !(await api.rows('videos', { select: 'id', id: 'eq.' + draft.id, author_id: 'eq.' + user.id }))[0]) throw error;
      }
      note('Видео опубликовано.');
      go('#/watch/' + draft.id);
    } catch (error) { say(api.messageFor(error), true); }
    finally { submit.disabled = false; }
  };
}

function accountPage(id) {
  if (!requireUser('#/account')) return;
  main.innerHTML = pageHeading('Мои видео', esc(user.user_metadata?.display_name || user.email || ''), buttonLink('#/upload', 'Добавить видео', 'plus', 'primary')) +
    '<div class="account-toolbar"><button class="button secondary" id="logout">Выйти из аккаунта</button></div><div id="account-videos"><p class="loading">Загружаем видео…</p></div>';
  main.querySelector('#logout').onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api.signOut();
      user = null;
      admin = false;
      go('#/');
      note('Ты вышел из аккаунта.');
    } catch (error) { showError(error); }
    finally { button.disabled = false; }
  };
  const host = main.querySelector('#account-videos');
  return loadRegistry(host, false, id);
}

function confirmRemoval() {
  const dialog = document.querySelector('#confirm-dialog');
  return new Promise(resolve => {
    dialog.returnValue = 'cancel';
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'delete'), { once: true });
    dialog.showModal();
  });
}

function adminPage(id) {
  if (!requireUser('#/admin')) return;
  if (!admin) {
    main.innerHTML = panel('shield', 'Доступ ограничен', 'Управлять публикациями может администратор.', buttonLink('#/', 'В каталог', 'back'));
    return;
  }
  main.innerHTML = pageHeading('Модерация', 'Управляй видимостью роликов и доступом к комментариям.') +
    '<div id="registry"><p class="loading">Загружаем реестр…</p></div>';
  return loadRegistry(main.querySelector('#registry'), true, id);
}

async function loadRegistry(container, moderation, id) {
  const filters = { select: 'id,title,status,comments_locked,published_at,profiles!videos_author_id_fkey(display_name)', order: 'published_at.desc,id.asc', limit: 30, offset: 0 };
  if (!moderation) filters.author_id = 'eq.' + user.id;
  const videos = await api.rows('videos', filters);
  if (id !== renderId) return;
  if (!videos.length) {
    container.innerHTML = panel('film', moderation ? 'Реестр пока пуст' : 'У тебя пока нет видео', moderation ? 'Загруженные ролики появятся здесь.' : 'Опубликуй ролик, чтобы он появился в каталоге.', moderation ? '' : buttonLink('#/upload', 'Добавить видео', 'plus', 'primary'));
    return;
  }
  const row = video => {
    const watch = video.status === 'removed' ? esc(video.title) : '<a href="#/watch/' + esc(video.id) + '">' + esc(video.title) + '</a>';
    return '<article class="registry-row" data-id="' + esc(video.id) + '"><div><h2>' + watch +
      '</h2><p>' + esc(author(video)) + ' · ' + formatDate(video.published_at) + '</p></div><div class="registry-badges">' +
      '<span class="badge ' + (video.status === 'hidden' ? 'hidden-state' : video.status === 'removed' ? 'removed-state' : '') + '">' + statusName[video.status] + '</span>' +
      (video.comments_locked ? '<span class="badge hidden-state">Комментарии закрыты</span>' : '') + '</div>' +
      (moderation && video.status !== 'removed' ? '<div class="registry-actions"><button class="button secondary" data-action="visibility">' +
        (video.status === 'hidden' ? 'Показать' : 'Скрыть') + '</button><button class="button secondary" data-action="comments">' +
        (video.comments_locked ? 'Открыть комментарии' : 'Закрыть комментарии') + '</button><button class="button danger-quiet" data-action="remove">Удалить</button></div>' : '') + '</article>';
  };
  container.innerHTML = '<div class="registry-list">' + videos.map(row).join('') + '</div>' +
    (videos.length === filters.limit ? '<div class="more"><button class="button secondary" id="registry-more">Показать ещё</button></div>' : '');
  const more = container.querySelector('#registry-more');
  if (more) more.onclick = async () => {
    more.disabled = true;
    try {
      const next = await api.rows('videos', { ...filters, offset: filters.offset + filters.limit });
      if (id !== renderId) return;
      filters.offset += filters.limit;
      videos.push(...next);
      container.querySelector('.registry-list').insertAdjacentHTML('beforeend', next.map(row).join(''));
      if (next.length < filters.limit) more.parentElement.remove();
    } catch (error) { showError(error); }
    finally { more.disabled = false; }
  };
  if (!moderation) return;
  container.onclick = async event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const element = button.closest('[data-id]');
    const video = videos.find(item => item.id === element.dataset.id);
    const action = button.dataset.action;
    if (action === 'remove' && !await confirmRemoval()) return;
    const buttons = [...element.querySelectorAll('button')];
    for (const item of buttons) item.disabled = true;
    try {
      const status = action === 'remove' ? 'removed' : action === 'visibility' ? (video.status === 'hidden' ? 'published' : 'hidden') : video.status;
      const locked = action === 'comments' ? !video.comments_locked : video.comments_locked;
      const updated = await api.rpc('moderate_video', { p_video_id: video.id, p_status: status, p_comments_locked: locked });
      Object.assign(video, Array.isArray(updated) ? updated[0] : updated, { status, comments_locked: locked });
      element.outerHTML = row(video);
      note('Настройки видео сохранены.');
    } catch (error) { showError(error); }
    finally { for (const item of buttons) item.disabled = false; }
  };
}

function rulesPage() {
  main.innerHTML = pageHeading('О Кадре') + '<article class="form-card wide article"><p>Кадр — видеохостинг для просмотра и публикации роликов. Каталог открыт для всех. Для загрузки, оценок и комментариев нужен аккаунт.</p>' +
    '<h2>Правила публикации</h2><ul><li>Публикуй материалы, на которые у тебя есть права.</li><li>Не размещай чужие личные данные без согласия.</li><li>Уважай других авторов и зрителей в комментариях.</li></ul>' +
    '<p>Администратор может скрыть или удалить ролик и закрыть обсуждение при нарушении правил.</p></article>';
}

async function render() {
  const id = ++renderId;
  covers.disconnect();
  const { path, params } = route();
  chrome();
  main.dataset.page = path;
  try {
    if (['/', '/latest', '/popular'].includes(path)) await catalog(path, params, id);
    else if (path === '/login' || path === '/signup') authPage(path === '/signup');
    else if (['/recover', '/reset'].includes(path)) go('#/login');

    else if (path === '/upload') uploadPage();
    else if (path === '/account') await accountPage(id);
    else if (path === '/admin') await adminPage(id);
    else if (path === '/rules') rulesPage();
    else if (/^\/watch\/(?:demo-\d|[\da-f-]{36})$/i.test(path)) await watchPage(path.split('/')[2], id);
    else main.innerHTML = panel('film', 'Страница не найдена', 'Вернись в каталог, чтобы выбрать видео.', buttonLink('#/', 'В каталог', 'back'));
  } catch (error) {
    if (id !== renderId) return;
    main.innerHTML = panel('film', 'Не удалось открыть страницу', esc(api.messageFor(error)), '<button class="button secondary" id="retry">Повторить</button>');
    main.querySelector('#retry').onclick = render;
  }
}

document.querySelector('[data-icon="search"]').innerHTML = icon('search', 20);
document.querySelector('#search-form').onsubmit = event => {
  event.preventDefault();
  const query = search.value.trim();
  go(query ? '#/?q=' + encodeURIComponent(query) : '#/');
  search.blur();
};
document.addEventListener('keydown', event => {
  if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.target.matches('input, textarea, [contenteditable]') && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    search.focus();
  }
});
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
if (!demo) {
  try { user = await api.restoreUser(); await refreshRole(); }
  catch (error) { showError(error); }
}
render();


document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  main.focus({ preventScroll: true });
  main.scrollIntoView();
});