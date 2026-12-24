// The vi keys of the IDE's editor: @replit/codemirror-vim (MIT), and the commands that belong to the IDE. Bundled into vi.js, which is
// checked in (tools/editor.sh). Its @codemirror modules are the ones inside editor.js.
import { vim, Vim } from '@replit/codemirror-vim';

// ide: { save(), build(), run(), open(name) -> bool, next(step), look() }
export function make(ide) {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  Vim.defineEx('write', 'w', () => ide.save()); Vim.defineEx('wq', 'wq', () => ide.save()); Vim.defineEx('xit', 'x', () => ide.save()); Vim.defineEx('wall', 'wa', () => ide.save());
  Vim.defineEx('make', 'mak', () => ide.build()); Vim.defineEx('run', 'run', () => ide.run());
  Vim.defineEx('edit', 'e', (cm, p) => { const f = (p.argString || '').trim(); if (f && !ide.open(f)) cm.openNotification(Object.assign(document.createElement('span'), { textContent: ide.missing(f) }), { bottom: true, duration: 4000 }); });
  Vim.defineEx('cnext', 'cn', () => ide.next(1)); Vim.defineEx('cprevious', 'cp', () => ide.next(-1));
  Vim.defineAction('look', () => ide.look()); Vim.mapCommand('K', 'action', 'look', {}, { context: 'normal' });
  return {
    extension: () => vim({ status: true }),
    taken: mac ? /^$/ : /^(Mod|Ctrl)-[a-z]$/i          // where Mod is Ctrl these are vi's: Ctrl+B is a page up, not Build
  };
}
