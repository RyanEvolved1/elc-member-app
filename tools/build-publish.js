// Bundles the prototype into one self-contained HTML file for a shareable link.
// Usage: node tools/build-publish.js   ->   dist/elc-members.html
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const img = fs.readFileSync(path.join(root, 'assets/storefront.jpg')).toString('base64');
const css = read('css/styles.css').replace('url("../assets/storefront.jpg")', `url("data:image/jpeg;base64,${img}")`);
const js = [read('js/store.js'), read('js/app.js')].join('\n');
if (/<\/script/i.test(js)) throw new Error('JS contains </script>, which would break inlining');

const html = `<title>Evolved Life Co. Members</title>
<meta name="theme-color" content="#F5EFE4">
<style>
:root { color-scheme: light; }
${css}
</style>
<div id="app" aria-live="polite"></div>
<div id="toast" role="status" aria-live="polite"></div>
<div id="modal-root"></div>
<script>window.ELC_SANDBOX = true;</script>
<script>
${js}
</script>
`;

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/elc-members.html'), html);
console.log('dist/elc-members.html', Math.round(html.length / 1024) + ' KB');
