import { Capacitor } from '@capacitor/core';

/**
 * Ordena as URLs base candidatas do servidor Livrify consoante o ambiente
 * (APK nativo, portal web hospedado no bina-server ou desenvolvimento local).
 */
export function resolverCandidatosServidor(
  funnelUrl: string,
  localUrl: string,
  extras: readonly string[] = [],
): string[] {
  const origemWeb =
    !Capacitor.isNativePlatform() &&
    typeof window !== 'undefined' &&
    !['localhost', '127.0.0.1'].includes(window.location.hostname)
      ? `${window.location.origin}/livros`
      : '';

  const padrao = Capacitor.isNativePlatform()
    ? [funnelUrl, localUrl]
    : origemWeb
      ? [origemWeb, funnelUrl, localUrl]
      : [localUrl, funnelUrl];

  return [
    ...new Set(
      [...extras, ...padrao]
        .map((url) => url.trim().replace(/\/+$/, ''))
        .filter(Boolean),
    ),
  ];
}
