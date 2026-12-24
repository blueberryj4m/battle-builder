// Loads the planner's own code out of index.html (no browser) and returns what it exports for tests.
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = (file = process.env.BB_FILE || path.join(__dirname, '..', 'index.html')) => {
  const html = fs.readFileSync(file, 'utf8');
  const ctx = {console, setTimeout, clearTimeout, URL, TextEncoder, TextDecoder, Uint8Array, Float64Array, Int8Array};
  ctx.globalThis = ctx.self = ctx; vm.createContext(ctx);
  vm.runInContext(html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>')), ctx);
  return ctx.__SF;
};
