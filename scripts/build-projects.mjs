// Regenerates the project cards in projects.html from projectroot's projects.json.
// Usage: node scripts/build-projects.mjs <path/to/projects.json> [projects.html] [index.html]
//
// Only projects with a "portfolio" block are rendered. Everything between the
// <!-- projects:start --> and <!-- projects:end --> markers is replaced.
// Projects with "portfolio": { "home": <n> } are also rendered between the same
// markers in index.html, ordered by n, as the home page's Featured Projects.
//
// Descriptions longer than TRUNCATE_AT characters are cut short on the card
// with a button that opens a modal ("portfolio": { "modal": true |
// false } overrides that). The full text, plus the same images, tags and links
// projectroot's modal uses, goes into a JSON block that js/projects.js reads
// to fill the modal.
//
// projects.json and every image it references are also copied into
// projects-data/, so the portfolio keeps working from its own copy even when
// alenahan.net or the projectroot repo is unreachable.
//
// Each card on the projects page shows when the project was started and last
// updated, from the first and latest commits of its "repo" (GitHub API; set
// GITHUB_TOKEN to raise the rate limit). Those dates are kept in
// projects-data/dates.json, so a failed lookup reuses the last good ones; a
// project with no readable repo can set "started" / "updated" itself.
// "kind" (hardware / software) feeds the projects page's filter menu.

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';

const { dirname, join, normalize } = posix;

const [jsonPath, htmlPath = 'projects.html', homePath = 'index.html'] = process.argv.slice(2);
if (!jsonPath) {
    console.error('usage: build-projects.mjs <projects.json> [projects.html] [index.html]');
    process.exit(1);
}

const SNAPSHOT_DIR = 'projects-data';
const START = '<!-- projects:start -->';
const END = '<!-- projects:end -->';
const TRUNCATE_AT = 180;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const sourceRoot = dirname(jsonPath);

// Link hrefs come from another repo, so only http:, https:, mailto: and
// relative / root-relative paths get through. An unsafe href fails the build
// (non-zero exit), so the workflow commits nothing and the last good
// projects.html stays live, rather than silently publishing a card with a bad
// or missing link.
function safeHref(href, title) {
    const raw = String(href ?? '');
    // Browsers ignore leading/trailing whitespace and control characters and
    // drop tabs/newlines anywhere in a URL, so strip them before reading the scheme.
    const cleaned = raw.replace(/[\u0000- \u007f-\u009f]+/g, '');
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(cleaned);
    const ok = cleaned !== ''
        && !/^(javascript|data|vbscript):/i.test(cleaned)
        && (!scheme || ['http', 'https', 'mailto'].includes(scheme[1].toLowerCase()));
    if (!ok) {
        throw new Error(`unsafe link href ${JSON.stringify(raw)} in project "${title}"`);
    }
    return raw.trim();
}

