import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/** Window heights below this, with a text field focused, count as "keyboard open" on the web. */
const WEB_SHORT = 500;

/**
 * True while the on-screen keyboard is open. Phones report it directly. The web has no keyboard events,
 * so there it means a text field is focused in a short window (a phone browser shrinks the window for its
 * keyboard).
 */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') {
      const update = () => {
        const el = document.activeElement;
        setOpen(!!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && window.innerHeight < WEB_SHORT);
      };
      document.addEventListener('focusin', update);
      document.addEventListener('focusout', update);
      window.addEventListener('resize', update);
      return () => {
        document.removeEventListener('focusin', update);
        document.removeEventListener('focusout', update);
        window.removeEventListener('resize', update);
      };
    }
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}
