/* Shared launcher: engine selection must never silently fall back to Chromium. */
const playwright = require('playwright-core');
const engines = ['chromium', 'firefox', 'webkit'];
function browserName(env = process.env) {
  const name = env.WEBNODER_BROWSER || 'chromium';
  if (!engines.includes(name)) throw new Error('WEBNODER_BROWSER must be chromium, firefox, or webkit; got ' + name);
  return name;
}
async function launchBrowser() {
  const name = browserName();
  let executablePath = process.env['WEBNODER_' + name.toUpperCase()];
  if (name === 'chromium' && !executablePath) {
    const fs = require('node:fs');
    const installed = playwright.chromium.executablePath();
    if (fs.existsSync(installed)) executablePath = installed;
    else executablePath = await (require('@sparticuz/chromium').default || require('@sparticuz/chromium')).executablePath();
  }
  const options = { headless: true };
  if (executablePath) options.executablePath = executablePath;
  if (name === 'chromium') options.args = ['--no-sandbox', '--disable-gpu', ...String(process.env.WEBNODER_CHROMIUM_EXTRA_ARGS || '').split(/\s+/).filter(Boolean)];
  const browser = await playwright[name].launch(options);
  console.log('[browser] ' + name + ' ' + browser.version());
  return browser;
}
module.exports = { browserName, launchBrowser };