// Copies a projectroot-relative image into the snapshot and returns the path
// the portfolio serves it from. Absolute URLs are left as they are.
function localImage(src) {
    if (/^[a-z]+:|^\/\//i.test(src)) return src;
    const rel = normalize(src).replace(/^\/+/, '');
    if (rel.startsWith('..')) throw new Error(`image path escapes projectroot: ${src}`);
    const from = join(sourceRoot, rel);
    if (!existsSync(from)) throw new Error(`missing image: ${src}`);
    const to = join(SNAPSHOT_DIR, rel);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    return `${SNAPSHOT_DIR}/${rel}`;
}

function normalizeImages(images, title) {
    return (images || []).map((img, i) => {
        const { src, alt } = typeof img === 'string' ? { src: img } : img;
        return { src: localImage(src), alt: alt || `${title} screenshot ${i + 1}` };
    });
}

// Resolves which fields the portfolio shows; omitted fields fall back to the
// project's own values.
function toPortfolio(p) {
    const pf = p.portfolio;
    const from = pf.descriptionFrom || 'custom';
    const description =
        from === 'summary' ? p.summary :
        from === 'modal' ? p.modal?.description :
        pf.description;
    const title = pf.title || p.title;
    // The modal shows projectroot's modal images, falling back to the card's.
    const modalImages = normalizeImages(p.modal?.images || pf.images, title);
    return {
        id: p.id,
        title,
        description,
        images: normalizeImages(pf.images || p.modal?.images, title),
        modalImages,
        tags: pf.tags || p.tags || [],
        icon: pf.icon || 'fas fa-code',
        featured: !!pf.featured,
        home: typeof pf.home === 'number' ? pf.home : null,
        // portfolio.modal: true/false forces the desktop modal on or off;
        // omitted, it's on when the description is longer than TRUNCATE_AT or
        // there are screenshots beyond the one the card shows.
        modal: typeof pf.modal === 'boolean' ? pf.modal
            : String(description ?? '').trim().length > TRUNCATE_AT
              || modalImages.length > 1,
        kind: p.kind || [],
        started: dates[p.id]?.started || null,
        updated: dates[p.id]?.updated || null,
        // portfolio.links ([{ href, label, icon }]) replaces the single p.link button.
        links: (pf.links || (p.link ? [{ href: p.link, label: pf.linkLabel, icon: pf.linkIcon }] : []))
            .map(l => ({ ...l, href: safeHref(l.href, title), icon: linkIcon(l) })),
    };
}

function renderMedia(c) {
    if (c.images.length === 0) {
        return `<i class="${esc(c.icon)} fa-3x" aria-hidden="true"></i>`;
    }
    // The card shows the first image; the rest are in the modal's carousel.
    // It sits in a frame over a blurred copy of itself, so any space left
    // beside it takes on the image's own edge colors (see .project-shot).
    const img = c.images[0];
    return `<div class="project-shot">
                            <img class="project-shot-backdrop" src="${esc(img.src)}" alt="" aria-hidden="true" loading="lazy">
                            <img src="${esc(img.src)}" alt="${esc(img.alt)}" loading="lazy">
                        </div>`;
}

// Names what the modal adds: the rest of the description, more screenshots, or both.
function moreLabel(c) {
    const shots = c.modalImages.length;
    const screenshots = `${shots} screenshot${shots === 1 ? '' : 's'}`;
    if (c.short && shots > 1) return `Details &amp; ${screenshots}`;
    if (shots > 1) return `See ${screenshots}`;
    return 'Full description';
}

function linkIcon(l) {
    return l.icon || (/github\.com/.test(l.href) ? 'fab fa-github' : 'fas fa-external-link-alt');
}

// Cuts at the last word boundary before the limit; null when no cut is needed.
function truncate(text, limit) {
    const s = String(text ?? '').trim();
    if (s.length <= limit) return null;
    const cut = s.slice(0, limit + 1);
    const space = cut.lastIndexOf(' ');
    return (space > limit / 2 ? cut.slice(0, space) : s.slice(0, limit)).replace(/[\s.,;:!?-]+$/, '') + '…';
}

function renderLink(l) {
    return `
                            <a href="${esc(l.href)}" target="_blank" rel="noopener noreferrer" class="link">
                                <i class="${esc(l.icon)}" aria-hidden="true"></i> ${esc(l.label || 'Visit Site')}<span class="sr-only"> (opens in new tab)</span>
                            </a>`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = d => `${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const fullDate = d => `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}, ${d.slice(0, 4)}`;

function renderDates(c) {
    const parts = [];
    if (c.started) parts.push(`Started <time datetime="${esc(c.started)}">${monthYear(c.started)}</time>`);
    if (c.updated) parts.push(`Updated <time datetime="${esc(c.updated)}">${fullDate(c.updated)}</time>`);
    return parts.length ? `
                        <p class="project-dates">${parts.join('<span aria-hidden="true"> · </span>')}</p>` : '';
}

function renderCard(c, withDates = false) {
    const tags = c.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('\n                            ');
    const link = c.links.length ? `
                        <div class="project-links">${c.links.map(renderLink).join('')}
                        </div>` : '';
    // Clicking the card opens the modal, or the first link when there's no
    // modal on desktop. On mobile every card opens the modal, which holds the
    // tags and links the card hides there, so non-modal cards get a
    // mobile-only "Details" button as the keyboard/screen reader target.
    const open = c.modal ? 'modal' : c.links.length ? 'link' : '';
    const more = c.modal
        ? `<button type="button" class="project-more" data-project="${esc(c.id)}" aria-haspopup="dialog">${moreLabel(c)}<span class="sr-only"> for ${esc(c.title)}</span></button>`
        : `<button type="button" class="project-more project-more-mobile" data-project="${esc(c.id)}" aria-haspopup="dialog">Details<span class="sr-only"> about ${esc(c.title)}</span></button>`;
    return `
                <div class="project-card${c.featured ? ' featured-project' : ''}" data-project="${esc(c.id)}"${open ? ` data-open="${open}"` : ''}${withDates ? ` data-kind="${esc(c.kind.join(' '))}" data-started="${esc(c.started || '')}" data-updated="${esc(c.updated || '')}"` : ''}>
                    <div class="project-image${c.images.length ? ' has-media' : ''}">
                        ${renderMedia(c)}
                    </div>
                    <div class="project-content">
                        <h3 class="project-title">${esc(c.title)}</h3>${withDates ? renderDates(c) : ''}
                        <p class="project-description">
                            ${esc(c.short || c.description)}
                            ${more}
                        </p>${withDates ? '' : `
                        <div class="project-tags">
                            ${tags}
                        </div>`}${link}
                    </div>
                </div>`;
}

const raw = readFileSync(jsonPath, 'utf8');
const { projects } = JSON.parse(raw);
if (!Array.isArray(projects)) {
    console.error(`${jsonPath} has no "projects" array; leaving projects.html untouched`);
    process.exit(1);
}

// ---- commit dates
const DATES_FILE = join(SNAPSHOT_DIR, 'dates.json');
const previousDates = existsSync(DATES_FILE) ? JSON.parse(readFileSync(DATES_FILE, 'utf8')) : {};
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;

async function gh(path) {
    const res = await fetch(`https://api.github.com/${path}`, {
        headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'portfolio-build',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
    });
    if (!res.ok) throw new Error(`GitHub ${res.status} for ${path}`);
    return { json: await res.json(), link: res.headers.get('link') || '' };
}

