'use client';
import {useSyncExternalStore} from 'react';
import {MonitorDown} from 'lucide-react';

// Botón «Instalar app»: aparece solo cuando Chrome permite instalar el POS en este equipo
// (no aparece si ya está instalado o si el navegador no lo admite).
type InstallPrompt = Event & {prompt: () => Promise<void>; userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>};
type InstallWindow = Window & {__dneylaInstall?: InstallPrompt | null};

const read = () => (window as InstallWindow).__dneylaInstall ?? null;
const subscribe = (onChange: () => void) => {
  window.addEventListener('dneyla-install', onChange);
  return () => window.removeEventListener('dneyla-install', onChange);
};

export function useInstallPrompt() {
  return useSyncExternalStore(subscribe, read, () => null);
}

export default function InstallApp({className = 'install-app'}: {className?: string}) {
  const prompt = useInstallPrompt();
  if (!prompt) return null;
  async function install() {
    try { await prompt!.prompt(); await prompt!.userChoice; } catch {}
    // El aviso de Chrome sirve una sola vez; si la persona lo cierra, Chrome vuelve a ofrecerlo más adelante.
    (window as InstallWindow).__dneylaInstall = null;
    window.dispatchEvent(new Event('dneyla-install'));
  }
  return <button type="button" className={className} onClick={install} title="Instalar el POS como aplicación en este equipo"><MonitorDown size={16}/>Instalar app</button>;
}
