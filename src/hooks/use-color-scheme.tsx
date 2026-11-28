import { createContext, useContext, type ReactNode } from 'react';

// Each part of the app has a fixed look: rider screens are dark (ink), customer, sign-in, onboarding and
// admin screens are light (paper). Layouts wrap their screens in <SchemeProvider>; everything that reads
// useColorScheme() (useTheme, BrandLogo) follows it.
type Scheme = 'light' | 'dark';
const SchemeContext = createContext<Scheme>('light');

export function SchemeProvider({ scheme, children }: { scheme: Scheme; children: ReactNode }) {
  return <SchemeContext.Provider value={scheme}>{children}</SchemeContext.Provider>;
}

export function useColorScheme(): Scheme {
  return useContext(SchemeContext);
}