// First and latest commit on the default branch, as YYYY-MM-DD (author dates, which survive rebases).
async function commitDates(repo) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`bad repo name ${JSON.stringify(repo)}`);
    const latest = await gh(`repos/${repo}/commits?per_page=1`);
    const lastPage = /[?&]page=(\d+)>; rel="last"/.exec(latest.link)?.[1];
    const first = lastPage ? (await gh(`repos/${repo}/commits?per_page=1&page=${lastPage}`)).json : latest.json;
    const day = c => c[0].commit.author.date.slice(0, 10);
    return { started: day(first), updated: day(latest.json) };
}

const dates = {};
for (const p of projects.filter(p => p.portfolio)) {
    let found = {};
    if (p.repo) {
        try {
            found = await commitDates(p.repo);
        } catch (e) {
            console.warn(`${p.id}: ${e.message}; using the last known dates`);
            found = previousDates[p.id] || {};
        }
    }
    const started = found.started || p.started || null;
    const updated = found.updated || p.updated || null;
    if (started || updated) dates[p.id] = { started, updated };
}

// Rebuilt from scratch each run so removed images don't linger.
rmSync(SNAPSHOT_DIR, { recursive: true, force: true });
mkdirSync(SNAPSHOT_DIR, { recursive: true });
writeFileSync(join(SNAPSHOT_DIR, 'projects.json'), raw);
writeFileSync(DATES_FILE, JSON.stringify(dates, null, 2) + '\n');

const cards = projects
    .filter(p => p.portfolio)
    .map(toPortfolio)
    .map(c => ({ ...c, short: c.modal ? truncate(c.description, TRUNCATE_AT) : null }))
    .sort((a, b) => b.featured - a.featured);

// Every card needs data, since every card opens the modal on mobile.
// The projects page shows no tags, in its cards or in the modal.
function modalJson(list, withTags = true) {
    const data = Object.fromEntries(list.map(c => [c.id, {
        title: c.title,
        description: c.description,
        images: c.modalImages,
        tags: withTags ? c.tags : [],
        links: c.links.map(({ href, label, icon }) => ({ href, label: label || 'Visit Site', icon })),
    }]));
    // Escaping "<" keeps a stray "</script>" in the data from closing the block.
    return JSON.stringify(data, null, 2).replace(/</g, '\\u003c');
}

// Replaces the marked block in an HTML file with the cards and their modal data.
function writeCards(path, list, withDates = false) {
    const html = readFileSync(path, 'utf8');
    const start = html.indexOf(START);
    const end = html.indexOf(END);
    if (start === -1 || end === -1 || end < start) {
        console.error(`${path} is missing the ${START} / ${END} markers`);
        process.exit(1);
    }
    const generated = `${START}
                <!-- Generated from aidanlenahan/projectroot projects.json — edit there, not here. -->${list.map(c => renderCard(c, withDates)).join('\n')}
                <script type="application/json" id="project-modal-data">
${modalJson(list, !withDates)}
                </script>
                ${END}`;
    writeFileSync(path, html.slice(0, start) + generated + html.slice(end + END.length));
    console.log(`Rendered ${list.length} project card(s) into ${path}`);
}

writeCards(htmlPath, cards, true);

// The home page shows only the projects picked with portfolio.home, without
// the projects page's featured highlight.
const homeCards = cards
    .filter(c => c.home !== null)
    .sort((a, b) => a.home - b.home)
    .map(c => ({ ...c, featured: false }));
if (existsSync(homePath)) writeCards(homePath, homeCards);
