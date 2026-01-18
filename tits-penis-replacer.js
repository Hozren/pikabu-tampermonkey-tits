// ==UserScript==
// @name         Semantic ASCII size replacer (single/plural) + click restore
// @namespace    http://tampermonkey.net/
// @version      1.3
// @description  Сразу заменяет слова на ASCII по "семантическому размеру", по клику возвращает оригинал; поддерживает динамический контент
// @match        *://*/*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== ASCII ШКАЛЫ =====

  // Одна (ед. число: "( . )", "( . )")
  const SINGLE_BOOB_ASCII = [
    '(.)',
    '(*)',
    '( . )',
    '( * )',
    '(  .  )',
    '(  *  )'
  ];

  // Две (мн. число: "(*)(*)", "(*)(*)" и т.п.)
  const BOOBS_ASCII = [
    '(.)(.)',
    '(*)(*)',
    '( . )( . )',
    '( * )( * )',
    '( . )_( . )',
    '( * )_( * )',
    '(  .  )_(  .  )',
    '(  *  )_(  *  )'
  ];

  // 8===Dы
  const PENIS_ASCII = [
    '8=D',
    '8==@',
    '8===D',
    '8====@',
    '8=====D',
    '8======@',
    '8=======D',
    '8========@'
  ];

  // ===== СЕМАНТИЧЕСКИЕ ШКАЛЫ СЛОВ (от малого к большому) =====
  // Важно: уровень 0 для BOOBS_WORDS — это одиночная ( . )( . ) (ед. число)
  const BOOBS_WORDS = [
    // 0 — одиночная
    ['( . )', '( . )'],

    // 1 — самые маленькие (мн. число)
    ['(.)(.)', '(.)(.)'],

    // 2
    ['(*)(*)', '(*)(*)'],

    // 3
    ['( . )( . )'],

    // 4
    ['( * )( * )'],

    // 5
    ['( . )_( . )'],

    // 6
    ['( * )_( * )'],

    // 7 — максимально большие
    ['(  .  )_(  .  )', '(  .  )_(  .  )']
  ];

  // 8===Dы — от малого к большому
  const PENIS_WORDS = [
    ['8=D'],
    ['8==@'],
    ['8===D'],
    ['8====@'],
    ['8=====D'],
    ['8======@'],
    ['8=======D'],
    ['8========@']
  ];

  // ===== УТИЛИТЫ =====

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function buildLookup(groups) {
    const map = new Map();
    groups.forEach((arr, idx) => {
      arr.forEach(word => map.set(word, idx));
    });
    return map;
  }

  const BOOBS_LOOKUP = buildLookup(BOOBS_WORDS);
  const PENIS_LOOKUP = buildLookup(PENIS_WORDS);

  const ALL_WORDS = [
    ...BOOBS_WORDS.flat(),
    ...PENIS_WORDS.flat()
  ].sort((a, b) => b.length - a.length);

  const WORD_REGEX = new RegExp(`(${ALL_WORDS.map(escapeRegExp).join('|')})`, 'gi');

  function shouldSkipTextNode(textNode) {
    const p = textNode.parentNode;
    if (!p) return true;

    // не обрабатываем уже обработанное
    if (p.closest && p.closest('[data-ascii-toggle]')) return true;

    const tag = p.tagName;
    return tag && ['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE'].includes(tag);
  }

  function pickAsciiForWord(original) {
    const lower = original.toLowerCase();

    if (BOOBS_LOOKUP.has(lower)) {
      const level = BOOBS_LOOKUP.get(lower);

      // уровень 0 — одиночная ( . )( . )
      if (level === 0) {
        // самый маленький вариант одиночной
        return SINGLE_BOOB_ASCII[2]; // "( . )" — как ты просил
      }

      // уровни 1..N — двухгрудая шкала, смещаем на -1
      const idx = Math.min(level - 1, BOOBS_ASCII.length - 1);
      return BOOBS_ASCII[idx];
    }

    if (PENIS_LOOKUP.has(lower)) {
      const level = PENIS_LOOKUP.get(lower);
      const idx = Math.min(level, PENIS_ASCII.length - 1);
      return PENIS_ASCII[idx];
    }

    return null;
  }

  function makeToken(original, ascii) {
    const span = document.createElement('span');
    span.dataset.asciiToggle = '1';
    span.dataset.original = original;
    span.dataset.ascii = ascii;
    span.dataset.state = 'replaced';
    span.style.cursor = 'pointer';
    span.style.userSelect = 'none';
    span.textContent = ascii;

    // по клику — вернуть оригинал, повторно — снова ASCII
    span.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (span.dataset.state === 'replaced') {
        span.textContent = span.dataset.original;
        span.dataset.state = 'original';
      } else {
        span.textContent = span.dataset.ascii;
        span.dataset.state = 'replaced';
      }
    });

    return span;
  }

  function processTextNode(node) {
    if (shouldSkipTextNode(node)) return;

    const text = node.textContent;
    if (!text) return;

    if (!WORD_REGEX.test(text)) return;

    const frag = document.createDocumentFragment();
    let last = 0;

    text.replace(WORD_REGEX, (match, _g1, offset) => {
      if (offset > last) {
        frag.appendChild(document.createTextNode(text.slice(last, offset)));
      }

      const ascii = pickAsciiForWord(match);
      if (ascii) frag.appendChild(makeToken(match, ascii));
      else frag.appendChild(document.createTextNode(match));

      last = offset + match.length;
      return match;
    });

    if (last < text.length) {
      frag.appendChild(document.createTextNode(text.slice(last)));
    }

    node.replaceWith(frag);
  }

  function walk(node) {
    if (!node) return;

    if (node.nodeType === Node.TEXT_NODE) {
      processTextNode(node);
      return;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node;
      if (el.matches && el.matches('[data-ascii-toggle]')) return;

      const tag = el.tagName;
      if (tag && ['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT'].includes(tag)) return;
    }

    node.childNodes.forEach(walk);
  }

  // ===== ЗАПУСК =====

  walk(document.body);

  // динамический контент (комменты, подгрузка)
  const observer = new MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        walk(n);
      }
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
})();
