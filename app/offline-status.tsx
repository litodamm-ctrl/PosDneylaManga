'use client';
import {useState} from 'react';
import {AlertCircle, CloudUpload, RefreshCw, Sparkles, WifiOff} from 'lucide-react';
import {describe, type QueueItem} from '../lib/offline';
import type {State} from '../lib/pos';

const when = (s: string) => new Intl.DateTimeFormat('es-CO', {timeZone: 'America/Bogota', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'}).format(new Date(s));

/** Avisos de conexión: sin internet, operaciones por enviar, las que necesitan revisión y versión nueva. */
export default function OfflineStatus({online, queue, problems, data, savedAt, syncing, updateReady, onSync, onRetry, onMoveToOpen, onDiscard, onUpdate}: {
  online: boolean; queue: QueueItem[]; problems: Record<string, string>; data: State; savedAt: string; syncing: boolean; updateReady: boolean;
  onSync: () => void; onRetry: (id: string) => void; onMoveToOpen: (id: string) => void; onDiscard: (id: string) => void; onUpdate: () => void;
}) {
  const [confirm, setConfirm] = useState('');
  const pending = queue.filter(q => q.status === 'pending'), failed = queue.filter(q => q.status === 'error' || problems[q.requestId]);
  if (online && !queue.length && !updateReady) return null;
  return <div className="offline-status" role="status">
    {!online && <div className="offline-banner off"><WifiOff size={18}/><div><strong>Sin conexión</strong><span>Puedes seguir vendiendo: las ventas se guardan en este equipo y se envían solas cuando vuelva el internet.{savedAt && ` Datos del ${when(savedAt).replace(/\.$/, '')}.`}</span></div></div>}
    {pending.length > 0 && <div className="offline-banner"><CloudUpload size={18}/><div><strong>{pending.length === 1 ? '1 operación por enviar' : `${pending.length} operaciones por enviar`}</strong><span>{online ? (syncing ? 'Enviando…' : 'Se envían en orden, con la hora en que se hicieron.') : 'Se enviarán al volver la conexión. No borres los datos del navegador.'}</span></div>{online && <button className="secondary" disabled={syncing} onClick={onSync}><RefreshCw size={15} className={syncing ? 'spin' : ''}/>Enviar ahora</button>}</div>}
    {failed.length > 0 && <div className="offline-banner warn"><AlertCircle size={18}/><div><strong>{failed.length === 1 ? '1 operación sin conexión necesita revisión' : `${failed.length} operaciones sin conexión necesitan revisión`}</strong>
      <ul className="offline-items">{failed.map(item => <li key={item.requestId}>
        <span><b>{describe(item, data)}</b><small>{when(item.at)} · {item.error || problems[item.requestId]}</small></span>
        <span className="offline-actions">
          {item.command.type === 'sale' && item.command.shiftId !== undefined && <button className="secondary" disabled={!online || syncing} onClick={() => onMoveToOpen(item.requestId)}>Pasar a la caja abierta</button>}
          <button className="secondary" disabled={!online || syncing} onClick={() => onRetry(item.requestId)}>Reintentar</button>
          {confirm === item.requestId
            ? <button className="danger-button" onClick={() => { setConfirm(''); onDiscard(item.requestId); }}>Confirmar: descartar</button>
            : <button className="link-button" onClick={() => setConfirm(item.requestId)}>Descartar</button>}
        </span>
      </li>)}</ul>
    </div></div>}
    {updateReady && <div className="offline-banner"><Sparkles size={18}/><div><strong>Hay una versión nueva del POS</strong><span>Se actualiza sola al terminar lo que estás haciendo.</span></div><button className="secondary" onClick={onUpdate}>Actualizar ahora</button></div>}
  </div>;
}
