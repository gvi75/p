(function () {
    'use strict';

    if (window.__lampaReactionsBadgesLoaded) return;
    window.__lampaReactionsBadgesLoaded = true;

    const cache = {};
    const userReactionCache = {};
    let enrichTimer = null;

    const POSITIVE_TYPES = ['fire', 'nice', 'think'];
    const NEGATIVE_TYPES = ['bore', 'shit'];
    const ALL_REACTION_TYPES = POSITIVE_TYPES.concat(NEGATIVE_TYPES);
    const STORAGE_USER_REACTIONS_KEY = 'lampa_user_reactions_v1';

    function loadPersistedUserReactions() {
        try {
            const raw = window.localStorage
                ? window.localStorage.getItem(STORAGE_USER_REACTIONS_KEY)
                : null;
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    Object.keys(parsed).forEach(function (k) {
                        if (ALL_REACTION_TYPES.indexOf(parsed[k]) !== -1) {
                            userReactionCache[k] = parsed[k];
                        }
                    });
                }
            }
        } catch (_) {}
    }

    function persistUserReaction(key, type) {
        if (!key || ALL_REACTION_TYPES.indexOf(type) === -1) return;
        userReactionCache[key] = type;
        try {
            if (window.localStorage) {
                window.localStorage.setItem(STORAGE_USER_REACTIONS_KEY, JSON.stringify(userReactionCache));
            }
        } catch (_) {}
    }

    function normalizeReactionType(val) {
        if (!val) return null;
        if (typeof val === 'string') {
            const lower = val.trim().toLowerCase();
            return ALL_REACTION_TYPES.indexOf(lower) !== -1 ? lower : null;
        }
        if (typeof val === 'object') {
            return (
                normalizeReactionType(val.type) ||
                normalizeReactionType(val.reaction) ||
                normalizeReactionType(val.name) ||
                normalizeReactionType(val.id)
            );
        }
        return null;
    }

    function findReactionInObject(obj, depth) {
        if (!obj || typeof obj !== 'object' || depth > 3) return null;

        const directKeys = ['user_reaction', 'my_reaction', 'reaction', 'reacted', 'selected_reaction'];
        for (let i = 0; i < directKeys.length; i++) {
            const found = normalizeReactionType(obj[directKeys[i]]);
            if (found) return found;
        }

        if (Array.isArray(obj.reactions)) {
            for (let i = 0; i < obj.reactions.length; i++) {
                const item = obj.reactions[i];
                if (item && (item.active || item.selected || item.user || item.my || item.checked)) {
                    const found = normalizeReactionType(item);
                    if (found) return found;
                }
            }
        }

        return null;
    }

    function detectUserReactionGroup(card, data, method) {
        const key = data && data.id ? method + '_' + data.id : null;

        if (key && userReactionCache[key]) {
            const cachedType = userReactionCache[key];
            if (POSITIVE_TYPES.indexOf(cachedType) !== -1) return 'like';
            if (NEGATIVE_TYPES.indexOf(cachedType) !== -1) return 'dislike';
        }

        const fromData = findReactionInObject(data, 0);
        if (fromData) {
            if (key) persistUserReaction(key, fromData);
            if (POSITIVE_TYPES.indexOf(fromData) !== -1) return 'like';
            if (NEGATIVE_TYPES.indexOf(fromData) !== -1) return 'dislike';
        }

        if (key) {
            try {
                if (window.Lampa && Lampa.Storage && typeof Lampa.Storage.get === 'function') {
                    const stored = Lampa.Storage.get('reaction_' + key) || Lampa.Storage.get('reactions_' + key);
                    const fromStorage = normalizeReactionType(stored);
                    if (fromStorage) {
                        persistUserReaction(key, fromStorage);
                        if (POSITIVE_TYPES.indexOf(fromStorage) !== -1) return 'like';
                        if (NEGATIVE_TYPES.indexOf(fromStorage) !== -1) return 'dislike';
                    }
                }
            } catch (_) {}

            try {
                if (window.localStorage) {
                    const lsVal =
                        window.localStorage.getItem('reaction_' + key) ||
                        window.localStorage.getItem('reactions_' + key);
                    const fromLs = normalizeReactionType(lsVal);
                    if (fromLs) {
                        persistUserReaction(key, fromLs);
                        if (POSITIVE_TYPES.indexOf(fromLs) !== -1) return 'like';
                        if (NEGATIVE_TYPES.indexOf(fromLs) !== -1) return 'dislike';
                    }
                }
            } catch (_) {}
        }

        return null;
    }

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

    function applyBadgeHighlight(badgeEl, isHighlighted, baseBg, highlightBg, glowColor) {
        if (!badgeEl) return;
        if (isHighlighted) {
            badgeEl.style.background = highlightBg;
            badgeEl.style.border = '2px solid #fff';
            badgeEl.style.boxShadow = '0 0 10px ' + glowColor;
            badgeEl.style.transform = 'scale(1.04)';
        } else {
            badgeEl.style.background = baseBg;
            badgeEl.style.border = 'none';
            badgeEl.style.boxShadow = 'none';
            badgeEl.style.transform = 'none';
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
            likeBadge.style.background = 'rgba(20, 120, 55, 0.88)';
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
            dislikeBadge.style.background = 'rgba(145, 35, 35, 0.88)';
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
            applyBadgeHighlight(
                likeEl,
                userGroup === 'like',
                'rgba(20, 120, 55, 0.88)',
                'rgba(34, 197, 94, 0.98)',
                'rgba(74, 222, 128, 0.85)'
            );
        }
        if (dislikeEl) {
            dislikeEl.textContent = '👎 ' + formatCount(totals.dislikes);
            applyBadgeHighlight(
                dislikeEl,
                userGroup === 'dislike',
                'rgba(145, 35, 35, 0.88)',
                'rgba(239, 68, 68, 0.98)',
                'rgba(248, 113, 113, 0.85)'
            );
        }
    }

    function extractActiveCardIdFromPage() {
        try {
            const href = String(window.location.href || '');
            const matchId = href.match(/[?&]id=(\d+)/i);
            const matchType = href.match(/[?&](?:media_type|type)=(movie|tv)/i);
            if (matchId && matchId[1]) {
                const method = matchType && matchType[1] ? matchType[1].toLowerCase() : 'movie';
                return method + '_' + matchId[1];
            }
            if (window.Lampa && Lampa.Activity && typeof Lampa.Activity.active === 'function') {
                const act = Lampa.Activity.active();
                if (act && act.movie && act.movie.id) {
                    const m = act.movie.media_type === 'tv' || act.movie.name ? 'tv' : 'movie';
                    return m + '_' + act.movie.id;
                }
            }
        } catch (_) {}
        return null;
    }

    function bindReactionSelectionCapture() {
        if (window.__lampaUserReactionCaptureBound) return;
        window.__lampaUserReactionCaptureBound = true;

        const handler = function (e) {
            const target = e.target instanceof HTMLElement ? e.target : null;
            if (!target) return;

            const candidate = target.closest('[data-type], [data-reaction], [class*="reaction"], .selector__item, .selectbox__item');
            if (!candidate) return;

            const rawAttr =
                candidate.getAttribute('data-type') ||
                candidate.getAttribute('data-reaction') ||
                '';

            let detected = normalizeReactionType(rawAttr);
            if (!detected) {
                const cls = String(candidate.className || '').toLowerCase();
                for (let i = 0; i < ALL_REACTION_TYPES.length; i++) {
                    if (cls.indexOf(ALL_REACTION_TYPES[i]) !== -1) {
                        detected = ALL_REACTION_TYPES[i];
                        break;
                    }
                }
            }

            if (!detected) return;

            const key = extractActiveCardIdFromPage();
            if (key) {
                persistUserReaction(key, detected);
                refreshBadgesForKey(key);
            }
        };

        document.addEventListener('click', handler, true);
        document.addEventListener('hover:enter', handler, true);
    }

    function refreshBadgesForKey(targetKey) {
        const cards = Array.from(document.querySelectorAll('.card'));
        for (let i = 0; i < cards.length; i++) {
            const card = cards[i];
            const data = getCardData(card);
            if (!data || !data.id) continue;
            const method = getMethod(data);
            if (method + '_' + data.id !== targetKey) continue;

            const totals = cache[targetKey] || { likes: 0, dislikes: 0 };
            const userGroup = detectUserReactionGroup(card, data, method);
            ensurePosterBadges(card, totals, userGroup);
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
            const userGroup = detectUserReactionGroup(card, data, method);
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
        loadPersistedUserReactions();
        bindReactionSelectionCapture();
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
