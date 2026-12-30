import React, { useMemo } from 'react';
import { useTheme } from '../contexts/ThemeContext';

interface AdScriptRunnerProps {
  scriptCode: string;
  compact?: boolean;
}

/**
 * Renders sponsor HTML/script snippets strictly inside an isolated sandboxed iframe
 * (without allow-same-origin) so third-party ad markup cannot access the parent DOM,
 * authentication tokens, localStorage, or window.AndroidNativeBridge.
 */
export default function AdScriptRunner({ scriptCode, compact = false }: AdScriptRunnerProps) {
  const { resolvedTheme } = useTheme();
  const colorScheme: 'dark' | 'light' = resolvedTheme === 'light' ? 'light' : 'dark';
  const textColor = colorScheme === 'light' ? '#0f172a' : '#f4f4f5';

  const safeSrcDoc = useMemo(() => {
    const raw = String(scriptCode || '').trim();
    if (!raw) return '';
    return `<!doctype html>
<html lang="ar" dir="rtl" style="color-scheme:${colorScheme};background:transparent">
<head>
  <meta charset="UTF-8" />
  <meta name="color-scheme" content="${colorScheme}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    :root { color-scheme: ${colorScheme}; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: transparent !important;
      color: ${textColor};
      color-scheme: ${colorScheme};
      font-family: system-ui, -apple-system, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100%;
      width: 100%;
      overflow: hidden;
    }
    iframe { color-scheme: ${colorScheme}; background: transparent; border: 0; max-width: 100%; }
  </style>
</head>
<body>${raw}</body>
</html>`;
  }, [scriptCode, colorScheme, textColor]);

  if (!safeSrcDoc) return null;

  const schemeClass = colorScheme === 'light' ? '[color-scheme:light]' : '[color-scheme:dark]';

  return (
    <iframe
      title="Sponsored Content Frame"
      srcDoc={safeSrcDoc}
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      className={`w-full border-0 mx-auto bg-transparent ${schemeClass} ${
        compact ? 'min-h-[54px] max-w-[320px]' : 'min-h-[240px] max-w-3xl'
      }`}
      id="dynamic_ad_script_container"
    />
  );
}
