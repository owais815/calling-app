/**
 * The browser libraries this app serves itself, from public/vendor. A class page
 * holds a class token, so it runs no script from another company's server.
 *
 *   node scripts/vendor.js          downloads what is missing (npm registry, checked
 *                                   against the integrity below) and writes the files
 *   node scripts/vendor.js --check  every file is present and unchanged, and no page,
 *                                   script or stylesheet loads anything from outside
 *
 * To update a library: change its version and integrity here, run it, run --check.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { gunzipSync } = require('zlib');

const PUBLIC = path.join(__dirname, '../public');
const OUT = path.join(PUBLIC, 'vendor');
const LOCK = path.join(OUT, 'vendor.json');
const fonts = (name, weights) => weights.flatMap((w) => [`files/${name}-latin-${w}-normal.woff2`, `files/${name}-latin-ext-${w}-normal.woff2`]);

const PACKAGES = [
    ['@fortawesome/fontawesome-free', '6.1.1', ['css/all.min.css', 'webfonts/fa-solid-900.woff2', 'webfonts/fa-regular-400.woff2', 'webfonts/fa-brands-400.woff2', 'webfonts/fa-v4compatibility.woff2']],
    ['animate.css', '4.1.1', ['animate.min.css']],
    ['flatpickr', '4.6.13', ['dist/flatpickr.min.css', 'dist/flatpickr.min.js', 'dist/themes/airbnb.css']],
    ['@simonwep/pickr', '1.9.1', ['dist/pickr.min.js', 'dist/themes/classic.min.css', 'dist/themes/monolith.min.css', 'dist/themes/nano.min.css']],
    ['bootstrap', '5.0.2', ['dist/css/bootstrap.min.css', 'dist/js/bootstrap.bundle.min.js']],
    ['axios', '1.22.0', ['dist/axios.min.js']],
    ['ua-parser-js', '1.0.41', ['dist/ua-parser.min.js']],
    ['xss', '1.0.15', ['dist/xss.min.js']],
    ['marked', '15.0.12', ['marked.min.js']],
    ['detectrtc', '1.4.1', ['DetectRTC.min.js']],
    ['qrious', '4.0.2', ['dist/qrious.min.js']],
    ['fabric', '5.3.0-browser', ['dist/fabric.min.js']],
    ['sweetalert2', '11.4.8', ['dist/sweetalert2.all.min.js']],
    ['emoji-mart', '5.6.0', ['dist/browser.js']],
    ['@emoji-mart/data', '1.2.1', ['sets/15/native.json']],
    ['@popperjs/core', '2.11.8', ['dist/umd/popper.min.js']],
    ['tippy.js', '6.3.7', ['dist/tippy-bundle.umd.min.js']],
    ['pdfjs-dist', '3.11.174', ['build/pdf.min.js', 'build/pdf.worker.min.js']],
    ['crypto-js', '4.2.0', ['crypto-js.js']],
    ['animejs', '3.0.1', ['lib/anime.min.js']],
    ['scrollreveal', '4.0.0', ['dist/scrollreveal.min.js']],
    ['material-symbols', '0.40.2', ['material-symbols-outlined.woff2']],
    ['@fontsource/poppins', '5.2.7', fonts('poppins', [400, 500, 600, 700])],
    ['@fontsource/comfortaa', '5.2.8', fonts('comfortaa', [500])],
    ['@fontsource/ibm-plex-sans', '5.2.8', fonts('ibm-plex-sans', [400, 600])],
];
// Not on npm in this version; pinned by the hash in vendor.json.
const FILES = [['w3-css@4.15/w3.css', 'https://www.w3schools.com/w3css/4/w3.css']];

const sha = (b) => 'sha512-' + crypto.createHash('sha512').update(b).digest('base64');
const get = async (url) => {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
};
/** The files of an npm tarball (plain ustar, names up to 255 characters). */
function untar(tgz) {
    const tar = gunzipSync(tgz), files = new Map(), str = (a, n) => tar.toString('utf8', a, a + n).replace(/\0.*$/s, '');
    for (let at = 0; at + 512 <= tar.length && tar[at]; ) {
        const size = parseInt(str(at + 124, 12).trim() || '0', 8), prefix = str(at + 345, 155);
        if (['0', '\0'].includes(String.fromCharCode(tar[at + 156]))) files.set(((prefix ? prefix + '/' : '') + str(at, 100)).replace(/^[^/]+\//, ''), tar.subarray(at + 512, at + 512 + size));
        at += 512 + Math.ceil(size / 512) * 512;
    }
    return files;
}

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
function fontCss() {
    const face = (family, pkg, w) => ['latin-ext', 'latin'].map((s) => `@font-face{font-family:'${family}';font-style:normal;font-display:swap;font-weight:${w};src:url(./${pkg}/files/${pkg.split('/')[1].split('@')[0]}-${s}-${w}-normal.woff2) format('woff2');unicode-range:${s === 'latin' ? LATIN : LATIN_EXT}}`).join('\n');
    const dir = (name) => `${name}@${PACKAGES.find((p) => p[0] === name)[1]}`;
    return {
        'poppins.css': [400, 500, 600, 700].map((w) => face('Poppins', dir('@fontsource/poppins'), w)).join('\n') + '\n',
        'comfortaa.css': face('Comfortaa', dir('@fontsource/comfortaa'), 500) + '\n',
        'ibm-plex-sans.css': [400, 600].map((w) => face('IBM Plex Sans', dir('@fontsource/ibm-plex-sans'), w)).join('\n') + '\n',
        'material-symbols.css': `@font-face{font-family:'Material Symbols Outlined';font-style:normal;font-weight:100 700;src:url(./${dir('material-symbols')}/material-symbols-outlined.woff2) format('woff2')}\n.material-symbols-outlined{font-family:'Material Symbols Outlined';font-weight:normal;font-style:normal;font-size:24px;line-height:1;letter-spacing:normal;text-transform:none;display:inline-block;white-space:nowrap;word-wrap:normal;direction:ltr;-webkit-font-feature-settings:'liga';-webkit-font-smoothing:antialiased}\n`,
    };
}

async function build() {
    const lock = fs.existsSync(LOCK) ? JSON.parse(fs.readFileSync(LOCK, 'utf8')) : { packages: {}, files: {} }, files = {};
    const put = (name, data) => {
        const to = path.join(OUT, name);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(to, data);
        files[name] = sha(data);
    };
    const packages = {};
    await Promise.all(PACKAGES.map(async ([name, version, wanted]) => {
        const id = `${name}@${version}`, meta = JSON.parse(await get(`https://registry.npmjs.org/${name.replace('/', '%2f')}/${version}`)), tgz = await get(meta.dist.tarball);
        const integrity = lock.packages[id] || meta.dist.integrity || 'sha1-' + Buffer.from(meta.dist.shasum, 'hex').toString('base64');
        const [algorithm] = integrity.split('-');
        if (`${algorithm}-${crypto.createHash(algorithm).update(tgz).digest('base64')}` !== integrity) throw new Error(`${id}: the download does not match its integrity`);
        packages[id] = integrity;
        const all = untar(tgz), licence = [...all.keys()].find((f) => /^(licen[cs]e|copying)/i.test(f));
        for (const f of [...wanted, ...(licence ? [licence] : [])]) {
            if (!all.has(f)) throw new Error(`${id} has no ${f}`);
            put(`${id}/${f}`, all.get(f));
        }
    }));
    for (const [name, url] of FILES) {
        const data = await get(url);
        if (lock.files[name] && lock.files[name] !== sha(data)) throw new Error(`${name} changed at its source; keep the stored file or review the new one`);
        put(name, data);
    }
    for (const [name, css] of Object.entries(fontCss())) put(name, css);
    const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
    fs.writeFileSync(LOCK, JSON.stringify({ packages: sorted(packages), files: sorted(files) }, null, 2) + '\n');
    console.log(`${Object.keys(files).length} files written`);
}

function check() {
    const problems = [], lock = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const have = new Set(walk(OUT).map((f) => path.relative(OUT, f)).filter((f) => f !== 'vendor.json'));
    for (const [name, hash] of Object.entries(lock.files)) if (!have.delete(name)) problems.push(`missing: ${name}`); else if (sha(fs.readFileSync(path.join(OUT, name))) !== hash) problems.push(`changed: ${name}`);
    for (const name of have) problems.push(`not in vendor.json: ${name}`);
    for (const file of walk(PUBLIC).filter((f) => !f.startsWith(OUT) && /\.(html|css|js)$/.test(f))) {
        const text = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, ''), rel = path.relative(PUBLIC, file);
        const outside = [
            ...text.matchAll(/<script\b[^>]*\bsrc="((?:https?:)?\/\/[^"]+)"/g), ...text.matchAll(/<link\b(?=[^>]*rel="(?:stylesheet|preconnect|preload)")[^>]*\bhref="((?:https?:)?\/\/[^"]+)"/g),
            ...text.matchAll(/@import\s+(?:url\()?['"]?((?:https?:)?\/\/[^'")]+)/g), ...text.matchAll(/setAttribute\('src',\s*'(https?:\/\/[^']+)/g),
        ];
        for (const m of outside) problems.push(`${rel} loads ${m[1]}`);
        for (const m of text.matchAll(/(?:src|href)="(?:\.\.)?\/?(vendor\/[^"]+)"|@import url\('?\.\.\/(vendor\/[^')]+)/g)) if (!fs.existsSync(path.join(PUBLIC, m[1] || m[2]))) problems.push(`${rel}: no file ${m[1] || m[2]}`);
    }
    console.log(problems.length ? problems.join('\n') : `ok: ${Object.keys(lock.files).length} files unchanged, nothing is loaded from outside`);
    process.exitCode = problems.length ? 1 : 0;
}

if (process.argv.includes('--check')) check();
else build().catch((e) => { console.error(e.message); process.exitCode = 1; });
