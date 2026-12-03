'use client';
import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {KeyRound, UserPlus} from 'lucide-react';
import {SEDES} from '../lib/sedes';

// Usuarios del POS: solo para el administrativo general (ve todas las sedes).
type User = {usuario: string; email: string; rol: 'comercial' | 'administrativo'; sede: string | null; debe_cambiar: boolean; activo: boolean; creado: string};
type Reply = {error?: string; users?: User[]; me?: string; usuario?: string; temporaryPassword?: string};

const sedeName = (id: string | null) => (id ? SEDES.find(s => s.id === id)?.nombre ?? id : 'Todas las sedes');

export default function UsersPanel() {
  const [users, setUsers] = useState<User[]>([]), [me, setMe] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [secret, setSecret] = useState<{usuario: string; password: string} | null>(null), [confirm, setConfirm] = useState(''), [rol, setRol] = useState<'comercial' | 'administrativo'>('comercial');

  const call = useCallback(async (init?: RequestInit) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/users', {...init, headers: {'Content-Type': 'application/json'}});
      const b = (await res.json()) as Reply;
      if (!res.ok) throw new Error(b.error || 'No se pudo completar la acción.');
      if (b.users) setUsers(b.users);
      if (b.me) setMe(b.me);
      if (b.temporaryPassword && b.usuario) setSecret({usuario: b.usuario, password: b.temporaryPassword});
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la acción.');
      return false;
    } finally {
      setBusy(false);
      setConfirm('');
    }
  }, []);

  useEffect(() => {
    let live = true;
    fetch('/api/users').then(r => r.json() as Promise<Reply>).then(b => {
      if (!live) return;
      if (b.users) setUsers(b.users);
      if (b.me) setMe(b.me);
      if (b.error) setError(b.error);
    }).catch(() => live && setError('No pudimos cargar los usuarios.'));
    return () => { live = false; };
  }, []);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    const sede = String(f.get('sede') || '');
    setSecret(null);
    if (await call({method: 'POST', body: JSON.stringify({action: 'create', usuario: f.get('usuario'), rol, sede: sede || null, email: f.get('email') || ''})})) form.reset();
  }
  const post = (payload: object) => { setSecret(null); return call({method: 'POST', body: JSON.stringify(payload)}); };

  return <section className="panel users-panel">
    <div className="panel-heading"><h2>Usuarios del POS</h2><span className="tag">{users.filter(u => u.activo).length} activos</span></div>
    <p className="muted">El comercial trabaja en una sede. El administrativo puede ser general (todas las sedes) o de una sola sede. La clave temporal se muestra una vez y se pide cambiarla al entrar.</p>
    {secret && <div className="form-success users-secret" role="status"><KeyRound size={16}/><div><b>Clave temporal de «{secret.usuario}»:</b> <code>{secret.password}</code><small>Compártela en privado. No se volverá a mostrar; al entrar, el usuario debe cambiarla.</small></div><button className="secondary" onClick={() => setSecret(null)}>Listo</button></div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="table-wrap"><table><thead><tr><th>Usuario</th><th>Rol</th><th>Sede</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
      {users.map(u => <tr key={u.usuario}><td><strong>{u.usuario}</strong><small>{u.email}</small></td><td>{u.rol === 'administrativo' ? 'Administrativo' : 'Comercial'}</td><td>{sedeName(u.sede)}</td><td><span className={`tag ${u.activo ? 'success' : 'danger'}`}>{u.activo ? 'Activo' : 'Inactivo'}</span>{u.activo && u.debe_cambiar && <small>Debe cambiar la clave</small>}</td>
        <td>{u.usuario === me ? <small>Tu usuario</small> : <div className="button-row">
          {confirm === 'reset:' + u.usuario ? <button className="primary" disabled={busy} onClick={() => post({action: 'reset', usuario: u.usuario})}>Confirmar nueva clave</button> : <button className="secondary" disabled={busy} onClick={() => setConfirm('reset:' + u.usuario)}>Restablecer clave</button>}
          {u.activo ? (confirm === 'off:' + u.usuario ? <button className="primary" disabled={busy} onClick={() => post({action: 'active', usuario: u.usuario, activo: false})}>Confirmar desactivar</button> : <button className="secondary" disabled={busy} onClick={() => setConfirm('off:' + u.usuario)}>Desactivar</button>) : <button className="secondary" disabled={busy} onClick={() => post({action: 'active', usuario: u.usuario, activo: true})}>Activar</button>}
        </div>}</td></tr>)}
    </tbody></table></div>
    <form className="users-form" onSubmit={create}><h3><UserPlus size={16}/>Nuevo usuario</h3><fieldset disabled={busy}><div className="form-grid">
      <label className="field"><span>Usuario</span><input name="usuario" required minLength={3} maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,39}" placeholder="angel" autoComplete="off"/></label>
      <label className="field"><span>Rol</span><select name="rol" value={rol} onChange={e => setRol(e.target.value as 'comercial' | 'administrativo')}><option value="comercial">Comercial</option><option value="administrativo">Administrativo</option></select></label>
      <label className="field"><span>Sede</span><select name="sede" required={rol === 'comercial'} defaultValue="">{rol === 'administrativo' ? <option value="">Todas las sedes</option> : <option value="" disabled>Elige una sede…</option>}{SEDES.map(s => <option key={s.id} value={s.id}>Solo {s.nombre}</option>)}</select></label>
      <label className="field"><span>Correo (opcional)</span><input name="email" type="email" maxLength={254} placeholder="usuario@pos.dneyla.local" autoComplete="off"/></label>
    </div><button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Crear usuario'}</button></fieldset></form>
  </section>;
}
