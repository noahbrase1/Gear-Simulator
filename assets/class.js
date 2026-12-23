// Class page: reads data-class from <body> and lists that class's simulations.
(function () {
  'use strict';
  const id = document.body.dataset.class;
  const cls = (window.CATALOG || []).find((c) => c.id === id);
  const root = document.getElementById('class-root');
  if (!cls) {
    root.innerHTML = '<section class="hero"><h1>Class not found</h1><p><a href="../../index.html">Back to all classes</a></p></section>';
    return;
  }
  document.body.style.setProperty('--class-color', cls.color);

  const el = (tag, cls_, text) => {
    const e = document.createElement(tag);
    if (cls_) e.className = cls_;
    if (text != null) e.textContent = text;
    return e;
  };

  // header
  const hero = el('section', 'class-hero');
  const intro = el('div', 'class-intro');
  const crumb = el('nav', 'crumb');
  crumb.setAttribute('aria-label', 'Breadcrumb');
  const home = el('a', null, 'All classes');
  home.href = '../../index.html';
  crumb.append(home, el('span', 'sep', '/'), el('span', null, cls.title));
  intro.append(crumb, el('div', 'subject', cls.subject), el('h1', null, cls.title), el('p', null, cls.description));
  const art = el('div', 'class-art');
  window.drawClassArt(art, cls);
  hero.append(intro, art);

  // simulations
  const sims = el('section', 'sims');
  const head = el('div', 'section-head');
  head.append(el('h2', null, 'Simulations'));
  sims.append(head);
  const grid = el('div', 'grid');
  if (cls.simulations.length) {
    for (const s of cls.simulations) {
      const a = el('a', 'card sim-card');
      a.href = s.href;
      const body = el('div', 'body');
      body.append(el('div', 'subject', s.topic || cls.subject), el('h3', null, s.title), el('p', null, s.description));
      const tags = el('ul', 'tags');
      for (const t of s.tags || []) tags.append(el('li', null, t));
      body.append(tags, el('span', 'open', 'Open simulation →'));
      a.append(body);
      grid.append(a);
    }
  } else {
    const empty = el('div', 'card soon');
    const inner = el('div', 'soon-inner');
    inner.append(el('span', 'plus', '+'), el('h3', null, 'Simulations coming soon'),
      el('p', null, `The first ${cls.title} simulations are being built.`));
    empty.append(inner);
    grid.append(empty);
  }
  sims.append(grid);

  // topics
  const topics = el('section', 'topics');
  topics.append(el('h2', null, 'Topics'));
  const list = el('ul', 'topic-list');
  for (const t of cls.topics) {
    const li = el('li');
    const n = cls.simulations.filter((s) => s.topic === t).length;
    li.append(el('span', null, t), el('span', 'topic-count', n ? `${n} sim${n === 1 ? '' : 's'}` : ''));
    list.append(li);
  }
  topics.append(list);

  root.append(hero, sims, topics);
})();
