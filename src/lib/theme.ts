import { createContext, useContext } from 'react';

// true = modo Clean (claro); false = modo Dark
export const ThemeContext = createContext<boolean>(false);

export const useIsLightTheme = () => useContext(ThemeContext);
