(function () {
    'use strict';

    if (window.__lampaReactionsBadgesLoaded) return;
    window.__lampaReactionsBadgesLoaded = true;

    const cache = {};
    let enrichTimer = null;

    const POSITIVE_TYPES = ['fire', 'nice', 'think'];
    const NEGATIVE_TYPES = ['bore', 'shit'];
    const ALL_REACTION_TYPES = POSITIVE_TYPES.concat(NEGATIVE_TYPES);

    function getCardData(el) {
        if (!el) return null;
        if (el.card_data && el.card_data.id) return el.card_data;
        if (window.$) {
            const $el = window.$(el);
            const d = $el.data('card') || $el.data('item') || $el.data('data');
            if (d && d.id) return d;
        }
        return null;
    }

    function getMethod(data) {
        if (data.media_type === 'tv' || data.media_type === 'movie') {
            return data.media_type;
        }
        return data.name ? 'tv' : 'movie';
    }

    function formatCount(val) {
        const num = Number(val) || 0;
        if (num >= 1000) {
            const k = (num / 1000).toFixed(1).replace(/\.0$/, '');
            return k + 'K';
        }
        return String(Math.round(num));
    }

    function computeTotalsFromList(list) {
        let likes = 0;
        let dislikes = 0;

        if (Array.isArray(list)) {
            for (let i = 0; i < list.length; i++) {
                const item = list[i];
                if (!item || typeof item.counter !== 'number') continue;
                if (POSITIVE_TYPES.indexOf(item.type) !== -1) {
                    likes += item.counter;
                } else if (NEGATIVE_TYPES.indexOf(item.type) !== -1) {
                    dislikes += item.counter;
                }
            }
        }

        return { likes: likes, dislikes: dislikes };
    }

    function readMineReactionsMap() {
        let raw = null;
        try {
            if (window.Lampa && Lampa.Storage && typeof Lampa.Storage.get === 'function') {
                raw = Lampa.Storage.get('mine_reactions');
            }
        } catch (_) {}

        if (!raw) {
            try {
                if (window.localStorage) {
                    raw = window.localStorage.getItem('mine_reactions');
                }
            } catch (_) {}
        }

        if (!raw) return {};

        if (typeof raw === 'string') {
            try {
                raw = JSON.parse(raw);
            } catch (_) {
                return {};
            }
        }

        return raw && typeof raw === 'object' ? raw : {};
    }

    function extractReactionType(entry) {
        if (!entry) return null;
        if (typeof entry === 'string') {
            const lower = entry.trim().toLowerCase();
            return ALL_REACTION_TYPES.indexOf(lower) !== -1 ? lower : null;
        }
        if (typeof entry === 'object') {
            const candidate = entry.type || entry.reaction || entry.name || entry.id;
            if (typeof candidate === 'string') {
                const lower = candidate.trim().toLowerCase();
                return ALL_REACTION_TYPES.indexOf(lower) !== -1 ? lower : null;
            }
        }
        return null;
    }

    function detectUserReactionGroup(method, id) {
        if (!id) return null;

        const map = readMineReactionsMap();
        const key = method + '_' + id;
        const list = map[key] || map[String(id)];

        if (!Array.isArray(list) || !list.length) return null;

        let group = null;
        for (let i = 0; i < list.length; i++) {
            const rType = extractReactionType(list[i]);
            if (!rType) continue;
            if (POSITIVE_TYPES.indexOf(rType) !== -1) {
                group = 'like';
            } else if (NEGATIVE_TYPES.indexOf(rType) !== -1 && !group) {
                group = 'dislike';
            }
        }

        return group;
    }

    async function fetchCardTotals(method, id) {
        const key = method + '_' + id;
        if (Object.prototype.hasOwnProperty.call(cache, key)) {
            return cache[key];
        }

        const urls = [
            'https://cub.best/api/reactions/get/' + key,
            'https://cub.rip/api/reactions/get/' + key
        ];

        for (let i = 0; i < urls.length; i++) {
            try {
                const res = await fetch(urls[i]);
                if (res.ok) {
                    const data = await res.json();
                    const list = Array.isArray(data && data.result) ? data.result : [];
                    const totals = computeTotalsFromList(list);
                    cache[key] = totals;
                    return totals;
                }
            } catch (_) {}
        }

        const fallback = { likes: 0, dislikes: 0 };
        cache[key] = fallback;
        return fallback;
    }

    function styleBadge(badgeEl, isActive, normalBg, activeBg, glowColor) {
        if (!badgeEl) return;
        if (isActive) {
            badgeEl.style.background = activeBg;
            badgeEl.style.border = '2px solid #ffffff';
            badgeEl.style.boxShadow = '0 0 12px ' + glowColor;
        } else {
            badgeEl.style.background = normalBg;
            badgeEl.style.border = 'none';
            badgeEl.style.boxShadow = 'none';
        }
    }

    function ensurePosterBadges(card, totals, userGroup) {
        const targetContainer =
            card.querySelector('.card__view, .card__box, .card__img-box') || card;

        let wrap = card.querySelector('.lampa-like-dislike-wrap');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.className = 'lampa-like-dislike-wrap';
            wrap.style.position = 'absolute';
            wrap.style.bottom = '6px';
            wrap.style.left = '6px';
            wrap.style.zIndex = '14';
            wrap.style.display = 'inline-flex';
            wrap.style.alignItems = 'center';
            wrap.style.gap = '5px';
            wrap.style.pointerEvents = 'none';

            const likeBadge = document.createElement('span');
            likeBadge.className = 'lampa-like-badge';
            likeBadge.style.display = 'inline-flex';
            likeBadge.style.alignItems = 'center';
            likeBadge.style.gap = '4px';
            likeBadge.style.padding = '6px 11px';
            likeBadge.style.borderRadius = '6px';
            likeBadge.style.color = '#fff';
            likeBadge.style.fontSize = '17px';
            likeBadge.style.fontWeight = '700';
            likeBadge.style.lineHeight = '1.2';

            const dislikeBadge = document.createElement('span');
            dislikeBadge.className = 'lampa-dislike-badge';
            dislikeBadge.style.display = 'inline-flex';
            dislikeBadge.style.alignItems = 'center';
            dislikeBadge.style.gap = '4px';
            dislikeBadge.style.padding = '6px 11px';
            dislikeBadge.style.borderRadius = '6px';
            dislikeBadge.style.color = '#fff';
            dislikeBadge.style.fontSize = '17px';
            dislikeBadge.style.fontWeight = '700';
            dislikeBadge.style.lineHeight = '1.2';

            wrap.appendChild(likeBadge);
            wrap.appendChild(dislikeBadge);

            const computedPos = window.getComputedStyle(targetContainer).position;
            if (!computedPos || computedPos === 'static') {
                targetContainer.style.position = 'relative';
            }

            targetContainer.appendChild(wrap);
        }

        const likeEl = wrap.querySelector('.lampa-like-badge');
        const dislikeEl = wrap.querySelector('.lampa-dislike-badge');

        if (likeEl) {
            likeEl.textContent = '👍 ' + formatCount(totals.likes);
            styleBadge(
                likeEl,
                userGroup === 'like',
                'rgba(20, 120, 55, 0.88)',
                'rgba(34, 197, 94, 0.98)',
                'rgba(74, 222, 128, 0.9)'
            );
        }

        if (dislikeEl) {
            dislikeEl.textContent = '👎 ' + formatCount(totals.dislikes);
            styleBadge(
                dislikeEl,
                userGroup === 'dislike',
                'rgba(145, 35, 35, 0.88)',
                'rgba(239, 68, 68, 0.98)',
                'rgba(248, 113, 113, 0.9)'
            );
        }
    }

    async function runWithConcurrency(items, limit, worker) {
        const queue = items.slice();
        const runners = Array.from({ length: Math.min(limit, queue.length) }, async function () {
            while (queue.length) {
                const item = queue.shift();
                await worker(item);
            }
        });
        await Promise.all(runners);
    }

    async function populatePosterReactions(cards) {
        const list = Array.isArray(cards) ? cards : [];
        if (!list.length) return;

        await runWithConcurrency(list, 6, async function (card) {
            const data = getCardData(card);
            if (!data || !data.id) return;

            const method = getMethod(data);
            const totals = await fetchCardTotals(method, data.id);
            const userGroup = detectUserReactionGroup(method, data.id);
            ensurePosterBadges(card, totals, userGroup);
        });
    }

    function schedulePosterEnrich() {
        clearTimeout(enrichTimer);
        enrichTimer = setTimeout(function () {
            const cards = Array.from(document.querySelectorAll('.card'))
                .filter(function (el) {
                    return getCardData(el) !== null && !el.querySelector('.lampa-like-dislike-wrap');
                });

            if (cards.length) {
                populatePosterReactions(cards);
            }
        }, 300);
    }

    function init() {
        schedulePosterEnrich();

        if (!window.__lampaReactionsBadgesObserver) {
            let timer = null;
            window.__lampaReactionsBadgesObserver = new MutationObserver(function (mutations) {
                if (timer) return;
                timer = setTimeout(function () {
                    timer = null;
                    const hasNewCards = mutations.some(function (m) {
                        return Array.from(m.addedNodes).some(function (n) {
                            return n instanceof HTMLElement &&
                                (n.matches('.card') || (n.querySelector && n.querySelector('.card')));
                        });
                    });
                    if (hasNewCards) {
                        schedulePosterEnrich();
                    }
                }, 200);
            });
            window.__lampaReactionsBadgesObserver.observe(document.body, {
                childList: true,
                subtree: true
            });
        }
    }

    init();
})();
