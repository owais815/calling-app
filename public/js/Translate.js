'use strict';

const script = document.createElement('script');
script.setAttribute('async', '');
script.setAttribute('src', 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit');
document.head.appendChild(script);

function googleTranslateElementInit() {
    new google.translate.TranslateElement({ pageLanguage: 'en' }, 'google_translate_element');
    lmsAddLanguageSearch();
}

// Adds a search field to the language selector (Settings > Language) so a language
// can be found by typing. Google's own <select> keeps doing the translation: picking
// a search result only sets its value and fires its change event. If Google's widget
// never renders, nothing is added and the original widget is left untouched.
function lmsAddLanguageSearch() {
    const host = document.getElementById('google_translate_element');
    if (!host || typeof MutationObserver === 'undefined') return;
    const attach = () => {
        const select = host.querySelector('select.goog-te-combo');
        if (!select) return false;
        if (!select.dataset.lmsSearch) {
            select.dataset.lmsSearch = '1';
            lmsBuildLanguageSearch(host, select);
        }
        return true;
    };
    if (attach()) return;
    const observer = new MutationObserver(() => {
        if (attach()) observer.disconnect();
    });
    observer.observe(host, { childList: true, subtree: true });
    setTimeout(() => observer.disconnect(), 60000);
}

function lmsBuildLanguageSearch(host, select) {
    const box = document.createElement('div');
    box.className = 'lms-lang-search notranslate'; // keep Google from translating the list itself
    box.setAttribute('translate', 'no');

    const input = document.createElement('input');
    input.type = 'search';
    input.className = 'lms-lang-search-input';
    input.placeholder = 'Search language...';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Search language');

    const list = document.createElement('div');
    list.className = 'lms-lang-search-list';
    list.setAttribute('role', 'listbox');
    list.style.display = 'none';

    box.appendChild(input);
    box.appendChild(list);
    host.insertBefore(box, host.firstChild);

    const choose = (value) => {
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        input.value = '';
        render();
    };

    // The results list is shown only while typing; with an empty field the original
    // dropdown below works exactly as before.
    const render = () => {
        const q = input.value.trim().toLowerCase();
        list.innerHTML = '';
        if (!q) {
            list.style.display = 'none';
            return;
        }
        const matches = Array.from(select.options).filter((o) => o.value && o.text.toLowerCase().includes(q));
        matches.forEach((o) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'lms-lang-search-item' + (o.value === select.value ? ' active' : '');
            item.setAttribute('role', 'option');
            item.textContent = o.text;
            item.onclick = () => choose(o.value);
            list.appendChild(item);
        });
        if (matches.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'lms-lang-search-empty';
            empty.textContent = 'No language found';
            list.appendChild(empty);
        }
        list.style.display = 'block';
    };

    input.addEventListener('input', render);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const first = list.querySelector('.lms-lang-search-item');
            if (first) {
                e.preventDefault();
                first.click();
            }
        } else if (e.key === 'Escape') {
            input.value = '';
            render();
        }
    });
}
