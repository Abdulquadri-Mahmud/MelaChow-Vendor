'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Capacitor, SystemBarType, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { StatusBar } from '@capacitor/status-bar';
import { syncVendorSystemBarsTheme } from '@/app/lib/nativeVendorAlarm';

const THEME_STORAGE_KEY = 'melachow-theme';

const ThemeContext = createContext({
    theme: 'light',
    toggleTheme: () => { },
    setTheme: () => { },
});

export const useTheme = () => useContext(ThemeContext);

const applyThemeToDocument = (nextTheme) => {
    if (typeof window === 'undefined') return;

    const isDark = nextTheme === 'dark';
    const statusBarColor = isDark ? '#18181b' : '#ffffff';
    const navigationBarColor = isDark ? '#09090b' : '#ffffff';

    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    document.documentElement.style.setProperty('--system-surface', navigationBarColor);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', statusBarColor);

    if (!Capacitor.isNativePlatform()) return;

    const barStyle = isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
    const tasks = [
        syncVendorSystemBarsTheme({ isDark, statusBarColor, navigationBarColor }),
        SystemBars.setStyle({ bar: SystemBarType.StatusBar, style: barStyle }).catch(() => null),
        SystemBars.setStyle({ bar: SystemBarType.NavigationBar, style: barStyle }).catch(() => null),
        StatusBar.setBackgroundColor({ color: statusBarColor }).catch(() => null),
    ];

    Promise.allSettled(tasks).catch((error) =>
        console.warn('[Theme] Could not update native system bars:', error)
    );
};

export const ThemeProvider = ({ children }) => {
    const [theme, setThemeState] = useState('light');

    useEffect(() => {
        let resolved = 'light';
        try {
            const saved = localStorage.getItem(THEME_STORAGE_KEY);
            resolved = saved === 'dark' || saved === 'light' ? saved : 'light';
        } catch {
            resolved = 'light';
        }
        applyThemeToDocument(resolved);
        const frame = window.requestAnimationFrame(() => setThemeState(resolved));
        return () => window.cancelAnimationFrame(frame);
    }, []);

    const setTheme = useCallback((next) => {
        const resolved = next === 'dark' ? 'dark' : 'light';
        setThemeState(resolved);
        try {
            localStorage.setItem(THEME_STORAGE_KEY, resolved);
        } catch {
            // ignore storage errors in restricted WebViews
        }
        applyThemeToDocument(resolved);
    }, []);

    const toggleTheme = useCallback(() => {
        setThemeState((prev) => {
            const resolved = prev === 'dark' ? 'light' : 'dark';
            try {
                localStorage.setItem(THEME_STORAGE_KEY, resolved);
            } catch {
                // ignore storage errors in restricted WebViews
            }
            applyThemeToDocument(resolved);
            return resolved;
        });
    }, []);

    return (
        <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
            {children}
        </ThemeContext.Provider>
    );
};
