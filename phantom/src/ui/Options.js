// Move within a tab strip or a radio group without trapping the Tab key.
function enableNavigation(group) {
  const items = Array.from(group.querySelectorAll('button'));
  group.addEventListener('keydown', (event) => {
    const index = items.indexOf(event.target);
    if (index < 0) return;
    let next;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp': next = (index + items.length - 1) % items.length; break;
      case 'ArrowRight':
      case 'ArrowDown': next = (index + 1) % items.length; break;
      case 'Home': next = 0; break;
      case 'End': next = items.length - 1; break;
      default: return;
    }
    event.preventDefault();
    items[next].focus();
    items[next].click();
  });
}

export function setupOptions(cancelCapture) {
  const tabs = document.querySelector('.settings-tabs');
  const body = document.querySelector('.settings-body');
  const buttons = Array.from(tabs.querySelectorAll('[role="tab"]'));
  enableNavigation(tabs);
  for (const tab of buttons) {
    tab.addEventListener('click', () => {
      cancelCapture?.();
      for (const item of buttons) {
        const active = item === tab;
        item.tabIndex = active ? 0 : -1;
        item.setAttribute('aria-selected', String(active));
        document.getElementById(item.getAttribute('aria-controls')).hidden = !active;
      }
      body.scrollTop = 0;
    });
  }
  body.querySelectorAll('[role="radiogroup"]').forEach(enableNavigation);
}
