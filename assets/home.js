// Homepage: one card per class, from window.CATALOG.
(function () {
  'use strict';
  const grid = document.getElementById('grid');

  function classCard(cls) {
    const a = document.createElement('a');
    a.className = 'card class-card';
    a.href = `classes/${cls.id}/index.html`;
    a.style.setProperty('--class-color', cls.color);

    const art = document.createElement('div');
    art.className = 'art';
    window.drawClassArt(art, cls);

    const n = cls.simulations.length;
    const body = document.createElement('div');
    body.className = 'body';
    body.innerHTML = `
      <div class="subject"></div>
      <h3></h3>
      <p></p>
      <ul class="tags"></ul>
      <div class="card-foot"><span class="open">Open class →</span><span class="count"></span></div>`;
    body.querySelector('.subject').textContent = cls.subject;
    body.querySelector('h3').textContent = cls.title;
    body.querySelector('p').textContent = cls.description;
    body.querySelector('.count').textContent = n ? `${n} simulation${n === 1 ? '' : 's'}` : 'Coming soon';
    const tags = body.querySelector('.tags');
    const shown = cls.topics.slice(0, 4);
    for (const t of shown) tags.appendChild(Object.assign(document.createElement('li'), { textContent: t }));
    if (cls.topics.length > shown.length) {
      tags.appendChild(Object.assign(document.createElement('li'), { textContent: `+${cls.topics.length - shown.length} more`, className: 'more' }));
    }
    a.append(art, body);
    return a;
  }

  for (const cls of window.CATALOG || []) grid.appendChild(classCard(cls));
})();
