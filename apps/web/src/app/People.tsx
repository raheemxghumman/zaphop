import { ago, type Member, type Space } from '@zaphop/core';
import { useState } from 'react';
import { hop, useHop } from '../lib/hop';
import { kindLabel } from '../platform/detect';
import { Icon } from '../ui/icons';
import { ConfirmButton, oops, Sheet, useAction } from '../ui/bits';
import AddDevice from './AddDevice';

export default function People() {
  const { server } = useHop();
  const [inviting, setInviting] = useState<Space | null>(null);
  const [making, setMaking] = useState(false);
  const spaces = server!.spaces;
  const live = inviting && spaces.find((s) => s.id === inviting.id);
  return (
    <div className="page">
      {spaces.map((s) => <Group key={s.id} space={s} onInvite={() => setInviting(s)} />)}
      <section className="block call">
        <div><h2>Work with other people</h2><p>A workspace is shared. Nothing you copy goes there unless you send it.</p></div>
        <button className="btn dark" onClick={() => setMaking(true)}><Icon name="people" />New workspace</button>
      </section>
      {live && <AddDevice space={live} onClose={() => setInviting(null)} />}
      {making && <NewSpace onClose={() => setMaking(false)} onMade={(id) => { setMaking(false); setInviting(hop.space(id) ?? null); }} />}
    </div>
  );
}

function Group({ space, onInvite }: { space: Space; onInvite: () => void }) {
  const mine = space.kind === 'personal';
  const boss = mine || space.role === 'owner';
  const act = (work: Promise<unknown>) => work.then(() => hop.refresh()).catch(oops);
  const missing = mine ? [] : (hop.home?.members ?? []).filter((d) => !d.self && !space.members.some((m) => m.id === d.id));
  const remove = (m: Member) => m.self && mine
    ? act(hop.api.rpc('remove', { p_space: space.id, p_device: m.id }).then(() => hop.wipe()))
    : act(hop.api.rpc('remove', { p_space: space.id, p_device: m.id }));
  return (
    <section className="block">
      <header>
        <h2>{mine ? 'My devices' : space.name}</h2>
        {boss && <button className="btn small" onClick={onInvite}><Icon name="plus" />{mine ? 'Add' : 'Invite'}</button>}
      </header>
      <ul className="people">
        {space.members.map((m) => (
          <li key={m.id}>
            <Icon name={m.kind} size={26} />
            <span><b>{m.person && !mine ? `${m.person}’s ${m.name}` : m.name}{m.self && <em>this device</em>}</b>
              <small>{kindLabel[m.kind]}{m.self ? '' : m.online ? ', open now' : `, seen ${ago(m.lastSeen)}`}{m.shortcut ? ', Shortcut on' : ''}</small></span>
            {!m.self && boss && <ConfirmButton label="Remove" ask={mine ? 'Sign it out?' : 'Remove?'} onYes={() => remove(m)} />}
            {m.self && !mine && <ConfirmButton label="Leave" ask="Leave now?" onYes={() => remove(m)} />}
          </li>
        ))}
      </ul>
      {missing.length > 0 && <div className="row">{missing.map((d) => (
        <button key={d.id} className="btn small" onClick={() => void act(hop.api.rpc('add_my_device', { p_space: space.id, p_device: d.id }))}><Icon name="plus" />Add {d.name} here</button>
      ))}</div>}
      {mine && space.members.length > 1 && <p className="muted">Removing a device signs it out at once, wherever it is. Use this if one is lost or stolen.</p>}
      {!mine && boss && <ConfirmButton label="Delete workspace" ask="Delete for everyone?" icon="trash" onYes={() => act(hop.api.rpc('delete_space', { p_space: space.id }))} />}
    </section>
  );
}

function NewSpace({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const [name, setName] = useState('');
  const [person, setPerson] = useState(hop.snapshot.server?.account?.name ?? '');
  const { busy, error, run } = useAction();
  return (
    <Sheet title="New workspace" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void run(async () => {
        const id = await hop.api.rpc<string>('create_space', { p_name: name, p_person: person });
        await hop.refresh();
        onMade(id);
      }); }}>
        <label className="field"><span>Workspace name</span><input className="input" autoFocus required maxLength={40} value={name} placeholder="Design team" onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Your name</span><input className="input" required maxLength={40} value={person} onChange={(e) => setPerson(e.target.value)} /><small>So people know whose device is whose.</small></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary wide" disabled={busy || !name.trim() || !person.trim()}>Create and invite</button>
      </form>
    </Sheet>
  );
}
