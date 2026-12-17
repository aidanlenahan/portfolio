/**
 * Filter and sort menu for projects.html. Each card carries data-kind
 * ("hardware software") and data-started / data-updated (YYYY-MM-DD), written by scripts/build-projects.mjs.
 */

(function() {
    'use strict';

    const grid = document.querySelector('.projects-grid');
    const panel = document.getElementById('filterPanel');
    const toggle = document.getElementById('filterToggle');
    if (!grid || !panel || !toggle) return;

    const cards = Array.from(grid.querySelectorAll('.project-card'));
    const original = cards.slice();
    const count = document.getElementById('projectCount');
    const empty = document.getElementById('projectEmpty');
    const badge = document.getElementById('filterBadge');
    const kindsOf = card => (card.dataset.kind || '').split(' ').filter(Boolean);

    function state() {
        const form = name => panel.querySelector(`input[name="${name}"]:checked`);
        return {
            sort: form('sort').value,
            kind: form('kind').value,
        };
    }

    function apply() {
        const s = state();
        let shown = 0;
        cards.forEach(card => {
            const ok = !s.kind || kindsOf(card).includes(s.kind);
            card.hidden = !ok;
            if (ok) shown++;
        });

        // Newest first; projects without a date go last, in their usual order.
        const order = s.sort === 'default' ? original : original.slice().sort((a, b) => {
            const da = a.dataset[s.sort] || '', db = b.dataset[s.sort] || '';
            return db.localeCompare(da);
        });
        const anchor = grid.querySelector('#project-modal-data');
        order.forEach(card => grid.insertBefore(card, anchor));

        const active = (s.sort !== 'default') + !!s.kind;
        badge.hidden = !active;
        badge.textContent = active;
        count.textContent = shown === cards.length ? `${cards.length} projects` : `${shown} of ${cards.length} projects`;
        empty.hidden = shown > 0;
    }

    panel.addEventListener('change', apply);
    document.getElementById('filterClear').addEventListener('click', () => {
        panel.querySelector('input[name="sort"][value="default"]').checked = true;
        panel.querySelector('input[name="kind"][value=""]').checked = true;
        apply();
    });

    toggle.addEventListener('click', () => {
        const open = panel.hidden;
        panel.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
    });

    apply();
})();
